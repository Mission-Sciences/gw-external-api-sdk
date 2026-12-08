/** Source type definitions. */

export interface DatasetEndpointInfo {
  operationId: string;
  description?: string;
}

export interface SourceOperation {
  id: string;
  name: string;
  slug?: string;
  status: string;
  visibility: string;
  description?: string;
  tags: string[];
  credentialMode: string;
  enabledEndpoints: DatasetEndpointInfo[];
  maxRecordsPerQuery?: number;
}
