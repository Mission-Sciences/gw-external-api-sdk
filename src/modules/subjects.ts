/** Subjects module placeholder. */
export interface SubjectsModule {
  build(entityType: string, options?: { attributes?: Record<string, unknown>; related?: unknown[] }): import('../types/subject.js').Subject;
  identify(text: string, options?: { createEntities?: boolean }): Promise<{ entities: import('../types/subject.js').Subject[]; relationships: unknown[]; subject?: import('../types/subject.js').Subject }>;
}
