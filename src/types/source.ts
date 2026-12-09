/** Source type definitions. */

/** One MDI-derived input field for a dataset endpoint operation. */
export interface OperationInputField {
  name: string;
  type?: string;
  required: boolean;
  role?: string;
  expectedKind?: string;
  description?: string;
  default?: unknown;
  example?: unknown;
  minLength?: number;
  maxLength?: number;
  enum?: unknown[];
}

/** Mapping from a response field to a canonical predicate attribute. */
export interface ResponseFieldMapping {
  responseField: string;
  attribute: string;
}

export interface DatasetEndpointInfo {
  operationId: string;
  description?: string;
  /** MDI-derived input field descriptions. Present when MDI data is available. */
  inputs?: OperationInputField[];
  /** Mapping from response fields to canonical predicate attributes. */
  responseMappings?: ResponseFieldMapping[];
  /** True when every input's role and kind are known. */
  complete?: boolean;
  /** Aspects of the description not yet recorded. */
  unknownParts?: string[];
  /** How the source signals an error row in results. */
  errorRowFormat?: string;
  /** Maximum records per query; absent means no platform limit. */
  recordLimit?: number;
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
  /** Upstream provider type (e.g. "apify", "openapi"). */
  providerName?: string;
  /** Provider-internal dataset identifier (e.g. Apify actor handle). */
  actorId?: string;
}
