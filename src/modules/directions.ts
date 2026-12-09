/**
 * DirectionsModule — retrieve dataset direction templates for a subject.
 *
 * A direction template describes which datasets cover each predicate (attribute)
 * for a given entity. Each DatasetBinding becomes a DirectionOption that the
 * caller can estimate or submit as a query.
 */

import type { HttpClient } from '../http/client.js';
import type { Subject } from '../types/subject.js';
import type { DirectionStep, DirectionOption } from '../types/direction.js';
import type { Query } from '../types/query.js';
import type { components } from '../generated/api.js';
import type { QueriesModuleImpl } from './queries.js';
import { SpendingLimitError, NoReadyOptionsError } from '../errors/index.js';

type DirectionsResponse = components['schemas']['DirectionsResponse'];
type DirectionsRequest = components['schemas']['DirectionsRequest'];
type DatasetBinding = components['schemas']['DatasetBinding'];

export interface DirectionsModule {
  /**
   * Retrieve direction options for a resolved subject.
   * The subject must have a `canonicalId` attribute from `subjects.identify()`.
   *
   * @param options.throwIfNoneReady - When `true`, throws `NoReadyOptionsError` if every
   *   binding returned has at least one missing required input (i.e. none are ready to submit).
   *   Defaults to `false` so existing callers that handle `undefined` are unaffected.
   */
  forSubject(
    subject: Subject,
    options?: { attributes?: string[]; throwIfNoneReady?: boolean },
  ): Promise<DirectionStep[]>;

  /**
   * Retrieve directions for a known entity type without a specific subject.
   * Calls GET /v1/directions?entityType=... and falls back to a built-in
   * static list if the endpoint returns 404.
   */
  forEntityType(entityType: string): Promise<DirectionStep[]>;
}

/** @internal */
export class DirectionsModuleImpl implements DirectionsModule {
  private readonly http: HttpClient;
  private getQueries: (() => QueriesModuleImpl) | null = null;

  constructor(http: HttpClient) {
    this.http = http;
  }

  /** Called by GeneralWisdom after all modules are created to avoid circular deps. */
  _setQueriesGetter(getter: () => QueriesModuleImpl): void {
    this.getQueries = getter;
  }

  async forSubject(
    subject: Subject,
    options?: { attributes?: string[]; throwIfNoneReady?: boolean },
  ): Promise<DirectionStep[]> {
    const canonicalId = subject.attributes['canonicalId'] as string | undefined;
    if (!canonicalId) {
      throw new Error(
        'Subject must have a canonicalId to fetch directions. ' +
          'Call subjects.identify() first to resolve the entity.',
      );
    }

    const name =
      (subject.attributes['name'] as string | undefined) ??
      (subject.attributes['mentionText'] as string | undefined);

    const reqBody: DirectionsRequest = {
      entity: {
        canonicalId,
        entityType: subject.entityType,
        entitySubtype: 'default',
        ...(name ? { name } : {}),
      },
      ...(options?.attributes?.length ? { focusPredicates: options.attributes } : {}),
    };

    const resp = await this.http.request<DirectionsResponse>('POST', '/v1/directions', {
      body: reqBody,
    });

    const steps = this.responseToSteps(resp, subject);

    if (options?.throwIfNoneReady) {
      const allOptions = steps.flatMap((s) => s.options);
      const hasReady = allOptions.some((o) => o.ready);
      if (!hasReady) {
        const missing = [...new Set(allOptions.flatMap((o) => o.missingInputs))];
        throw new NoReadyOptionsError(steps.length, allOptions.length, missing);
      }
    }

    return steps;
  }

  async forEntityType(entityType: string): Promise<DirectionStep[]> {
    try {
      const resp = await this.http.request<{
        directionTemplate: DirectionsResponse['directionTemplate'];
        uncoveredPredicates?: string[];
      }>('GET', `/v1/directions?entityType=${encodeURIComponent(entityType)}`);

      const subject = this.buildFallbackSubject(entityType);
      return resp.directionTemplate.predicateBindings.map((pb) => ({
        attribute: pb.predicate,
        options: pb.bindings.map((b) => this.bindingToOption(b, pb.predicate, subject)),
      }));
    } catch (err) {
      // Fall back to built-in static list when the endpoint is not yet deployed.
      if (
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        (err as { status: number }).status === 404
      ) {
        return this.staticFallback(entityType);
      }
      throw err;
    }
  }

  private staticFallback(entityType: string): DirectionStep[] {
    const builtIn: Record<string, string[]> = {
      person: ['HAS_EMAIL', 'HAS_EMPLOYER', 'HAS_LOCATION', 'HAS_PHONE'],
      organization: ['HAS_ADDRESS', 'HAS_REGISTERED_AGENT', 'HAS_DIRECTOR', 'HAS_FILING'],
      vessel: ['HAS_FLAG', 'HAS_IMO', 'HAS_OWNER', 'HAS_PORT_CALL'],
      aircraft: ['HAS_REGISTRATION', 'HAS_OWNER', 'HAS_ROUTE'],
      location: ['HAS_COORDINATES', 'HAS_COUNTRY', 'HAS_POSTAL_CODE'],
    };
    return (builtIn[entityType] ?? []).map((p) => ({ attribute: p, options: [] }));
  }

