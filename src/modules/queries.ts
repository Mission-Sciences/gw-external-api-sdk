/** Queries module placeholder. */
export interface QueriesModule {
  submit(request: unknown, options?: { idempotencyKey?: string; budget?: { perQuery?: number }; throwOnFailure?: boolean }): Promise<import('../types/query.js').Query>;
  lookup(id: string): Promise<import('../types/query.js').Query>;
}
