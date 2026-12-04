/** Source type definitions. */

export interface SourceReliability {
  successRate: number;
  blockRate: number;
  typicalRecordCount: number | null;
  period: string;
  queryCount: number;
  insufficientData: boolean;
}

export interface SourceOperation {
  id: string;
  capabilities: string[];
  typicalPrice: number;
  reliability: SourceReliability;
}
