/** Sources module placeholder. */
export interface SourcesModule {
  search(options?: { capability?: string; entityType?: string; text?: string }): Promise<import('../types/source.js').SourceOperation[]>;
  read(operationId: string): Promise<unknown>;
}
