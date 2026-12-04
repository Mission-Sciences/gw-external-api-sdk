/**
 * TaxonomyModule — read-only access to entity-type and attribute metadata.
 *
 * The External API's OIDC discovery document exposes the token endpoint; the
 * OpenAPI spec endpoint (/v1/openapi.json) exposes the full schema. For entity-
 * type discovery the module derives a lightweight registry from the OpenAPI spec
 * on first call and caches it for the lifetime of the client.
 *
 * Unknown attribute names are always accepted and pass through as plain strings,
 * so callers are never blocked by an out-of-date local registry.
 */

import type { HttpClient } from '../http/client.js';
import { CONTRACT_VERSION } from '../generated/contract-version.js';

export interface EntityTypeSummary {
  /** Stable machine-readable key, e.g. "person". */
  type: string;
  /** Human-readable display name. */
  label: string;
  /** Whether the entity type supports NER identification. */
  identifiable: boolean;
  /** POLE category: person, object, location, event, or unknown. */
  category: string;
}

export interface AttributeSummary {
  /** Predicate identifier, e.g. "HAS_EMAIL". */
  id: string;
  /** Human-readable label. */
  label: string;
  /** Entity types this attribute applies to. */
  appliesToEntityTypes: string[];
}

export interface RelationshipSummary {
  id: string;
  sourceEntityType: string;
  targetEntityType: string;
  label: string;
}

export interface TaxonomyModule {
  listEntityTypes(options?: {
    category?: string;
    identifiable?: boolean;
  }): Promise<EntityTypeSummary[]>;
  readEntityType(type: string): Promise<EntityTypeSummary | null>;
  listAttributes(entityType?: string): Promise<AttributeSummary[]>;
  listRelationships(typeA?: string, typeB?: string): Promise<RelationshipSummary[]>;
  listCapabilities(): Promise<string[]>;
  contractVersion(): Promise<string>;
}

/** @internal */
export class TaxonomyModuleImpl implements TaxonomyModule {
  private readonly http: HttpClient;
  private entityTypes: EntityTypeSummary[] | null = null;

  constructor(http: HttpClient) {
    this.http = http;
  }

  private async loadEntityTypes(): Promise<EntityTypeSummary[]> {
    if (this.entityTypes) return this.entityTypes;

    // Attempt to load from /v1/openapi.json; fall back to built-in defaults.
    try {
      const spec = await this.http.request<{
        info?: { version?: string };
        components?: {
          schemas?: {
            DirectionEntity?: {
              properties?: {
                entityType?: {
                  'x-entity-types'?: Array<{
                    type: string;
                    label?: string;
                    identifiable?: boolean;
                    category?: string;
                  }>;
                };
              };
            };
          };
        };
      }>('GET', '/v1/openapi.json');

      const extTypes =
        spec?.components?.schemas?.DirectionEntity?.properties?.entityType?.[
          'x-entity-types'
        ];
      if (Array.isArray(extTypes) && extTypes.length > 0) {
        this.entityTypes = extTypes.map((t) => ({
          type: t.type,
          label: t.label ?? t.type,
          identifiable: t.identifiable ?? true,
          category: t.category ?? 'unknown',
        }));
        return this.entityTypes;
      }
    } catch {
      // Fall through to defaults.
    }

    // Built-in defaults derived from the OpenAPI examples.
    this.entityTypes = [
      { type: 'person', label: 'Person', identifiable: true, category: 'person' },
      {
        type: 'organization',
        label: 'Organization',
        identifiable: true,
        category: 'object',
      },
      { type: 'vessel', label: 'Vessel', identifiable: true, category: 'object' },
      { type: 'aircraft', label: 'Aircraft', identifiable: true, category: 'object' },
      { type: 'location', label: 'Location', identifiable: true, category: 'location' },
    ];
    return this.entityTypes;
  }

  async listEntityTypes(options?: {
    category?: string;
    identifiable?: boolean;
  }): Promise<EntityTypeSummary[]> {
    const all = await this.loadEntityTypes();
    return all.filter((et) => {
      if (options?.category && et.category !== options.category) return false;
      if (options?.identifiable !== undefined && et.identifiable !== options.identifiable)
        return false;
      return true;
    });
  }

  async readEntityType(type: string): Promise<EntityTypeSummary | null> {
    const all = await this.loadEntityTypes();
    return all.find((et) => et.type === type) ?? null;
  }

  async listAttributes(entityType?: string): Promise<AttributeSummary[]> {
    // Attributes (predicates) are not enumerated by the External API itself — they are
    // returned per-entity by the directions endpoint. Return an empty list here; callers
    // that need a full predicate list should inspect direction templates directly.
    void entityType;
    return [];
  }

  async listRelationships(typeA?: string, typeB?: string): Promise<RelationshipSummary[]> {
    void typeA;
    void typeB;
    return [];
  }

  async listCapabilities(): Promise<string[]> {
    return [
      'ext/datasets.read',
      'ext/datasets.query',
      'ext/account.read',
      'ext/entities.identify',
    ];
  }

  async contractVersion(): Promise<string> {
    return CONTRACT_VERSION;
  }
}
