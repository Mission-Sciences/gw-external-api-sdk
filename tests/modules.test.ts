/**
 * Tests for SubjectsModule, DirectionsModule, and QueriesModule with fetch mocking.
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

  it('returns timedOut when timeout expires before terminal status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        // Always return 'executing' — never completes.
        return Promise.resolve(ok({
          queryId: 'qry_slow',
          status: 'executing',
          tokensReserved: 10,
          submittedAt: new Date().toISOString(),
          pollAfterSeconds: 0,
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_slow');
    const result = await query.wait({ timeout: 50 }); // 50 ms timeout

    expect('timedOut' in result && (result as { timedOut: true }).timedOut).toBe(true);
  });
});

describe('QueryResult.profiles', () => {
  it('converts raw records to NormalizedProfile objects', async () => {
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
        // GET /v1/queries/qry_p
        return Promise.resolve(ok({
          queryId: 'qry_p',
          status: 'completed',
          tokensReserved: 5,
          recordCount: 1,
          submittedAt: new Date().toISOString(),
        }));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const query = await gw.queries.lookup('qry_p');
    const result = await query.wait();

    if ('timedOut' in result) throw new Error('Unexpected timeout');

    const profiles: unknown[] = [];
    for await (const profile of result.profiles()) {
      profiles.push(profile);
    }

    expect(profiles).toHaveLength(1);
    const p = profiles[0] as { entityType: string; valuesOf: (k: string) => unknown[] };
    expect(p.entityType).toBe('person');
    expect(p.valuesOf('email')).toHaveLength(1);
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
  it('calls GET /v1/account/usage with date range', async () => {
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

describe('SpendingLimitError from queries.submit', () => {
  it('throws SpendingLimitError when reserved tokens exceed budget', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('openid-configuration')) return Promise.resolve(ok({ token_endpoint: OIDC_URL }));
        if (url.includes('/oauth2/token')) return Promise.resolve(ok({ access_token: 'tok', expires_in: 3600 }));
        // Returns 100 reserved tokens.
        return Promise.resolve(ok({
          queryId: 'qry_budget',
          status: 'pending',
          tokensReserved: 100,
          submittedAt: new Date().toISOString(),
        }, 202));
      }),
    );

    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const { SpendingLimitError } = await import('../src/errors/index.js');

    await expect(
      gw.queries.submit(
        { datasetId: 'ds-1', operationId: 'op-1' },
        { budget: { perQuery: 50 } },
      ),
    ).rejects.toBeInstanceOf(SpendingLimitError);
  });
});

describe('directions.forEntityType', () => {
  it('returns skeleton steps for a known entity type without a network call', async () => {
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });

    const steps = await gw.directions.forEntityType('person');

    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((s) => typeof s.attribute === 'string')).toBe(true);
    expect(steps.every((s) => Array.isArray(s.options))).toBe(true);
    // No network call needed, so options are empty.
    expect(steps.every((s) => s.options.length === 0)).toBe(true);
  });

  it('returns vessel predicates for vessel entity type', async () => {
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const steps = await gw.directions.forEntityType('vessel');
    const attributes = steps.map((s) => s.attribute);
    expect(attributes).toContain('HAS_FLAG');
  });

  it('returns empty array for unknown entity type', async () => {
    const gw = new GeneralWisdom({ clientId: 'cid', clientSecret: 'csec', address: BASE_URL });
    const steps = await gw.directions.forEntityType('unknown_type');
    expect(steps).toEqual([]);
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
