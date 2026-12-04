# Research: TypeScript SDK — Wave 1 implementation

**Branch**: `063-external-api-sdk` | **Date**: 2026-12-04

---

## 1. Pact JS consumer testing (TypeScript + Vitest)

**Decision**: Use `@pact-foundation/pact` v12 PactV3 API with `.executeTest()`.

**Rationale**: PactV3 manages the mock server lifecycle per test via `executeTest(async (mockServer) => {...})`, which is compatible with Vitest's async test runner. The existing pact file in `pact/pacts/` uses Pact spec 2.0 JSON format, which PactV3 continues to produce by default.

**Key patterns**:

```typescript
import { PactV3, MatchersV3 } from '@pact-foundation/pact';
const { like, string } = MatchersV3;

const provider = new PactV3({
  consumer: 'gw-external-api-sdk',
  provider: 'gw-external-api',
  dir: 'pact/pacts',
  logLevel: 'warn',
});

await provider
  .given('state description')
  .uponReceiving('interaction description')
  .withRequest({ method: 'POST', path: '/v1/queries', ... })
  .willRespondWith({ status: 202, body: { queryId: string('qry_01') } })
  .executeTest(async (mockServer) => {
    // call SDK against mockServer.url
  });
```

**Token bypass for Pact tests**: `HttpClient` manages its own token exchange. Pact tests will add a package-internal `_injectToken(token: string)` method on `HttpClient` (behind a `@internal` JSDoc tag) so test files can inject a pre-cached token without triggering OIDC discovery. This is the cleanest approach; it avoids `fetch` mocks inside Pact tests (which would conflict with the PactV3 mock server).

**vitest.pact.config.ts**: Pact tests must run sequentially (`singleFork: true`) because the PactV3 mock server binds a port.

**Pact broker publish** (Concourse):
```bash
npx pact-broker publish pact/pacts \
  --consumer-app-version="$(git rev-parse HEAD)" \
  --broker-base-url="${PACT_BROKER_URL}" \
  --broker-token="${PACT_BROKER_TOKEN}"
```

**Alternatives considered**: Using `@pact-foundation/pact-node` directly (rejected — deprecated); using raw PactV2 (rejected — PactV3 matchers are better for future-proofing).

---

## 2. openapi-typescript v7 output

**Decision**: Continue using `components['schemas']['...']` pattern for all generated types. No extra CLI flags required.

**Rationale**: The existing code already uses this pattern correctly. v7's `components['schemas']['SomeName']` is identical to v6's pattern. The `contract:generate` script already works; `contract:check` will regenerate and diff.

**Key patterns**:
```typescript
import type { components } from '../generated/api.js';

type QueryStatus = components['schemas']['QueryStatus'];
type DirectionsResponse = components['schemas']['DirectionsResponse'];
// etc.
```

**Missing schemas**: The current `api.d.ts` stub contains the already-known schemas. When `npm run contract:generate` runs against the live `gw-external-api/openapi.yaml`, additional schemas will be generated for endpoints not yet in the stub (e.g., `GET /v1/queries/{id}/profiles`). The tasks must run `contract:generate` as a first step to populate these types.

**Alternatives considered**: Using `paths[...]` expressions directly (rejected — verbose and fragile against API path changes); generating per-endpoint type files (rejected — unnecessary complexity).

---

## 3. Lazy async iterables for paginated results

**Decision**: Public API surface uses `AsyncIterable<T>`. Generator functions are defined outside the containing object.

**Rationale**: `AsyncIterable<T>` is the most general interface; `for await...of` requires it. `AsyncGenerator<T>` satisfies `AsyncIterable<T>` and is what `async function*` returns. Separating generator functions avoids closure complexity and improves testability.

