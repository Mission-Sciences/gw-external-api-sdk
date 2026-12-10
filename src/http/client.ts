/**
 * HttpClient — fetch-based HTTP client for the General Wisdom External API.
 *
 * Handles:
 * - OIDC discovery and token exchange (client credentials grant)
 * - Token cache with proactive renewal 60 s before expiry
 * - Shared renewal promise to serialise concurrent first-call token fetches
 * - Retry on 429 with Retry-After header, up to `retries` attempts
 * - Idempotency-Key header injection
 * - Credential redaction from all error messages
 * - Typed error mapping from HTTP status codes
 * - Per-request AbortSignal timeout (default 30 s)
 * - Automatic token refresh on 401 (once per request)
 * - NetworkError wrapping for AbortError/TimeoutError and TypeError
 */

import {
  AccessError,
  ApiError,
  AuthError,
  InsufficientBalanceError,
  NetworkError,
  NotFoundError,
  ResultsTooLargeError,
  ThrottledError,
  ValidationError,
} from '../errors/index.js';

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
}

const MAX_RETRY_DELAY_MS = 60_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

function parseRetryAfter(header: string): number {
  const seconds = parseInt(header, 10);
  if (!isNaN(seconds)) return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
  const date = Date.parse(header);
  if (!isNaN(date)) return Math.min(Math.max(date - Date.now(), 0), MAX_RETRY_DELAY_MS);
  return 1_000; // fallback
}

export class HttpClient {
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly retries: number;
  private readonly requestTimeout: number;
  private readonly fetchFn: typeof globalThis.fetch;
  private readonly envLabel: string;

  private tokenCache: TokenCacheEntry | null = null;
  private tokenRenewalPromise: Promise<string> | null = null;
  private tokenEndpoint: string | null = null;

  constructor(
    baseUrl: string,
    clientId: string,
    clientSecret: string,
    retries = 3,
    requestTimeout?: number,
    fetchImpl?: typeof globalThis.fetch,
    envLabel?: string,
  ) {
    this.baseUrl = baseUrl;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.retries = retries;
    this.requestTimeout = requestTimeout ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.fetchFn = fetchImpl ?? globalThis.fetch;
    this.envLabel = envLabel ?? baseUrl;
  }

