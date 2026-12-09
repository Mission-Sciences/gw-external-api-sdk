/**
 * SourcesModule — browse datasets visible to the caller's Organization.
 *
 * Maps the External API's /v1/datasets and /v1/datasets/search endpoints into
 * the SDK's SourceOperation shape for display and selection.
 */

import type { HttpClient } from '../http/client.js';
import type { SourceOperation, OperationInputField, ResponseFieldMapping } from '../types/source.js';
import type { components } from '../generated/api.js';

type DatasetSummary = components['schemas']['DatasetSummary'];
type DatasetDetail = components['schemas']['DatasetDetail'];

export interface SourcesModule {
  search(options?: {
    capability?: string;
    entityType?: string;
    text?: string;
  }): Promise<SourceOperation[]>;

  read(operationId: string): Promise<SourceOperation | null>;
}

/** @internal */
export class SourcesModuleImpl implements SourcesModule {
  private readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }

  async search(options?: {
    capability?: string;
    entityType?: string;
    text?: string;
  }): Promise<SourceOperation[]> {
    const query = [options?.text, options?.entityType, options?.capability]
      .filter(Boolean)
      .join(' ');

    const resp = await this.http.request<{ items?: DatasetSummary[]; datasets?: DatasetSummary[] }>(
      'POST',
      '/v1/datasets/search',
      {
        body: query ? { query, size: 50 } : { size: 50 },
      },
    );

    const items: DatasetSummary[] = resp.items ?? resp.datasets ?? [];
    return items.map(summaryToOperation);
  }

  async read(operationId: string): Promise<SourceOperation | null> {
    try {
      const detail = await this.http.request<DatasetDetail>(
        'GET',
        `/v1/datasets/${encodeURIComponent(operationId)}`,
      );
      return detailToOperation(detail);
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        (err as { status: number }).status === 404
      ) {
        return null;
      }
      throw err;
    }
  }
}

function summaryToOperation(ds: DatasetSummary): SourceOperation {
  return {
    id: ds.id,
    name: ds.name,
    slug: ds.slug,
    status: ds.status,
    visibility: ds.visibility,
    description: ds.description,
    tags: ds.tags ?? [],
    credentialMode: ds.credentialMode ?? 'none',
    enabledEndpoints: [],
    maxRecordsPerQuery: undefined,
    providerName: ds.providerName,
    actorId: ds.actorId,
  };
}

function detailToOperation(ds: DatasetDetail): SourceOperation {
  return {
    id: ds.id,
    name: ds.name,
    slug: ds.slug,
    status: ds.status,
    visibility: ds.visibility,
    description: ds.description,
    tags: ds.tags ?? [],
    credentialMode: ds.credentialMode ?? 'none',
    enabledEndpoints: (ds.enabledEndpoints ?? []).map((ep) => ({
      operationId: ep.operationId,
      description: ep.description,
      inputs: ep.inputs as OperationInputField[] | undefined,
      responseMappings: ep.responseMappings as ResponseFieldMapping[] | undefined,
      complete: ep.complete,
      unknownParts: ep.unknownParts,
      errorRowFormat: ep.errorRowFormat,
      recordLimit: ep.recordLimit,
    })),
    maxRecordsPerQuery: ds.maxRecordsPerQuery,
  };
}
