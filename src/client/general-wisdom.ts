/**
 * GeneralWisdom — the main SDK client.
 *
 * Instantiate once with service-account credentials. All SDK methods are
 * accessible via this instance. Token renewal and rate-limit handling are
 * automatic and transparent to the caller.
 *
 * @example
 * ```typescript
 * const gw = new GeneralWisdom({
 *   clientId: process.env.GW_CLIENT_ID!,
 *   clientSecret: process.env.GW_CLIENT_SECRET!,
 *   // environment defaults to 'prod'; pass environment: 'dev' for the dev environment
 * });
 * ```
 */

import { HttpClient } from '../http/client.js';
import type { DirectionsModule } from '../modules/directions.js';
import { DirectionsModuleImpl } from '../modules/directions.js';
import type { QueriesModule } from '../modules/queries.js';
import { QueriesModuleImpl } from '../modules/queries.js';
import type { SourcesModule } from '../modules/sources.js';
import { SourcesModuleImpl } from '../modules/sources.js';
import type { SubjectsModule } from '../modules/subjects.js';
import { SubjectsModuleImpl } from '../modules/subjects.js';
import type { TaxonomyModule } from '../modules/taxonomy.js';
import { TaxonomyModuleImpl } from '../modules/taxonomy.js';
import { CONTRACT_VERSION } from '../generated/contract-version.js';

const BASE_URLS: Record<'dev' | 'prod', string> = {
  dev: 'https://external.dev.generalwisdom.com',
  prod: 'https://external.platform.generalwisdom.com',
};

export interface GeneralWisdomOptions {
  /** Service-account client ID. */
  clientId: string;
  /** Service-account client secret. MUST NOT appear in logs or error output. */
  clientSecret: string;
  /**
   * Platform environment.
   * @default 'prod'
   */
  environment?: 'dev' | 'prod';
  /**
   * Override the API base URL for testing or local environments.
   * Takes precedence over `environment`.
   */
  address?: string;
  /**
   * Maximum number of retries on rate-limit (429) responses.
   * @default 3
   */
  retries?: number;
  /**
   * Optional spending limit per query submission (in tokens).
   * A submission that would reserve more than this amount is refused before
   * it reaches the API.
   */
  budget?: {
    perQuery?: number;
  };
  /**
   * Per-request timeout in milliseconds. Requests that exceed this duration
   * are aborted and throw `NetworkError` with code `REQUEST_TIMEOUT`.
   * @default 30_000
   */
  requestTimeout?: number;
  /**
   * Custom `fetch` implementation. Useful for testing or environments where the
   * global `fetch` is unavailable or should be replaced (e.g. Node.js HTTP proxies).
   * Defaults to `globalThis.fetch`.
   */
  fetchImpl?: typeof globalThis.fetch;
}

/** General Wisdom SDK client. Instantiate once and reuse across requests. */
export class GeneralWisdom {
  readonly subjects: SubjectsModule;
  readonly directions: DirectionsModule;
  readonly queries: QueriesModule;
  readonly sources: SourcesModule;
  readonly taxonomy: TaxonomyModule;

  private readonly http: HttpClient;
  private readonly defaultBudget: GeneralWisdomOptions['budget'];

  constructor(options: GeneralWisdomOptions) {
    // Detect browser environment and refuse startup.
    if (typeof (globalThis as Record<string, unknown>)['window'] !== 'undefined') {
      throw new Error(
        'GeneralWisdom SDK is for server-side use only. ' +
          'It cannot be used in a browser because it handles service-account credentials. ' +
          'Use a backend proxy to call the External API from a frontend application.',
      );
    }

    const baseUrl = options.address ?? BASE_URLS[options.environment ?? 'prod'];
    const envLabel = options.address ?? (options.environment ?? 'prod');
    this.http = new HttpClient(
      baseUrl,
      options.clientId,
      options.clientSecret,
      options.retries ?? 3,
      options.requestTimeout,
      options.fetchImpl,
      envLabel,
    );
    this.defaultBudget = options.budget;

    // Create modules.
    const subjectsImpl = new SubjectsModuleImpl(this.http);
    const queriesImpl = new QueriesModuleImpl(this.http);
    const directionsImpl = new DirectionsModuleImpl(this.http);
    const sourcesImpl = new SourcesModuleImpl(this.http);
    const taxonomyImpl = new TaxonomyModuleImpl(this.http);

    // Wire the directions → queries circular dependency without exposing internals.
    directionsImpl._setQueriesGetter(() => queriesImpl);

    this.subjects = subjectsImpl;
    this.queries = queriesImpl;
    this.directions = directionsImpl;
    this.sources = sourcesImpl;
    this.taxonomy = taxonomyImpl;
  }

  /**
   * Read the account token balance.
   * Requires the `ext/account.read` scope.
   */
  async balance(): Promise<{ available: number; reserved: number; total: number }> {
    const resp = await this.http.request<{
      available: number;
      reserved: number;
      total: number;
    }>('GET', '/v1/account/balance');
    return { available: resp.available, reserved: resp.reserved, total: resp.total };
  }

  /**
   * Read token usage for a given period.
   * Requires the `ext/account.read` scope.
   */
  async usage(period: { from: Date; to: Date }): Promise<{ tokens: number; queryCount: number; requestCount: number }> {
    const from = period.from.toISOString().split('T')[0]!;
    const to = period.to.toISOString().split('T')[0]!;
    const resp = await this.http.request<{ tokensReserved: number; queryCount: number; requestCount: number }>(
      'GET',
      `/v1/account/usage?from=${from}&to=${to}`,
    );
    return { tokens: resp.tokensReserved, queryCount: resp.queryCount, requestCount: resp.requestCount };
  }

  /**
   * Estimate the cost of a query request.
   * Returns the estimate or throws `ValidationError` / `InsufficientBalanceError`.
   */
  async price(
    request: {
      datasetId: string;
      operationId: string;
      parameters?: Record<string, unknown>;
      maxRecords?: number;
    },
    _params?: { budget?: { perQuery?: number } },
  ): Promise<{ estimatedTokens: number; reservedTokens: number }> {
    const resp = await this.http.request<{ estimatedTokens: number }>(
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
    return { estimatedTokens: resp.estimatedTokens, reservedTokens: resp.estimatedTokens };
  }

  /**
   * Version of the External API OpenAPI spec this SDK was built from.
   * Use for client-side contract compatibility checks.
   */
  static contractVersion(): string {
    return CONTRACT_VERSION;
  }
}
