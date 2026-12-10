/**
 * QueriesModule — submit async dataset queries and poll for completion.
 *
 * submit()   POST /v1/queries (with idempotency key)
 * lookup()   GET  /v1/queries/{queryId}
 * wait()     Polls GET /v1/queries/{queryId} at API-suggested intervals until terminal.
 *
 * Results are accessed lazily via rawRecords() / profiles() / files() on the
 * returned QueryResult. Each method is a one-shot async iterable; call it at
 * most once and consume it in full.
 */

import { randomUUID } from 'node:crypto';
import type { HttpClient } from '../http/client.js';
import type { Query, QueryResult, QueryStatus } from '../types/query.js';
import type { NormalizedProfile } from '../types/profile.js';
import type { StoredFile } from '../types/file.js';
import type { components } from '../generated/api.js';
import { SpendingLimitError } from '../errors/index.js';

type ApiQueryStatus = components['schemas']['QueryStatus'];
type ApiQueryResultsResponse = components['schemas']['QueryResultsResponse'];
type ApiQueryAccepted = components['schemas']['QueryAccepted'];

const TERMINAL_STATUSES = new Set<string>(['completed', 'failed', 'expired']);
const DEFAULT_POLL_INTERVAL_MS = 3_000;
const DEFAULT_TIMEOUT_MS = 1_800_000; // 30 minutes

export interface QueriesModule {
  /**
   * Submit a query for the given dataset operation.
   *
   * @throws {NotFoundError} with code `'dataset_not_found'` when the dataset is not externally queryable.
   *   This is a recoverable error — advance to the next ready binding:
   *
   * ```typescript
   * for (const step of steps) {
   *   for (const option of step.options) {
   *     if (!option.ready) continue;
   *     try {
   *       const result = await option.submit();
   *       // success — use result
   *       break;
   *     } catch (err) {
   *       if (err instanceof NotFoundError && err.code === 'dataset_not_found') {
   *         continue; // skip and try the next binding
   *       }
   *       throw err;
   *     }
   *   }
   * }
   * ```
   */
  submit(
    request: {
      datasetId: string;
      operationId: string;
      parameters?: Record<string, unknown>;
      maxRecords?: number;
    },
    options?: {
      idempotencyKey?: string;
      budget?: { perQuery?: number };
      throwOnFailure?: boolean;
    },
  ): Promise<Query>;

  lookup(id: string): Promise<Query>;
}

/** @internal — also used by DirectionsModuleImpl */
export class QueriesModuleImpl implements QueriesModule {
  private readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }

  async submit(
    request: {
      datasetId: string;
      operationId: string;
      parameters?: Record<string, unknown>;
      maxRecords?: number;
    },
    options?: {
      idempotencyKey?: string;
      budget?: { perQuery?: number };
      throwOnFailure?: boolean;
    },
  ): Promise<Query> {
    const idempotencyKey = options?.idempotencyKey ?? randomUUID();

    // Pre-flight budget check: estimate before submission.
    if (options?.budget?.perQuery !== undefined) {
      const estimate = await this.http.request<{ estimatedTokens?: number }>(
        'POST',
        `/v1/datasets/${encodeURIComponent(request.datasetId)}/queries/estimate`,
        {
          body: {
            operationId: request.operationId,
            parameters: request.parameters,
            maxRecords: request.maxRecords,
          },
        },
      );
      if (
        estimate.estimatedTokens !== undefined &&
        estimate.estimatedTokens > options.budget.perQuery
      ) {
        throw new SpendingLimitError(
          `Estimated tokens (${estimate.estimatedTokens}) exceed the per-query budget (${options.budget.perQuery}).`,
          undefined,
        );
      }
    }

    const accepted = await this.http.request<ApiQueryAccepted>('POST', '/v1/queries', {
      body: {
        datasetId: request.datasetId,
        operationId: request.operationId,
        parameters: request.parameters,
        maxRecords: request.maxRecords,
      },
      idempotencyKey,
    });

    // Post-accept budget check: edge case where reservation exceeds estimate.
    if (
      options?.budget?.perQuery !== undefined &&
      accepted.tokensReserved > options.budget.perQuery
    ) {
      throw new SpendingLimitError(
        `Reserved tokens (${accepted.tokensReserved}) exceed the per-query budget (${options.budget.perQuery}).`,
        accepted.queryId,
      );
    }

    return makeQuery(accepted.queryId, this.http, {
      throwOnFailure: options?.throwOnFailure ?? false,
    });
  }

  async lookup(id: string): Promise<Query> {
    // Verify the query exists before returning.
    await this.http.request<ApiQueryStatus>('GET', `/v1/queries/${id}`);
    return makeQuery(id, this.http, { throwOnFailure: false });
  }
}

