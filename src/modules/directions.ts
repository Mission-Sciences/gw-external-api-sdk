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
import { SpendingLimitError } from '../errors/index.js';

type DirectionsResponse = components['schemas']['DirectionsResponse'];
type DirectionsRequest = components['schemas']['DirectionsRequest'];
type DatasetBinding = components['schemas']['DatasetBinding'];

export interface DirectionsModule {
  /**
   * Retrieve direction options for a resolved subject.
   * The subject must have a `canonicalId` attribute from `subjects.identify()`.
   */
  forSubject(
    subject: Subject,
    options?: { attributes?: string[] },
  ): Promise<DirectionStep[]>;

  /**
   * Retrieve directions for a known entity type without a specific subject.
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
    options?: { attributes?: string[] },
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

    return this.responseToSteps(resp, subject);
  }

  async forEntityType(entityType: string): Promise<DirectionStep[]> {
    // Without a resolved subject we cannot call POST /v1/directions, which requires a
    // canonicalId. Build a minimal template from the taxonomy's built-in defaults so
    // callers get a stable (but binding-free) step list they can iterate.
    const builtInPredicates: Record<string, string[]> = {
      person: ['HAS_EMAIL', 'HAS_EMPLOYER', 'HAS_LOCATION', 'HAS_PHONE'],
      organization: ['HAS_ADDRESS', 'HAS_REGISTERED_AGENT', 'HAS_DIRECTOR', 'HAS_FILING'],
      vessel: ['HAS_FLAG', 'HAS_IMO', 'HAS_OWNER', 'HAS_PORT_CALL'],
      aircraft: ['HAS_REGISTRATION', 'HAS_OWNER', 'HAS_ROUTE'],
      location: ['HAS_COORDINATES', 'HAS_COUNTRY', 'HAS_POSTAL_CODE'],
    };

    const predicates = builtInPredicates[entityType] ?? [];
    return predicates.map((predicate) => ({ attribute: predicate, options: [] }));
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
    const ready = !!(binding.datasetId && binding.operationId);
    const missingInputs: string[] = [];

    if (!binding.datasetId) missingInputs.push('datasetId');
    if (!binding.operationId) missingInputs.push('operationId');

    // Resolve parameter template using subject attributes.
    const inputs = resolveTemplate(
      binding.paramTemplate ?? {},
      subject,
    );

    const http = this.http;
    const getQueries = this.getQueries;

    return {
      ready,
      missingInputs,
      inputs,
      async estimate(): Promise<{ estimatedTokens: number; reservedTokens: number }> {
        if (!binding.datasetId || !binding.operationId) {
          return { estimatedTokens: 0, reservedTokens: 0 };
        }
        const resp = await http.request<{ estimatedTokens: number; maxRecords?: number }>(
          'POST',
          `/v1/datasets/${binding.datasetId}/queries/estimate`,
          {
            body: {
              operationId: binding.operationId,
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
            operationId: binding.operationId!,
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
 * Substitute `{{subjectName}}` and `{{subjectCanonicalId}}` placeholders inside
 * a param template using subject attribute values.
 */
function resolveTemplate(
  template: Record<string, unknown>,
  subject: Subject,
): Record<string, unknown> {
  const name =
    (subject.attributes['name'] as string | undefined) ??
    (subject.attributes['mentionText'] as string | undefined) ??
    '';
  const canonicalId = (subject.attributes['canonicalId'] as string | undefined) ?? '';

  const substitute = (v: unknown): unknown => {
    if (typeof v !== 'string') return v;
    return v
      .replace(/\{\{subjectName\}\}/g, name)
      .replace(/\{\{subjectCanonicalId\}\}/g, canonicalId);
  };

  return Object.fromEntries(
    Object.entries(template).map(([k, v]) => [k, substitute(v)]),
  );
}