**Cursor-based pagination pattern**:
```typescript
async function* profilesGenerator(
  http: HttpClient,
  queryId: string,
): AsyncGenerator<NormalizedProfile> {
  let cursor: string | undefined = undefined;
  do {
    const url = cursor
      ? `/v1/queries/${queryId}/profiles?cursor=${encodeURIComponent(cursor)}`
      : `/v1/queries/${queryId}/profiles`;
    const resp = await http.request<{ profiles: RawProfile[]; nextCursor?: string }>('GET', url);
    for (const rec of resp.profiles ?? []) {
      yield toProfile(rec);
    }
    cursor = resp.nextCursor;
  } while (cursor !== undefined);
}
```

**Memory**: `yield` is lazy — constant memory regardless of record set size. Required for the SDK's production use with large datasets.

**Alternatives considered**: Eager `Promise<T[]>` (rejected — buffering entire result sets is incompatible with large queries); `AsyncIterableIterator<T>` (acceptable but `AsyncIterable<T>` is simpler for the public interface).

---

## 4. Gap analysis: existing scaffold vs spec requirements

The Wave 0 scaffold is more complete than the spec implies. Here is the accurate state:

| Task | Status | Notes |
|------|--------|-------|
| T-04: Connection class | ✅ Implemented | `GeneralWisdom`, `HttpClient`, token cache, browser detection, rate-limit retry, idempotency |
| T-04: Unit tests | ⚠️ Partially done | Token renewal, concurrent requests, browser detection, rate-limit wait, idempotency key covered; **secret absent from error output** in `raiseForStatus` paths not tested |
| T-05: Taxonomy | ⚠️ Stub | `listEntityTypes` works; `listAttributes` returns `[]`; `listRelationships` returns `[]`; no Pact contract |
| T-06: Subject builder | ✅ Implemented | `build()` and `identify()` done; Pact contract exists |
| T-07: Directions | ⚠️ Partially done | `forSubject()` done; `forEntityType()` returns `[]`; Pact for `POST /v1/directions` exists; no contract for `GET /v1/directions` |
| T-08: Pricing | ⚠️ Partially done | `gw.price()` done; `ValidationError` and `SpendingLimitError` thrown; `contextApplication` missing; Pact contract exists |
| T-09: Query submit + wait | ✅ Implemented | submit, wait, lookup done; Pact contracts exist |
| T-10: Results | ⚠️ Partially done | rawRecords, profiles implemented; files() is no-op; no pagination; no Pact for profiles/files endpoints |
| T-11: Error types | ✅ Implemented | Full hierarchy; unit tests exist — but `RateLimitError`, `TimeoutError`, `ExpiredResultError` are missing from errors/index.ts (spec names differ from impl names) |
| T-12: Contract gen + check | ✅ Scaffolded | `contract:generate`, `contract:check`, `CONTRACT_VERSION` done |
| T-13: Integration test | ⚠️ Partial | Covers person + organization + taxonomy; vessel missing; `createEntities` param not wired |

**Key gaps to close in Wave 1**:
1. **Error name alignment**: Spec says `AuthenticationError`, `RateLimitError`, `TimeoutError`, `ExpiredResultError` — impl has `AuthError`, `ThrottledError`, and is missing `TimeoutError`/`ExpiredResultError` entirely
2. **Missing unit tests**: Secret redaction from API error paths; `TimeoutError` thrown from `query.wait()` timeout; `ExpiredResultError` from files iterator
3. **Taxonomy `listAttributes`**: needs real implementation against the taxonomy endpoint or gw.attributes map
4. **Pact contracts**: `GET /v1/queries/{id}/profiles`, `GET /v1/queries/{id}/files`, `GET /v1/directions`, `GET /v1/taxonomy/entity-types`, account usage (`GET /v1/account/usage`) — all missing
5. **`query.wait()` timeout**: currently returns `{ timedOut: true }` — spec says it should throw `TimeoutError`; existing test checks for the timedOut flag
6. **`result.contextApplication`** from `gw.price()`: missing in current implementation
7. **vitest.pact.config.ts** and `tests/pact/` directory: does not exist yet
8. **Pact devDependency** `@pact-foundation/pact`: not in package.json
9. **Integration test**: vessel entity type missing; `createEntities: false` wiring