function makeQuery(
  queryId: string,
  http: HttpClient,
  _opts: { throwOnFailure: boolean },
): Query {
  return {
    id: queryId,
    async wait(
      waitOptions?: { timeout?: number },
    ): Promise<QueryResult | { timedOut: true; lastStatus: QueryStatus | null; reservedTokens: number | null }> {
      const timeoutMs = waitOptions?.timeout ?? DEFAULT_TIMEOUT_MS;
      const deadline = Date.now() + timeoutMs;

      let status: ApiQueryStatus | null = null;

      while (Date.now() < deadline) {
        status = await http.request<ApiQueryStatus>('GET', `/v1/queries/${queryId}`);

        if (TERMINAL_STATUSES.has(status.status)) break;

        const pollDelay = (status.pollAfterSeconds ?? DEFAULT_POLL_INTERVAL_MS / 1000) * 1000;
        const remaining = deadline - Date.now();
        await sleep(Math.min(pollDelay, remaining));
      }

      if (!status || !TERMINAL_STATUSES.has(status.status)) {
        return {
          timedOut: true,
          lastStatus: status ? apiStatusToSdk(status.status) : null,
          reservedTokens: status?.tokensReserved ?? null,
        };
      }

      return makeQueryResult(queryId, status, http);
    },
  };
}

function makeQueryResult(
  queryId: string,
  status: ApiQueryStatus,
  http: HttpClient,
): QueryResult {
  const sdkStatus = apiStatusToSdk(status.status);

  return {
    status: sdkStatus,
    errors:
      status.error
        ? [{ input: queryId, code: 'QUERY_FAILED', message: status.error, retryable: false }]
        : [],
    cost: {
      estimated: status.tokensReserved,
      reserved: status.tokensReserved,
      final: status.tokensCost ?? null,
    },
    recordCount: status.recordCount ?? 0,
    hasMore: false,
    expiresAt: null,

    async *rawRecords(): AsyncIterable<unknown> {
      let cursor: string | undefined = undefined;
      do {
        const url: string = `/v1/queries/${queryId}/results${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
        const resp: ApiQueryResultsResponse & { nextCursor?: string } = await http.request<ApiQueryResultsResponse & { nextCursor?: string }>('GET', url);
        for (const record of resp.results ?? []) {
          yield record;
        }
        cursor = resp.nextCursor;
      } while (cursor);
    },

    async *profiles(): AsyncIterable<NormalizedProfile> {
      let cursor: string | undefined = undefined;
      do {
        const url: string = `/v1/queries/${queryId}/results${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
        const resp: ApiQueryResultsResponse & { nextCursor?: string } = await http.request<ApiQueryResultsResponse & { nextCursor?: string }>('GET', url);
        for (const record of resp.results ?? []) {
          yield recordToProfile(record as Record<string, unknown>);
        }
        cursor = resp.nextCursor;
      } while (cursor);
    },

    /**
     * @remarks The External API does not expose a files endpoint.
     * This iterable is always empty. To download large result sets,
     * use the query export endpoint (POST /v1/queries/:id/export) directly.
     */
    files(): AsyncIterable<StoredFile> {
      return (async function* () {
        // No-op — yield nothing.
      })();
    },
  };
}

/** Map API status enum to SDK QueryStatus type. */
function apiStatusToSdk(apiStatus: string): QueryStatus {
  switch (apiStatus) {
    case 'pending': return 'pending';
    case 'executing': return 'running';
    case 'completed': return 'completed';
    case 'failed': return 'failed';
    case 'expired': return 'expired';
    default: return 'failed';
  }
}

/** Normalize a raw record into a NormalizedProfile.
 *
 * External dataset records are raw provider payloads and rarely carry platform
 * identity fields (`gwId`, `entityType`). This function tries common field name
 * aliases so that records normalised by gw-datasets-api (which adds these fields)
 * and raw provider records (which don't) are both handled gracefully.
 *
 * All non-underscore fields are surfaced in `attributes` so callers can access
 * the full provider payload via `profile.plain()` regardless of whether the
 * record contains platform identity fields.
 */
function recordToProfile(record: Record<string, unknown>): NormalizedProfile {
  // Try common field-name aliases for platform-injected identity fields.
  const gwId =
    strField(record, 'gwId') ??
    strField(record, 'gw_id') ??
    strField(record, '_gwId');

  const entityType =
    strField(record, 'entityType') ??
    strField(record, 'entity_type') ??
    strField(record, 'type') ??
    'unknown';

  const sourceQuery = strField(record, '_queryId') ?? '';
  const sourceDataset = strField(record, '_datasetId') ?? '';

  // Include ALL non-underscore fields in attributes, including identity fields
  // when present, so callers can reach them via profile.valuesOf('gwId') etc.
  // Underscore-prefixed keys (_queryId, _datasetId) are platform metadata and skipped.
  const attributes: Record<string, { value: unknown; sourceDataset: string; sourceQuery: string }[]> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith('_')) continue;
    attributes[key] = [{ value, sourceDataset, sourceQuery }];
  }

  const errorEnvelope = 'error' in record && record['billing_eligible'] === false;

  return {
    gwId,
    entityType,
    attributes,
    valuesOf(attribute: string) {
      return attributes[attribute] ?? [];
    },
    plain() {
      const out: Record<string, unknown> = {};
      for (const [key, vals] of Object.entries(attributes)) {
        out[key] = vals.length === 1 ? vals[0]!.value : vals.map((v) => v.value);
      }
      return out;
    },
    isErrorEnvelope() {
      return errorEnvelope;
    },
  };
}

function strField(record: Record<string, unknown>, key: string): string | undefined {
  return typeof record[key] === 'string' ? (record[key] as string) : undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
