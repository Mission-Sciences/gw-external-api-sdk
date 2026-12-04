/** Directions module placeholder. */
export interface DirectionsModule {
  forSubject(subject: import('../types/subject.js').Subject, options?: { attributes?: string[] }): Promise<import('../types/direction.js').DirectionStep[]>;
  forEntityType(entityType: string): Promise<unknown[]>;
}
