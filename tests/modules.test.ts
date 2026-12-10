/**
 * Tests for SubjectsModule, DirectionsModule, QueriesModule, and SourcesModule
 * with fetch mocking.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GeneralWisdom } from '../src/index.js';

const BASE_URL = 'https://external.dev.example.com';
const OIDC_URL = 'https://auth.example.com/oauth2/token';

function mockFetch(handlers: Record<string, () => Response>) {
  return vi.fn().mockImplementation((url: string) => {
    for (const [pattern, handler] of Object.entries(handlers)) {
      if (url.includes(pattern)) return Promise.resolve(handler());
    }
    throw new Error(`Unexpected fetch call: ${url}`);
  });
}

function ok(body: unknown, status = 200): Response {
  return {
    ok: true,
    status,
    json: () => Promise.resolve(body),
    headers: { get: () => null },
  } as unknown as Response;
}

function notFound(): Response {
  return {
    ok: false,
    status: 404,
    json: () => Promise.resolve({ code: 'not_found', detail: 'Not found' }),
    headers: { get: () => null },
  } as unknown as Response;
}

function notFoundWithCode(code: string, detail: string): Response {
  return {
    ok: false,
    status: 404,
    json: () => Promise.resolve({ code, detail }),
    headers: { get: () => null },
  } as unknown as Response;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('subjects.build', () => {
  it('creates a subject without network call', () => {
    // No fetch should be needed for build().
    const gw = new GeneralWisdom({
      clientId: 'cid',
      clientSecret: 'csec',
      address: BASE_URL,
    });

    const subject = gw.subjects.build('person', {
      attributes: { name: 'Alice' },
    });

    expect(subject.entityType).toBe('person');
    expect(subject.attributes['name']).toBe('Alice');
    expect(subject.related).toEqual([]);
  });
});

describe('subjects.identify', () => {
  it('calls POST /v1/entities/identify and maps response to Subject array', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        'openid-configuration': () =>
          ok({ token_endpoint: OIDC_URL }),
        '/oauth2/token': () =>
          ok({ access_token: 'tok', expires_in: 3600 }),
        '/v1/entities/identify': () =>
          ok({
            entities: [
              {
                mentionText: 'Elon Musk',
                entityType: 'person',
                confidence: 0.97,
                gwId: 'gw:person:elon-1',
                canonicalName: 'Elon Musk',
                resolved: true,
              },
            ],
            meta: { nerUsed: true, prepassHits: 0 },
          }),
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const result = await gw.subjects.identify('Elon Musk founded SpaceX');

    expect(result.entities).toHaveLength(1);
    expect(result.entities[0]?.entityType).toBe('person');
    expect(result.entities[0]?.attributes['gwId']).toBe('gw:person:elon-1');
    expect(result.subject?.entityType).toBe('person');
  });

  it('defaults createMissing to false (opt-in)', async () => {
    let capturedBody: unknown;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string, init?: { body?: string }) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/entities/identify')) {
          capturedBody = JSON.parse(init?.body ?? '{}');
          return Promise.resolve(ok({ entities: [], meta: {} }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    // Call without options — should default to createMissing: false
    await gw.subjects.identify('Some text');

    expect((capturedBody as Record<string, unknown>)['createMissing']).toBe(false);
  });

  it('sets createMissing to true when createEntities: true is passed', async () => {
    let capturedBody: unknown;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string, init?: { body?: string }) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/entities/identify')) {
          capturedBody = JSON.parse(init?.body ?? '{}');
          return Promise.resolve(ok({ entities: [], meta: {} }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    await gw.subjects.identify('Some text', { createEntities: true });

    expect((capturedBody as Record<string, unknown>)['createMissing']).toBe(true);
  });
});

describe('queries.submit', () => {
  it('calls POST /v1/queries with an idempotency key', async () => {
    let capturedBody: unknown;
    let capturedIdempotencyKey: string | undefined;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string, init?: { body?: string; headers?: Record<string, string> }) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/queries') && !url.includes('/v1/queries/')) {
          capturedBody = JSON.parse(init?.body ?? '{}');
          capturedIdempotencyKey = init?.headers?.['Idempotency-Key'];
          return Promise.resolve(ok({
            queryId: 'qry_01',
            status: 'pending',
            tokensReserved: 10,
            submittedAt: new Date().toISOString(),
          }, 202));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.submit({
      datasetId: 'd1e2f3a4-b5c6-7890-abcd-ef1234567890',
      operationId: 'search_by_name',
      parameters: { name: 'Acme' },
    }, { idempotencyKey: 'explicit-key' });

    expect(query.id).toBe('qry_01');
    expect(capturedIdempotencyKey).toBe('explicit-key');
    expect((capturedBody as Record<string, unknown>)['operationId']).toBe('search_by_name');
  });

  it('auto-generates idempotency key when not provided', async () => {
    let capturedKey: string | undefined;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string, init?: { headers?: Record<string, string> }) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        capturedKey = init?.headers?.['Idempotency-Key'];
        return Promise.resolve(ok({
          queryId: 'qry_02',
          status: 'pending',
          tokensReserved: 5,
          submittedAt: new Date().toISOString(),
        }, 202));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    await gw.queries.submit({ datasetId: 'ds-1', operationId: 'op-1' });

    expect(capturedKey).toBeTruthy();
    // Should be a valid UUID format.
    expect(capturedKey).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('calls estimate endpoint BEFORE submission when budget is set', async () => {
    const callOrder: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/queries/estimate')) {
          callOrder.push('estimate');
          return Promise.resolve(ok({ estimatedTokens: 30 }));
        }
        if (url.includes('/v1/queries') && !url.includes('/v1/queries/')) {
          callOrder.push('submit');
          return Promise.resolve(ok({
            queryId: 'qry_budget_ok',
            status: 'pending',
            tokensReserved: 30,
            submittedAt: new Date().toISOString(),
          }, 202));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    await gw.queries.submit(
      { datasetId: 'ds-budget', operationId: 'op-1' },
      { budget: { perQuery: 100 } },
    );

    expect(callOrder[0]).toBe('estimate');
    expect(callOrder[1]).toBe('submit');
  });

  it('throws SpendingLimitError before submission when estimate exceeds budget', async () => {
    const { SpendingLimitError } = await import('../src/errors/index.js');
    let submitCalled = false;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/queries/estimate')) {
          return Promise.resolve(ok({ estimatedTokens: 200 }));
        }
        if (url.includes('/v1/queries') && !url.includes('/v1/queries/')) {
          submitCalled = true;
          return Promise.resolve(ok({
            queryId: 'qry_never',
            status: 'pending',
            tokensReserved: 200,
            submittedAt: new Date().toISOString(),
          }, 202));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const err = await gw.queries.submit(
      { datasetId: 'ds-1', operationId: 'op-1' },
      { budget: { perQuery: 50 } },
    ).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(SpendingLimitError);
    expect((err as InstanceType<typeof SpendingLimitError>).queryId).toBeUndefined();
    expect(submitCalled).toBe(false);
  });

  it('throws SpendingLimitError with queryId when post-accept check fires', async () => {
    const { SpendingLimitError } = await import('../src/errors/index.js');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/queries/estimate')) {
          // Estimate is within budget — no pre-flight throw
          return Promise.resolve(ok({ estimatedTokens: 40 }));
        }
        // Returns reserved tokens exceeding the budget (edge case)
        return Promise.resolve(ok({
          queryId: 'qry_budget',
          status: 'pending',
          tokensReserved: 100,
          submittedAt: new Date().toISOString(),
        }, 202));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const err = await gw.queries.submit(
      { datasetId: 'ds-1', operationId: 'op-1' },
      { budget: { perQuery: 50 } },
    ).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(SpendingLimitError);
    expect((err as InstanceType<typeof SpendingLimitError>).queryId).toBe('qry_budget');
  });

  it('throws NotFoundError with code dataset_not_found when the dataset is not queryable', async () => {
    const { NotFoundError } = await import('../src/errors/index.js');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/queries') && !url.includes('/v1/queries/')) {
          return Promise.resolve(notFoundWithCode('dataset_not_found', 'dataset not found: internal-name'));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const err = await gw.queries.submit({ datasetId: 'ds-no-query', operationId: 'op-1' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(NotFoundError);
    expect((err as InstanceType<typeof NotFoundError>).code).toBe('dataset_not_found');
    expect((err as InstanceType<typeof NotFoundError>).status).toBe(404);
    // message should not expose internal service names
    expect((err as InstanceType<typeof NotFoundError>).message).not.toContain('internal-name');
    expect((err as InstanceType<typeof NotFoundError>).message).toContain('not externally queryable');
  });

  it('throws NotFoundError with code entity_not_found when the entity does not exist', async () => {
    const { NotFoundError } = await import('../src/errors/index.js');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/queries') && !url.includes('/v1/queries/')) {
          return Promise.resolve(notFoundWithCode('entity_not_found', 'Entity does not exist'));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const err = await gw.queries.submit({ datasetId: 'ds-1', operationId: 'op-1' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(NotFoundError);
    expect((err as InstanceType<typeof NotFoundError>).code).toBe('entity_not_found');
    expect((err as InstanceType<typeof NotFoundError>).status).toBe(404);
  });
});

describe('query.wait', () => {
  it('polls until terminal status and returns QueryResult', async () => {
    let pollCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/queries/qry_wait') && !url.includes('/results')) {
          pollCount++;
          const status = pollCount < 3 ? 'executing' : 'completed';
          return Promise.resolve(ok({
            queryId: 'qry_wait',
            status,
            tokensReserved: 10,
            tokensCost: 8,
            recordCount: 2,
            submittedAt: new Date().toISOString(),
            pollAfterSeconds: 0,
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_wait');
    const result = await query.wait();

    expect('timedOut' in result).toBe(false);
    if (!('timedOut' in result)) {
      expect(result.status).toBe('completed');
      expect(result.cost.final).toBe(8);
      expect(result.recordCount).toBe(2);
    }
    expect(pollCount).toBeGreaterThanOrEqual(3);
  });

  it('returns timedOut with lastStatus and reservedTokens when timeout expires', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        // Always return 'executing' — never completes.
        return Promise.resolve(ok({
          queryId: 'qry_slow',
          status: 'executing',
          tokensReserved: 42,
          submittedAt: new Date().toISOString(),
          pollAfterSeconds: 0,
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_slow');
    const result = await query.wait({ timeout: 50 }); // 50 ms timeout

    expect('timedOut' in result && (result as { timedOut: true }).timedOut).toBe(true);
    if ('timedOut' in result) {
      expect(result.lastStatus).toBe('running');
      expect(result.reservedTokens).toBe(42);
    }
  });
});

describe('QueryResult.rawRecords pagination', () => {
  it('follows nextCursor across pages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results?cursor=page2')) {
          return Promise.resolve(ok({ results: [{ id: 'rec3' }, { id: 'rec4' }], nextCursor: undefined }));
        }
        if (url.includes('/results')) {
          return Promise.resolve(ok({ results: [{ id: 'rec1' }, { id: 'rec2' }], nextCursor: 'page2' }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_pages',
          status: 'completed',
          tokensReserved: 5,
          recordCount: 4,
          submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_pages');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const records: unknown[] = [];
    for await (const r of result.rawRecords()) {
      records.push(r);
    }
    expect(records).toHaveLength(4);
    expect((records[0] as { id: string }).id).toBe('rec1');
    expect((records[3] as { id: string }).id).toBe('rec4');
  });
});

describe('QueryResult.profiles', () => {
  it('converts platform-normalised records (with gwId/entityType) correctly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results')) {
          return Promise.resolve(ok({
            queryId: 'qry_p',
            results: [
              { entityType: 'person', gwId: 'gw:person:1', name: 'Alice', email: 'alice@example.com' },
            ],
          }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_p', status: 'completed', tokensReserved: 5,
          recordCount: 1, submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_p');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const profiles: unknown[] = [];
    for await (const profile of result.profiles()) profiles.push(profile);

    expect(profiles).toHaveLength(1);
    const p = profiles[0] as { gwId: string | undefined; entityType: string; valuesOf: (k: string) => unknown[] };
    expect(p.gwId).toBe('gw:person:1');
    expect(p.entityType).toBe('person');
    expect(p.valuesOf('email')).toHaveLength(1);
    // gwId and entityType are also accessible as attributes
    expect(p.valuesOf('gwId')).toHaveLength(1);
  });

  it('handles raw provider records (no gwId/entityType) gracefully', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results')) {
          return Promise.resolve(ok({
            queryId: 'qry_raw',
            results: [
              // Real external dataset record shape — no gwId, no entityType
              { companyName: 'Acme Corp', country: 'US', totalShipments: 42, scrapedAt: '2026-01-01' },
            ],
          }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_raw', status: 'completed', tokensReserved: 5,
          recordCount: 1, submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_raw');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const profiles: unknown[] = [];
    for await (const profile of result.profiles()) profiles.push(profile);

    expect(profiles).toHaveLength(1);
    const p = profiles[0] as { gwId: string | undefined; entityType: string; valuesOf: (k: string) => unknown[]; plain: () => Record<string,unknown> };
    // graceful fallbacks for missing platform fields
    expect(p.gwId).toBeUndefined();
    expect(p.entityType).toBe('unknown');
    // provider fields are fully accessible
    expect(p.valuesOf('companyName')[0]).toEqual(expect.objectContaining({ value: 'Acme Corp' }));
    expect(p.plain()['country']).toBe('US');
    expect(p.plain()['totalShipments']).toBe(42);
  });

  it('resolves gwId and entityType from snake_case aliases', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results')) {
          return Promise.resolve(ok({
            queryId: 'qry_alias',
            results: [{ gw_id: 'gw:org:999', entity_type: 'organization', name: 'GW Corp' }],
          }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_alias', status: 'completed', tokensReserved: 5,
          recordCount: 1, submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_alias');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const profiles: unknown[] = [];
    for await (const profile of result.profiles()) profiles.push(profile);

    const p = profiles[0] as { gwId: string | undefined; entityType: string };
    expect(p.gwId).toBe('gw:org:999');
    expect(p.entityType).toBe('organization');
  });

  // ---- isErrorEnvelope() ----

  it('isErrorEnvelope() returns true for a billing_eligible:false error envelope', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results')) {
          return Promise.resolve(ok({
            queryId: 'qry_err',
            results: [
              {
                status: 'not_covered',
                error_class: 'owner_search_requires_county',
                error: 'owner-search-requires-county: statewide owner search requires a county',
                billing_eligible: false,
                owner_name: null,
                parcel_id: null,
              },
            ],
          }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_err', status: 'completed', tokensReserved: 9,
          tokensCost: 9, recordCount: 1, submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_err');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const profiles: unknown[] = [];
    for await (const profile of result.profiles()) profiles.push(profile);

    expect(profiles).toHaveLength(1);
    const p = profiles[0] as { isErrorEnvelope: () => boolean; plain: () => Record<string, unknown>; gwId: unknown; entityType: string };
    expect(p.isErrorEnvelope()).toBe(true);
    // plain() still contains the full error payload so callers can inspect it
    expect(p.plain()['billing_eligible']).toBe(false);
    expect(typeof p.plain()['error']).toBe('string');
    // graceful fallbacks for missing platform identity fields
    expect(p.gwId).toBeUndefined();
    expect(p.entityType).toBe('unknown');
  });

  it('isErrorEnvelope() returns false for a normal data record', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results')) {
          return Promise.resolve(ok({
            queryId: 'qry_normal',
            results: [
              { parcel_id: 'VA-001', assessed_value: 350000, billing_eligible: true },
            ],
          }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_normal', status: 'completed', tokensReserved: 5,
          tokensCost: 5, recordCount: 1, submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_normal');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const profiles: unknown[] = [];
    for await (const profile of result.profiles()) profiles.push(profile);

    expect(profiles).toHaveLength(1);
    const p = profiles[0] as { isErrorEnvelope: () => boolean };
    expect(p.isErrorEnvelope()).toBe(false);
  });

  it('isErrorEnvelope() returns false when billing_eligible is absent (treat as normal)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results')) {
          return Promise.resolve(ok({
            queryId: 'qry_no_billing_field',
            results: [
              // Legacy record shape — no billing_eligible field at all
              { companyName: 'Acme Corp', country: 'US' },
            ],
          }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_no_billing_field', status: 'completed', tokensReserved: 3,
          recordCount: 1, submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_no_billing_field');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const profiles: unknown[] = [];
    for await (const profile of result.profiles()) profiles.push(profile);

    const p = profiles[0] as { isErrorEnvelope: () => boolean };
    expect(p.isErrorEnvelope()).toBe(false);
  });

  it('profiles() still yields error envelopes — callers can inspect them', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/results')) {
          return Promise.resolve(ok({
            queryId: 'qry_mixed',
            results: [
              { parcel_id: 'VA-001', assessed_value: 350000, billing_eligible: true },
              {
                status: 'not_covered',
                error_class: 'owner_search_requires_county',
                error: 'statewide search not supported for VA',
                billing_eligible: false,
              },
            ],
          }));
        }
        return Promise.resolve(ok({
          queryId: 'qry_mixed', status: 'completed', tokensReserved: 5,
          tokensCost: 5, recordCount: 2, submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_mixed');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const allProfiles: unknown[] = [];
    for await (const profile of result.profiles()) allProfiles.push(profile);

    // Both records are yielded — SDK does not suppress error envelopes
    expect(allProfiles).toHaveLength(2);
    const withError = allProfiles.filter((p) => (p as { isErrorEnvelope: () => boolean }).isErrorEnvelope());
    const withoutError = allProfiles.filter((p) => !(p as { isErrorEnvelope: () => boolean }).isErrorEnvelope());
    expect(withError).toHaveLength(1);
    expect(withoutError).toHaveLength(1);
  });
});

describe('sources.search', () => {
  it('maps real DatasetSummary fields to SourceOperation', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        'openid-configuration': () => ok({ token_endpoint: OIDC_URL }),
        '/oauth2/token': () => ok({ access_token: 'tok', expires_in: 3600 }),
        '/v1/datasets/search': () => ok({
          items: [
            {
              id: 'ds-123',
              name: 'UK Companies House',
              description: 'Real-time UK company data.',
              slug: 'companieshouse_uk',
              status: 'active',
              visibility: 'public',
              tags: ['organization', 'uk'],
              credentialMode: 'none',
            },
          ],
        }),
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const results = await gw.sources.search({ text: 'companies' });

    expect(results).toHaveLength(1);
    const src = results[0]!;
    expect(src.id).toBe('ds-123');
    expect(src.name).toBe('UK Companies House');
    expect(src.slug).toBe('companieshouse_uk');
    expect(src.status).toBe('active');
    expect(src.visibility).toBe('public');
    expect(src.tags).toContain('organization');
    expect(src.credentialMode).toBe('none');
  });
});

describe('sources.read', () => {
  it('maps real DatasetDetail fields to SourceOperation', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        'openid-configuration': () => ok({ token_endpoint: OIDC_URL }),
        '/oauth2/token': () => ok({ access_token: 'tok', expires_in: 3600 }),
        '/v1/datasets/': () => ok({
          id: 'ds-456',
          name: 'OFAC SDN List',
          description: 'US Treasury sanctions.',
          slug: 'ofac_sdn',
          status: 'active',
          visibility: 'public',
          tags: ['sanctions'],
          credentialMode: 'none',
          maxRecordsPerQuery: 500,
          enabledEndpoints: [
            { operationId: 'search_by_name', description: 'Search by name' },
          ],
        }),
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const src = await gw.sources.read('ds-456');

    expect(src).not.toBeNull();
    expect(src!.id).toBe('ds-456');
    expect(src!.name).toBe('OFAC SDN List');
    expect(src!.maxRecordsPerQuery).toBe(500);
    expect(src!.enabledEndpoints).toHaveLength(1);
    expect(src!.enabledEndpoints[0]?.operationId).toBe('search_by_name');
  });
});

describe('GeneralWisdom.balance', () => {
  it('calls GET /v1/account/balance', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/account/balance')) {
          return Promise.resolve(ok({ orgId: 'org-1', available: 9000, reserved: 500, total: 9500 }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const bal = await gw.balance();

    expect(bal.available).toBe(9000);
    expect(bal.reserved).toBe(500);
    expect(bal.total).toBe(9500);
  });
});

describe('GeneralWisdom.usage', () => {
  it('calls GET /v1/account/usage with date range and returns queryCount/requestCount', async () => {
    let capturedUrl: string | undefined;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/account/usage')) {
          capturedUrl = url;
          return Promise.resolve(ok({
            serviceAccountId: 'gwsa_01',
            orgId: 'org_01',
            from: '2026-09-01',
            to: '2026-09-30',
            queryCount: 42,
            tokensReserved: 3800,
            requestCount: 120,
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const result = await gw.usage({
      from: new Date('2026-09-01'),
      to: new Date('2026-09-30'),
    });

    expect(result.tokens).toBe(3800);
    expect(result.queryCount).toBe(42);
    expect(result.requestCount).toBe(120);
    expect(capturedUrl).toContain('from=2026-09-01');
    expect(capturedUrl).toContain('to=2026-09-30');
  });
});

describe('GeneralWisdom.price', () => {
  it('calls POST /v1/datasets/{id}/queries/estimate', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/queries/estimate')) {
          return Promise.resolve(ok({ estimatedTokens: 50, maxRecords: 100 }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const estimate = await gw.price({
      datasetId: 'd1e2f3a4-b5c6-7890-abcd-ef1234567890',
      operationId: 'search_by_name',
      parameters: { name: 'Acme' },
    });

    expect(estimate.estimatedTokens).toBe(50);
    expect(estimate.reservedTokens).toBe(50);
  });
});

describe('directions.forEntityType', () => {
  it('falls back to static list when API returns 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) return Promise.resolve(notFound());
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const steps = await gw.directions.forEntityType('person');

    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((s) => typeof s.attribute === 'string')).toBe(true);
    expect(steps.every((s) => Array.isArray(s.options))).toBe(true);
    // Static fallback always has empty options.
    expect(steps.every((s) => s.options.length === 0)).toBe(true);
  });

  it('returns vessel predicates for vessel entity type (static fallback)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        return Promise.resolve(notFound());
      }),
    );
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const steps = await gw.directions.forEntityType('vessel');
    const attributes = steps.map((s) => s.attribute);
    expect(attributes).toContain('HAS_FLAG');
  });

  it('returns empty array for unknown entity type (static fallback)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        return Promise.resolve(notFound());
      }),
    );
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const steps = await gw.directions.forEntityType('unknown_type');
    expect(steps).toEqual([]);
  });

  it('uses live API response when endpoint exists', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                { predicate: 'HAS_EMAIL', bindings: [] },
                { predicate: 'HAS_EMPLOYER', bindings: [] },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const steps = await gw.directions.forEntityType('person');
    expect(steps.map((s) => s.attribute)).toEqual(['HAS_EMAIL', 'HAS_EMPLOYER']);
  });
});

describe('directions resolveTemplate', () => {
  it('flattens body wrapper and substitutes placeholders', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                {
                  predicate: 'HAS_EMAIL',
                  bindings: [
                    {
                      datasetId: 'ds-1',
                      operationId: 'search',
                      paramTemplate: {
                        body: { name: '{{subjectName}}', id: '{{subjectCanonicalId}}' },
                      },
                    },
                  ],
                },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const subject = gw.subjects.build('person', {
      attributes: { name: 'Alice', canonicalId: 'gw:person:alice' },
    });
    // We need a canonicalId to call forSubject.
    // Use forEntityType fallback instead, by getting directions for subject directly:
    // simulate by calling the directions mock above via forSubject
    const subjectWithCanonicalId = {
      ...subject,
      attributes: { ...subject.attributes, canonicalId: 'gw:person:alice' },
    };
    const steps = await gw.directions.forSubject(subjectWithCanonicalId);

    expect(steps).toHaveLength(1);
    const opt = steps[0]!.options[0]!;
    // After flattening body wrapper, name and id are top-level.
    expect(opt.inputs['name']).toBe('Alice');
    expect(opt.inputs['id']).toBe('gw:person:alice');
  });

  it('detects unresolved placeholders and marks option as not ready', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                {
                  predicate: 'HAS_EMPLOYER',
                  bindings: [
                    {
                      datasetId: 'ds-2',
                      operationId: 'lookup',
                      paramTemplate: {
                        // {{unknownVar}} is not substituted by resolveTemplate
                        query: '{{unknownVar}}',
                        name: '{{subjectName}}',
                      },
                    },
                  ],
                },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const subject = {
      entityType: 'person',
      attributes: { name: 'Bob', canonicalId: 'gw:person:bob' },
      related: [],
    };
    const steps = await gw.directions.forSubject(subject);

    expect(steps).toHaveLength(1);
    const opt = steps[0]!.options[0]!;
    // {{unknownVar}} is unresolved → missingInputs should contain it.
    expect(opt.missingInputs).toContain('unknownVar');
    expect(opt.ready).toBe(false);
  });

  // ---- Reproducer: Bug 1 — operationId only in binding.endpoint.operationId ----
  it('reads operationId from binding.endpoint when top-level operationId is absent (reproducer)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                {
                  predicate: 'HAS_EMAIL',
                  bindings: [
                    {
                      datasetId: 'd1e2f3a4-b5c6-7890-abcd-ef1234567890',
                      // No top-level operationId — matches the live API shape
                      endpoint: {
                        path: '/v1/person/search',
                        method: 'POST',
                        operationId: 'search_by_name',
                      },
                      paramTemplate: { name: '{{subjectName}}' },
                      rank: 0,
                    },
                  ],
                },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const subject = {
      entityType: 'person',
      attributes: { name: 'Alice', canonicalId: 'gw:person:alice' },
      related: [],
    };
    const steps = await gw.directions.forSubject(subject);

    expect(steps).toHaveLength(1);
    const opt = steps[0]!.options[0]!;
    // Before the fix: ready was false because binding.operationId is absent.
    // After the fix: binding.endpoint.operationId is used → ready is true.
    expect(opt.ready).toBe(true);
    expect(opt.missingInputs).toHaveLength(0);
  });

  // ---- Reproducer: Bug 1 — top-level operationId still takes precedence ----
  it('prefers top-level operationId over endpoint.operationId when both are present', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                {
                  predicate: 'HAS_PHONE',
                  bindings: [
                    {
                      datasetId: 'ds-phone',
                      operationId: 'top_level_op',
                      endpoint: {
                        path: '/v1/phone',
                        method: 'POST',
                        operationId: 'endpoint_op',
                      },
                      rank: 0,
                    },
                  ],
                },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const subject = {
      entityType: 'person',
      attributes: { name: 'Carol', canonicalId: 'gw:person:carol' },
      related: [],
    };
    const steps = await gw.directions.forSubject(subject);
    const opt = steps[0]!.options[0]!;
    expect(opt.ready).toBe(true);
  });

  // ---- Reproducer: Bug 2 — NoReadyOptionsError thrown when throwIfNoneReady: true ----
  it('throws NoReadyOptionsError when throwIfNoneReady is true and no binding is ready', async () => {
    const { NoReadyOptionsError } = await import('../src/errors/index.js');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                {
                  predicate: 'HAS_EMAIL',
                  bindings: [
                    {
                      // Missing both datasetId and operationId — nothing is ready
                      paramTemplate: {},
                      rank: 0,
                    },
                  ],
                },
                {
                  predicate: 'HAS_EMPLOYER',
                  bindings: [
                    {
                      datasetId: 'ds-emp',
                      // No operationId anywhere — not ready
                      paramTemplate: {},
                      rank: 0,
                    },
                  ],
                },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const subject = {
      entityType: 'person',
      attributes: { name: 'Dave', canonicalId: 'gw:person:dave' },
      related: [],
    };

    const err = await gw.directions.forSubject(subject, { throwIfNoneReady: true })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(NoReadyOptionsError);
    const nre = err as InstanceType<typeof NoReadyOptionsError>;
    expect(nre.predicateCount).toBe(2);
    expect(nre.bindingCount).toBe(2);
    expect(nre.missingInputs).toContain('operationId');
    expect(nre.code).toBe('NO_READY_OPTIONS');
  });

  it('does NOT throw when throwIfNoneReady is false (default) even if nothing is ready', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                {
                  predicate: 'HAS_EMAIL',
                  bindings: [{ paramTemplate: {}, rank: 0 }],
                },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const subject = {
      entityType: 'person',
      attributes: { name: 'Eve', canonicalId: 'gw:person:eve' },
      related: [],
    };

    // Default (throwIfNoneReady omitted) — should return steps without throwing
    const steps = await gw.directions.forSubject(subject);
    expect(steps).toHaveLength(1);
    expect(steps[0]!.options[0]!.ready).toBe(false);
  });
});

describe('taxonomy.listEntityTypes', () => {
  it('returns built-in defaults when API is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        // openapi.json returns empty / no entity types.
        return Promise.resolve(ok({ components: {} }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const types = await gw.taxonomy.listEntityTypes();

    expect(types.length).toBeGreaterThan(0);
    const names = types.map((t) => t.type);
    expect(names).toContain('person');
    expect(names).toContain('vessel');
  });

  it('filters by category', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const people = await gw.taxonomy.listEntityTypes({ category: 'person' });

    expect(people.every((t) => t.category === 'person')).toBe(true);
  });

  it('contractVersion returns current version string', async () => {
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const version = await gw.taxonomy.contractVersion();
    expect(typeof version).toBe('string');
    expect(version.length).toBeGreaterThan(0);
  });
});

// ---- nonQueryable binding is treated as not ready ----
describe('directions nonQueryable filter', () => {
  it('marks nonQueryable bindings as not ready', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/directions')) {
          return Promise.resolve(ok({
            directionTemplate: {
              predicateBindings: [
                {
                  predicate: 'HAS_CANONICAL_ID',
                  bindings: [
                    {
                      datasetId: 'gw-platform-datasets',
                      operationId: 'identify',
                      nonQueryable: true,
                      paramTemplate: { name: '{{subjectName}}' },
                      rank: 0,
                    },
                  ],
                },
                {
                  predicate: 'HAS_EMAIL',
                  bindings: [
                    {
                      datasetId: 'real-ds-id',
                      operationId: 'search',
                      paramTemplate: { name: '{{subjectName}}' },
                      rank: 0,
                    },
                  ],
                },
              ],
            },
          }));
        }
        return Promise.resolve(ok({}));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const subject = {
      entityType: 'person',
      attributes: { name: 'Alice', canonicalId: 'gw:person:alice' },
      related: [],
    };
    const steps = await gw.directions.forSubject(subject);
    const opts = steps.flatMap(s => s.options);
    const nonQueryable = opts.find(o => o.missingInputs.includes('nonQueryable'));
    const queryable = opts.find(o => o.ready);
    expect(nonQueryable).toBeDefined();
    expect(nonQueryable?.ready).toBe(false);
    expect(queryable?.ready).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Bug fixes: billing-eligible-false-not, estimate-no-input-schema,
//            quoted-nickname-resolution-person
// ---------------------------------------------------------------------------

import { normalizeSubjectDescription } from '../src/lib/normalize.js';
import { ValidationError } from '../src/errors/index.js';

describe('NormalizedProfile.isErrorEnvelope (billing-eligible-false-not)', () => {
  function makeGw() {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/queries/q_err/results'))
          return Promise.resolve(ok({
            results: [
              { status: 'not_covered', error_class: 'owner_search_requires_county', error: 'owner-search-requires-county: ...', billing_eligible: false, owner_name: null },
              { status: 'completed', billing_eligible: true, owner_name: 'Alice', parcel_id: '123' },
            ],
          }));
        if (url.includes('/v1/queries/q_err'))
          return Promise.resolve(ok({ queryId: 'q_err', status: 'completed', tokensReserved: 9, tokensCost: 9, recordCount: 1, submittedAt: new Date().toISOString() }));
        throw new Error(`Unexpected fetch call: ${url}`);
      }),
    );
    return new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
  }

  it('marks error envelope with billing_eligible:false as isErrorEnvelope()=true', async () => {
    const gw = makeGw();
    const query = await gw.queries.lookup('q_err');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('timed out');

    const profiles: { isErrorEnvelope(): boolean; plain(): Record<string, unknown> }[] = [];
    for await (const p of result.profiles()) {
      profiles.push(p);
    }

    expect(profiles).toHaveLength(2);
    expect(profiles[0]!.isErrorEnvelope()).toBe(true);
    expect(profiles[0]!.plain()['billing_eligible']).toBe(false);
  });

  it('marks normal completed record as isErrorEnvelope()=false', async () => {
    const gw = makeGw();
    const query = await gw.queries.lookup('q_err');
    const result = await query.wait();
    if ('timedOut' in result) throw new Error('timed out');

    const profiles: unknown[] = [];
    for await (const p of result.profiles()) {
      profiles.push(p);
    }

    // Second record (billing_eligible:true) should not be an error envelope
    const second = profiles[1] as { isErrorEnvelope(): boolean };
    expect(second.isErrorEnvelope()).toBe(false);
  });
});

describe('HttpClient upstream-422 from 502 (estimate-no-input-schema)', () => {
  it('throws ValidationError when 502 carries upstream 422 indicator', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        'openid-configuration': () => ok({ token_endpoint: OIDC_URL }),
        '/oauth2/token': () => ok({ access_token: 'tok', expires_in: 3600 }),
        '/v1/queries': () => ({
          ok: false,
          status: 502,
          json: () =>
            Promise.resolve({
              code: 'upstream_error',
              detail: 'upstream returned HTTP 422: actor input validation failed',
            }),
          headers: { get: () => null },
        } as unknown as Response),
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });

    await expect(
      gw.queries.submit({
        datasetId: 'some-ds',
        operationId: 'runActor',
        parameters: {},
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('keeps throwing ApiError for genuine 502 infrastructure errors', async () => {
    const { ApiError: ApiErrorClass } = await import('../src/errors/index.js');
    vi.stubGlobal(
      'fetch',
      mockFetch({
        'openid-configuration': () => ok({ token_endpoint: OIDC_URL }),
        '/oauth2/token': () => ok({ access_token: 'tok', expires_in: 3600 }),
        '/v1/queries': () => ({
          ok: false,
          status: 502,
          json: () => Promise.resolve({ code: 'api_error', detail: 'Bad gateway' }),
          headers: { get: () => null },
        } as unknown as Response),
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });

    await expect(
      gw.queries.submit({
        datasetId: 'some-ds',
        operationId: 'runActor',
        parameters: {},
      }),
    ).rejects.toBeInstanceOf(ApiErrorClass);
  });
});

describe('normalizeSubjectDescription (quoted-nickname-resolution-person)', () => {
  it('strips a double-quoted inline nickname flanked by name words', () => {
    expect(normalizeSubjectDescription('Carlton "Bubba" Fox')).toBe('Carlton Fox');
  });

  it('strips nickname with trailing role', () => {
    expect(normalizeSubjectDescription('Jane "JJ" Doe, CEO')).toBe('Jane Doe, CEO');
  });

  it('leaves a leading quoted word untouched (not flanked on left)', () => {
    expect(normalizeSubjectDescription('"Acme" Corp')).toBe('"Acme" Corp');
  });

  it('leaves a trailing quoted word untouched (not followed by word char or comma)', () => {
    expect(normalizeSubjectDescription('The "King"')).toBe('The "King"');
  });

  it('strips multiple quoted nicknames', () => {
    expect(normalizeSubjectDescription('John "Big" Smith "JR"')).toBe('John Smith "JR"');
  });

  it('leaves text with no quotes unchanged', () => {
    expect(normalizeSubjectDescription('Elon Musk, CEO of Tesla')).toBe('Elon Musk, CEO of Tesla');
  });

  it('handles empty string', () => {
    expect(normalizeSubjectDescription('')).toBe('');
  });

  it('identify() sends normalised text to the API', async () => {
    let capturedBody: unknown;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string, init?: { body?: string }) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        if (url.includes('/v1/entities/identify')) {
          capturedBody = JSON.parse(init?.body ?? '{}');
          return Promise.resolve(ok({ entities: [], meta: {} }));
        }
        return Promise.resolve(ok({}));
      }),
    );
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    await gw.subjects.identify('Carlton "Bubba" Fox, property owner');
    expect((capturedBody as { text: string }).text).toBe('Carlton Fox, property owner');
  });
});
