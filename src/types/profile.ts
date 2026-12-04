/** Profile type definitions. */

export interface AttributeValue {
  value: unknown;
  sourceDataset: string;
  sourceQuery: string;
}

export interface NormalizedProfile {
  gwId?: string;
  entityType: string;
  attributes: Record<string, AttributeValue[]>;
  valuesOf(attribute: string): AttributeValue[];
  plain(): Record<string, unknown>;
}
