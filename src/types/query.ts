/** Query type definitions. */

export type QueryStatus = 'pending' | 'running' | 'completed' | 'partial' | 'failed' | 'expired';

export interface QueryError {
  input: string;
  code: string;
  message: string;
  retryable: boolean;
}

export interface QueryCost {
  estimated: number;
  reserved: number;
  final: number | null;
}

export interface QueryResult {
  status: QueryStatus;
  errors: QueryError[];
  cost: QueryCost;
  recordCount: number;
  hasMore: boolean;
  expiresAt: Date | null;
  rawRecords(): AsyncIterable<unknown>;
  profiles(): AsyncIterable<import('./profile.js').NormalizedProfile>;
  files(): AsyncIterable<import('./file.js').StoredFile>;
}

export interface Query {
  id: string;
  wait(options?: { timeout?: number }): Promise<QueryResult | { timedOut: true; lastStatus: QueryStatus | null; reservedTokens: number | null }>;
}