  private async resolveTokenEndpoint(): Promise<string> {
    if (this.tokenEndpoint) return this.tokenEndpoint;
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}/.well-known/openid-configuration`, {
        signal: AbortSignal.timeout(this.requestTimeout),
      });
    } catch (err) {
      throw this.wrapFetchError(err);
    }
    if (!res.ok) {
      throw new ApiError(
        `OIDC discovery failed: ${res.status}`,
        'OIDC_DISCOVERY_FAILED',
        res.status,
      );
    }
    const cfg = (await res.json()) as { token_endpoint: string };
    this.tokenEndpoint = cfg.token_endpoint;
    return this.tokenEndpoint;
  }

  private async acquireToken(): Promise<string> {
    const now = Date.now();
    // Serve from cache if more than 60 s remains.
    if (this.tokenCache && this.tokenCache.expiresAt - now > 60_000) {
      return this.tokenCache.token;
    }
    // Serialise concurrent renewal requests.
    if (this.tokenRenewalPromise) return this.tokenRenewalPromise;

    this.tokenRenewalPromise = this.exchangeToken().finally(() => {
      this.tokenRenewalPromise = null;
    });
    return this.tokenRenewalPromise;
  }

  private async exchangeToken(): Promise<string> {
    const endpoint = await this.resolveTokenEndpoint();
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });

    let res: Response;
    try {
      res = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(this.requestTimeout),
      });
    } catch (err) {
      throw this.wrapFetchError(err);
    }

    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      const safeBody = this.scrubCredentials(raw);
      const envName = this.envLabel;
      const otherEnv = envName === 'prod' ? 'dev' : envName === 'dev' ? 'prod' : null;
      const suggestion = otherEnv
        ? `If these credentials were issued for '${otherEnv}', set environment: '${otherEnv}'.`
        : `Check that your credentials match the target environment.`;
      throw new AuthError(
        `Token exchange failed (${res.status}) [env: ${envName}]${safeBody ? ': ' + safeBody : ''}. ` +
          `Credentials are environment-scoped. ${suggestion}`,
        'TOKEN_EXCHANGE_FAILED',
        res.status,
      );
    }

    const data = (await res.json()) as { access_token: string; expires_in?: number };
    const expiresIn = (data.expires_in ?? 3600) * 1000;
    this.tokenCache = { token: data.access_token, expiresAt: Date.now() + expiresIn };
    return data.access_token;
  }

  /** Remove the client secret (and ID) from any string before it surfaces in errors. */
  private scrubCredentials(text: string): string {
    return text
      .replace(new RegExp(escapeRegex(this.clientSecret), 'g'), '[CLIENT_SECRET]')
      .replace(new RegExp(escapeRegex(this.clientId), 'g'), '[CLIENT_ID]');
  }

  /** Wrap a raw fetch throw (AbortError/TimeoutError/TypeError) into a typed SDK error. */
  private wrapFetchError(err: unknown): NetworkError | unknown {
    if (err instanceof Error) {
      if (err.name === 'AbortError' || err.name === 'TimeoutError') {
        return new NetworkError(
          `Request timed out after ${this.requestTimeout}ms`,
          'REQUEST_TIMEOUT',
        );
      }
      if (err instanceof TypeError) {
        return new NetworkError(`Network error: ${err.message}`, 'NETWORK_ERROR');
      }
    }
    return err;
  }

  async request<T>(
    method: string,
    path: string,
    options: {
      body?: unknown;
      idempotencyKey?: string;
      headers?: Record<string, string>;
    } = {},
  ): Promise<T> {
    const { body, idempotencyKey, headers: extraHeaders = {} } = options;
    let tokenRefreshed = false;

    for (let attempt = 0; attempt <= this.retries; attempt++) {
      const token = await this.acquireToken();

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        ...extraHeaders,
      };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

      let res: Response;
      try {
        res = await this.fetchFn(`${this.baseUrl}${path}`, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(this.requestTimeout),
        });
      } catch (err) {
        const wrapped = this.wrapFetchError(err);
        throw wrapped;
      }

      // 401: clear token cache and retry once with a fresh token.
      if (res.status === 401 && !tokenRefreshed) {
        this.tokenCache = null;
        tokenRefreshed = true;
        attempt--;  // compensate for the for-loop's upcoming attempt++
        continue;
      }

      if (res.status === 429) {
        if (attempt === this.retries) {
          const requestId = res.headers.get('x-request-id') ?? undefined;
          throw new ThrottledError(
            'Rate limit exceeded after retries',
            'rate_limit_exceeded',
            429,
            requestId,
          );
        }
        const retryAfterHeader = res.headers.get('Retry-After');
        const delayMs = retryAfterHeader
          ? parseRetryAfter(retryAfterHeader)
          : 1_000 * 2 ** attempt;
        await sleep(delayMs);
        continue;
      }

      if (!res.ok) {
        await this.raiseForStatus(res);
      }

      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    }

    // Unreachable — loop always exits via return or throw above.
    throw new ApiError('Unexpected retry loop exit', 'INTERNAL', 500);
  }

  private async raiseForStatus(res: Response): Promise<never> {
    let body: Record<string, unknown> = {};
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {
      // Ignore parse failure — treat as empty body.
    }

    const code = typeof body['code'] === 'string' ? body['code'] : 'api_error';
    const detail = typeof body['detail'] === 'string' ? body['detail'] : res.statusText;
    const safeMessage = this.scrubCredentials(detail);
    const requestId =
      res.headers.get('x-request-id') ??
      (typeof body['requestId'] === 'string' ? body['requestId'] : undefined);

    switch (res.status) {
      case 400: {
        const fields = Array.isArray(body['errors'])
          ? (body['errors'] as Array<{ field: string; code: string; message: string }>)
          : [];
        throw new ValidationError(safeMessage, code, 400, fields, requestId ?? undefined);
      }
      case 422: {
        // Input validation failed — forwarded from gw-datasets-api as 422 validation_failed.
        const fields = Array.isArray(body['errors'])
          ? (body['errors'] as Array<{ field: string; code: string; message: string }>)
          : [];
        throw new ValidationError(safeMessage, code, 422, fields, requestId ?? undefined);
      }
      case 401:
        throw new AuthError(safeMessage, code, 401, requestId ?? undefined);
      case 402:
        throw new InsufficientBalanceError(safeMessage, code, 402, requestId ?? undefined);
      case 403:
        if (code === 'insufficient_scope') {
          const requirement =
            typeof body['requirement'] === 'string' ? body['requirement'] : code;
          throw new AccessError(safeMessage, code, 403, requirement, requestId ?? undefined);
        }
        throw new AuthError(safeMessage, code, 403, requestId ?? undefined);
      case 404:
        if (code === 'dataset_not_found') {
          throw new NotFoundError(
            'This dataset is not externally queryable in this environment. ' +
              'Advance to the next ready direction binding.',
            code,
            404,
            requestId ?? undefined,
          );
        }
        throw new NotFoundError(safeMessage, code, 404, requestId ?? undefined);
      case 409:
        if (code === 'results_too_large') {
          throw new ResultsTooLargeError(safeMessage, requestId ?? undefined);
        }
        throw new ApiError(safeMessage, code, 409, requestId ?? undefined);
      default:
        // A 502 that carries an upstream 422 indicator should surface as a
        // ValidationError so callers can distinguish invalid-input failures from
        // infrastructure outages. The platform forwards the upstream status in
        // the error body when it proxies an Apify actor rejection.
        if (res.status === 502) {
          const upstreamDetail = typeof body['detail'] === 'string' ? body['detail'] : '';
          const isUpstream422 =
            upstreamDetail.includes('upstream returned HTTP 422') ||
            upstreamDetail.includes('422') ||
            code === 'upstream_error';
          if (isUpstream422) {
            throw new ValidationError(
              `Actor rejected the request (upstream 422): ${safeMessage}`,
              code || 'upstream_validation_error',
              422,
              [],
              requestId ?? undefined,
            );
          }
        }
        throw new ApiError(safeMessage, code, res.status, requestId ?? undefined);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