  private buildFallbackSubject(entityType: string): Subject {
    return { entityType, attributes: {}, related: [] };
  }

  private responseToSteps(resp: DirectionsResponse, subject: Subject): DirectionStep[] {
    return resp.directionTemplate.predicateBindings.map((pb) => ({
      attribute: pb.predicate,
      options: pb.bindings.map((binding) =>
        this.bindingToOption(binding, pb.predicate, subject),
      ),
    }));
  }

  private bindingToOption(
    binding: DatasetBinding,
    predicate: string,
    subject: Subject,
  ): DirectionOption {
    // Resolve parameter template using subject attributes.
    const inputs = resolveTemplate(binding.paramTemplate ?? {}, subject);

    // Resolve operationId: top-level field takes precedence; fall back to
    // binding.endpoint.operationId which is how the live API populates it.
    const operationId = binding.operationId ?? binding.endpoint?.operationId;

    // Detect unresolved placeholders → missingInputs
    const unresolved = new Set<string>();
    for (const v of Object.values(inputs)) {
      if (typeof v === 'string') {
        for (const m of v.matchAll(/\{\{(\w+)\}\}/g)) {
          unresolved.add(m[1]!);
        }
      }
    }
    if (!binding.datasetId) unresolved.add('datasetId');
    if (!operationId) unresolved.add('operationId');
    // nonQueryable: true means the binding points to a platform-internal service
    // (e.g. gw-platform-datasets). Callers must NOT submit it. Treat as not ready.
    if (binding.nonQueryable) unresolved.add('nonQueryable');
    const missingInputs = [...unresolved];
    const ready = missingInputs.length === 0;

    const http = this.http;
    const getQueries = this.getQueries;

    return {
      ready,
      missingInputs,
      inputs,
      async estimate(): Promise<{ estimatedTokens: number; reservedTokens: number }> {
        if (!binding.datasetId || !operationId) {
          return { estimatedTokens: 0, reservedTokens: 0 };
        }
        const resp = await http.request<{ estimatedTokens: number; maxRecords?: number }>(
          'POST',
          `/v1/datasets/${binding.datasetId}/queries/estimate`,
          {
            body: {
              operationId,
              parameters: inputs,
              maxRecords: binding.maxRecords,
            },
          },
        );
        return {
          estimatedTokens: resp.estimatedTokens,
          reservedTokens: resp.estimatedTokens,
        };
      },
      async submit(params?: { budget?: { perQuery?: number } }): Promise<Query> {
        if (!ready) {
          throw new Error(
            `Direction option for predicate "${predicate}" is not ready: missing ${missingInputs.join(', ')}`,
          );
        }
        if (!getQueries) {
          throw new Error('SDK not fully initialised; queries module unavailable.');
        }
        if (params?.budget?.perQuery !== undefined) {
          const estimate = await this.estimate();
          if (estimate.estimatedTokens > params.budget.perQuery) {
            throw new SpendingLimitError(
              `Estimated cost (${estimate.estimatedTokens} tokens) exceeds per-query budget (${params.budget.perQuery}).`,
            );
          }
        }
        return getQueries().submit(
          {
            datasetId: binding.datasetId!,
            operationId: operationId!,
            parameters: inputs,
            maxRecords: binding.maxRecords,
          },
          params,
        );
      },
    };
  }
}

/**
 * Flatten body/input wrappers from a param template, then substitute
 * `{{subjectName}}` and `{{subjectCanonicalId}}` placeholders.
 */
function resolveTemplate(
  template: Record<string, unknown>,
  subject: Subject,
): Record<string, unknown> {
  // Flatten body wrapper
  let flat: Record<string, unknown> = { ...template };
  if (
    typeof flat['body'] === 'object' &&
    flat['body'] !== null &&
    !Array.isArray(flat['body'])
  ) {
    const { body, ...rest } = flat;
    flat = { ...(body as Record<string, unknown>), ...rest };
  }
  // Flatten input wrapper
  if (
    typeof flat['input'] === 'object' &&
    flat['input'] !== null &&
    !Array.isArray(flat['input'])
  ) {
    const { input, ...rest } = flat;
    flat = { ...(input as Record<string, unknown>), ...rest };
  }

  const name =
    (subject.attributes['name'] as string | undefined) ??
    (subject.attributes['mentionText'] as string | undefined) ??
    '';
  const canonicalId = (subject.attributes['canonicalId'] as string | undefined) ?? '';

  const resolved: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) {
    resolved[k] = typeof v === 'string'
      ? v
          .replace(/\{\{subjectName\}\}/g, name)
          .replace(/\{\{subjectCanonicalId\}\}/g, canonicalId)
      : v;
  }
  return resolved;
}
