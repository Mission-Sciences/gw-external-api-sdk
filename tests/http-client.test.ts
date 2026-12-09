/**
 * Tests for the HttpClient: token caching, rate-limit retry, credential redaction,
 * request timeouts, Retry-After HTTP-date parsing, 401 token refresh, and
 * NetworkError wrapping.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { HttpClient } from '../src/http/client.js';
import { AuthError, NetworkError, ThrottledError } from '../src/errors/index.js';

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

  it('handles Retry-After HTTP-date format without immediate retry', async () => {
    let calls = 0;
    // A date in the near past means 0ms delay (Math.max with 0), not NaN.
    const httpDate = new Date(Date.now() - 100).toUTCString();

    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
      calls++;
      if (calls === 1) {
        return Promise.resolve({
          ok: false,
          status: 429,
          json: () => Promise.resolve({ code: 'rate_limit_exceeded', detail: 'Too many requests' }),
          headers: { get: (h: string) => (h === 'Retry-After' ? httpDate : null) },
        } as unknown as Response);
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 1, 30_000, mockFetch);
    const result = await client.request<{ ok: boolean }>('GET', '/v1/health');
    expect(result.ok).toBe(true);
    expect(calls).toBe(2);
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

describe('HttpClient NetworkError wrapping', () => {
  it('wraps TimeoutError as NetworkError with REQUEST_TIMEOUT code', async () => {
    const timeoutErr = Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' });
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
      return Promise.reject(timeoutErr);
    });

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 0, 30_000, mockFetch);
    const err = await client.request('GET', '/v1/health').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect((err as NetworkError).code).toBe('REQUEST_TIMEOUT');
  });

  it('wraps AbortError as NetworkError with REQUEST_TIMEOUT code', async () => {
    const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
      return Promise.reject(abortErr);
    });

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 0, 30_000, mockFetch);
    const err = await client.request('GET', '/v1/health').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect((err as NetworkError).code).toBe('REQUEST_TIMEOUT');
  });

  it('wraps TypeError as NetworkError with NETWORK_ERROR code', async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
      return Promise.reject(new TypeError('Failed to fetch'));
    });

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 0, 30_000, mockFetch);
    const err = await client.request('GET', '/v1/health').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect((err as NetworkError).code).toBe('NETWORK_ERROR');
  });
});

describe('HttpClient 401 token refresh', () => {
  it('clears token cache and retries once on 401, then succeeds', async () => {
    let apiCalls = 0;
    let tokenCalls = 0;

    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) {
        tokenCalls++;
        return Promise.resolve(tokenResponse(`tok-${tokenCalls}`));
      }
      apiCalls++;
      // First API call returns 401; second (after token refresh) returns 200.
      if (apiCalls === 1) {
        return Promise.resolve(jsonResponse({ code: 'unauthorized', detail: 'Unauthorized' }, 401));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 1, 30_000, mockFetch);
    const result = await client.request<{ ok: boolean }>('GET', '/v1/health');
    expect(result.ok).toBe(true);
    expect(apiCalls).toBe(2);
    expect(tokenCalls).toBe(2); // second token fetch triggered after clearing cache
  });

  it('throws AuthError when 401 persists after token refresh', async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) return Promise.resolve(tokenResponse('tok'));
      return Promise.resolve(jsonResponse({ code: 'unauthorized', detail: 'Unauthorized' }, 401));
    });

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 1, 30_000, mockFetch);
    await expect(client.request('GET', '/v1/health')).rejects.toBeInstanceOf(AuthError);
  });
});

describe('HttpClient auth error environment hint', () => {
  it('includes the env label in the AuthError message on token exchange failure', async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) {
        return Promise.resolve({
          ok: false,
          status: 400,
          text: () => Promise.resolve('invalid_client'),
          headers: { get: () => null },
        } as unknown as Response);
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });

    const client = new HttpClient(BASE_URL, 'cid', 'csecret', 0, 30_000, mockFetch, 'dev');
    const err = await client.request('GET', '/v1/health').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthError);
    const msg = (err as AuthError).message;
    expect(msg).toContain('[env: dev]');
    expect(msg).toContain("'prod'");
    expect(msg).toContain("environment-scoped");
  });

  it('includes the custom address label when address: is used instead of environment:', async () => {
    const customAddress = 'https://my-local-proxy.example.com';
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('.well-known')) return Promise.resolve(oidcResponse(TOKEN_ENDPOINT));
      if (url.includes('/oauth2/token')) {
        return Promise.resolve({
          ok: false,
          status: 400,
          text: () => Promise.resolve('invalid_client'),
          headers: { get: () => null },
        } as unknown as Response);
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });

    const client = new HttpClient(
      customAddress,
      'cid',
      'csecret',
      0,
      30_000,
      mockFetch,
      customAddress,
    );
    const err = await client.request('GET', '/v1/health').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthError);
    const msg = (err as AuthError).message;
    expect(msg).toContain(`[env: ${customAddress}]`);
  });
});

beforeEach(() => {
  vi.unstubAllGlobals();
});
