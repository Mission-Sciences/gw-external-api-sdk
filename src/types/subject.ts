/** Subject type definitions. */

export interface Subject {
  entityType: string;
  attributes: Record<string, unknown>;
  related: RelatedEntity[];
}

export interface RelatedEntity {
  relationship: string;
  entity: Subject;
  qualifiers?: Record<string, unknown>;
}
