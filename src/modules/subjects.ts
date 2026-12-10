/**
 * SubjectsModule — build subject representations and identify entity mentions.
 *
 * `build()` is a pure in-memory factory (no network call).
 * `identify()` calls POST /v1/entities/identify and maps the response into Subject objects.
 */

import type { HttpClient } from '../http/client.js';
import type { Subject, RelatedEntity } from '../types/subject.js';
import type { components } from '../generated/api.js';
import { normalizeSubjectDescription } from '../lib/normalize.js';

type IdentifyResponse = components['schemas']['EntitiesIdentifyResponse'];
type EntityMention = components['schemas']['ExternalEntityMention'];

export interface SubjectsModule {
  /**
   * Build a Subject value object without a network call.
   * The returned subject can be passed to `gw.directions.forSubject()`.
   */
  build(
    entityType: string,
    options?: {
      attributes?: Record<string, unknown>;
      related?: RelatedEntity[];
    },
  ): Subject;

  /**
   * Extract entity mentions from free text.
   * Returns a list of identified subjects, plus the highest-confidence one as `subject`.
   */
  identify(
    text: string,
    options?: { createEntities?: boolean },
  ): Promise<{
    entities: Subject[];
    relationships: unknown[];
    subject?: Subject;
  }>;
}

/** @internal */
export class SubjectsModuleImpl implements SubjectsModule {
  private readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }

  build(
    entityType: string,
    options?: {
      attributes?: Record<string, unknown>;
      related?: RelatedEntity[];
    },
  ): Subject {
    return {
      entityType,
      attributes: options?.attributes ?? {},
      related: options?.related ?? [],
    };
  }

  async identify(
    text: string,
    options?: { createEntities?: boolean },
  ): Promise<{
    entities: Subject[];
    relationships: unknown[];
    subject?: Subject;
  }> {
    const resp = await this.http.request<IdentifyResponse>('POST', '/v1/entities/identify', {
      body: {
        text: normalizeSubjectDescription(text),
        createMissing: options?.createEntities === true,
      },
    });

    const entities = (resp.entities ?? []).map(mentionToSubject);

    const topEntity = resp.entities
      ?.slice()
      .sort((a, b) => b.confidence - a.confidence)[0];

    return {
      entities,
      relationships: [],
      subject: topEntity ? mentionToSubject(topEntity) : undefined,
    };
  }
}

function mentionToSubject(mention: EntityMention): Subject {
  const attrs: Record<string, unknown> = {
    mentionText: mention.mentionText,
    confidence: mention.confidence,
    resolved: mention.resolved,
  };

  if (mention.gwId) {
    attrs['gwId'] = mention.gwId;
    // Build canonicalId in gw:{entityType}:{id} form from the gwId (which is already in that form).
    attrs['canonicalId'] = mention.gwId;
  }
  if (mention.canonicalName) {
    attrs['name'] = mention.canonicalName;
  }

  return {
    entityType: mention.entityType,
    attributes: attrs,
    related: [],
  };
}
