/**
 * Tests for the HttpClient: token caching, rate-limit retry, credential redaction.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { HttpClient } from '../src/http/client.js';
import { AuthError, ThrottledError } from '../src/errors/index.js';

// --- fetch mock helpers ---

function oidcResponse(tokenEndpoint: string) {
  return {
    ok: true,
    json: () => Promise.resolve({ token_endpoint: tokenEndpoint }),
    status: 200,
    headers: { get: () => null },
  } as unknown as Response;
}

function tokenResponse(token: string, expiresIn = 3600) {
  return {
    ok: true,
    json: () => Promise.resolve({ access_token: token, expires_in: expiresIn }),
    status: 200,
    headers: { get: () => null },
  } as unknown as Response;
}

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    headers: { get: (h: string) => (h === 'x-request-id' ? 'req-123' : null) },
  } as unknown as Response;
}

function rateLimitResponse(retryAfter?: string) {
  return {
    ok: false,
    status: 429,
    json: () => Promise.resolve({ code: 'rate_limit_exceeded', detail: 'Too many requests' }),
    headers: { get: (h: string) => (h === 'Retry-After' ? (retryAfter ?? null) : null) },
  } as unknown as Response;
}

const BASE_URL = 'https://external.dev.example.com';
const TOKEN_ENDPOINT = 'https://auth.example.com/oauth2/token';

describe('HttpClient token caching', () => {
  it('fetches token only once for concurrent requests', async () => {
    let oidcCalls = 0;
    let tokenCalls = 0;
    let apiCalls = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('.well-known/openid-configuration')) {
          oidcCalls++;
          return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
        }
        if (url.includes('/oauth2/token')) {
          tokenCalls++;
          return Promise.resolve(tokenResponse('tok-abc'));
        }
        apiCalls++;
        return Promise.resolve(jsonResponse({ ok: true }));
      }),
    );

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 3);

    // Fire 3 concurrent requests.
    await Promise.all([
      client.request('GET', '/v1/health'),
      client.request('GET', '/v1/health'),
      client.request('GET', '/v1/health'),
    ]);

    // OIDC and token exchange should happen exactly once.
    expect(oidcCalls).toBe(1);
    expect(tokenCalls).toBe(1);
    expect(apiCalls).toBe(3);

    vi.unstubAllGlobals();
  });

  it('renews token proactively when less than 60 s remains', async () => {
    let tokenCalls = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('.well-known')) {
          return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
        }
        if (url.includes('/oauth2/token')) {
          tokenCalls++;
          // Return a token that expires in 30 s — below the 60 s renewal threshold.
          return Promise.resolve(tokenResponse(`tok-${tokenCalls}`, 30));
        }
        return Promise.resolve(jsonResponse({ ok: true }));
      }),
    );

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 3);
    await client.request('GET', '/v1/health');
    await client.request('GET', '/v1/health');

    // Token expires in 30 s < 60 s threshold, so a second request triggers renewal.
    expect(tokenCalls).toBe(2);

    vi.unstubAllGlobals();
  });
});

describe('HttpClient rate-limit retry', () => {
  it('retries on 429 and succeeds', async () => {
    let calls = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
        if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
        calls++;
        if (calls <= 2) return Promise.resolve(rateLimitResponse('0'));
        return Promise.resolve(jsonResponse({ ok: true }));
      }),
    );

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 3);
    const result = await client.request<{ ok: boolean }>('GET', '/v1/health');
    expect(result.ok).toBe(true);
    expect(calls).toBe(3);

    vi.unstubAllGlobals();
  });

  it('throws ThrottledError when retries are exhausted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
        if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
        return Promise.resolve(rateLimitResponse('0'));
      }),
    );

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 2);
    await expect(client.request('GET', '/v1/health')).rejects.toBeInstanceOf(ThrottledError);

    vi.unstubAllGlobals();
  });
});

describe('HttpClient credential redaction', () => {
  it('redacts the client secret from token exchange errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
        if (url.includes('/oauth2/token')) {
          return Promise.resolve({
            ok: false,
            status: 401,
            text: () => Promise.resolve('Invalid client_secret=super-secret value'),
            headers: { get: () => null },
          } as unknown as Response);
        }
        return Promise.resolve(jsonResponse({ ok: true }));
      }),
    );

    const client = new HttpClient(BASE_URL, 'cid', 'super-secret', 0);
    let caughtMessage = '';
    try {
      await client.request('GET', '/v1/health');
    } catch (err) {
      caughtMessage = err instanceof AuthError ? err.message : String(err);
    }

    expect(caughtMessage).not.toContain('super-secret');
    expect(caughtMessage).toContain('[CLIENT_SECRET]');

    vi.unstubAllGlobals();
  });
});

describe('HttpClient idempotency key', () => {
  it('passes Idempotency-Key header when provided', async () => {
    let capturedHeaders: Record<string, string> | undefined;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string, init?: { headers?: Record<string, string> }) => {
        if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
        if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
        capturedHeaders = init?.headers;
        return Promise.resolve(jsonResponse({ ok: true }));
      }),
    );

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 3);
    await client.request('POST', '/v1/queries', { body: {}, idempotencyKey: 'my-key' });

    expect(capturedHeaders).toBeDefined();
    expect(capturedHeaders!['Idempotency-Key']).toBe('my-key');

    vi.unstubAllGlobals();
  });
});

beforeEach(() => {
  vi.unstubAllGlobals();
});
