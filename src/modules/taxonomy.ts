/** Taxonomy module placeholder. */
export interface TaxonomyModule {
  listEntityTypes(options?: { category?: string; identifiable?: boolean }): Promise<unknown[]>;
  readEntityType(type: string): Promise<unknown>;
  listAttributes(entityType?: string): Promise<unknown[]>;
  listRelationships(typeA?: string, typeB?: string): Promise<unknown[]>;
  listCapabilities(): Promise<string[]>;
  contractVersion(): Promise<string>;
}
