# Data Model: TypeScript SDK — Wave 1

**Branch**: `063-external-api-sdk` | **Spec**: `.specify/specs/063-external-api-sdk/spec.md`

---

## Core Entities

### GeneralWisdom (SDK client)

```typescript
interface GeneralWisdomOptions {
  clientId: string;         // Service-account credential ID
  clientSecret: string;     // Service-account credential secret — NEVER logged
  environment?: 'dev' | 'prod';  // default: 'prod'
  address?: string;         // Override base URL for testing
  retries?: number;         // Rate-limit retries; default: 3
  budget?: { perQuery?: number };  // Spending limit in tokens
}
```

Namespace accessors: `.taxonomy`, `.subjects`, `.directions`, `.queries`, `.sources`

Methods: `.balance()`, `.usage(period)`, `.price(request, params?)`

Static: `GeneralWisdom.contractVersion()`

---

### Subject

```typescript
interface Subject {
  entityType: string;                    // 'person' | 'organization' | 'vessel' | ...
  attributes: Record<string, unknown>;   // Typed values from taxonomy + identify response
  related: RelatedEntity[];
}

interface RelatedEntity {
  relationship: string;
  entity: Subject;
  qualifiers?: Record<string, unknown>;
}
```

**Key attributes** populated by `subjects.identify()`:
- `gwId`: `gw:{entityType}:{uuid}` — canonical GW entity identifier
- `canonicalId`: same as gwId — required by `directions.forSubject()`
- `name` / `mentionText`: human-readable name
- `confidence`: float 0–1 from NER
- `resolved`: boolean — whether this mention resolved to a known entity

---

### DirectionStep / DirectionOption

```typescript
interface DirectionStep {
  attribute: string;         // Predicate identifier, e.g. 'HAS_EMAIL'
  options: DirectionOption[];
}

interface DirectionOption {
  ready: boolean;            // false when missingInputs is non-empty
  missingInputs: string[];   // fields needed before this option can be submitted
  inputs: Record<string, unknown>;  // resolved param template values
  estimate(): Promise<{ estimatedTokens: number; reservedTokens: number }>;
  submit(params?: { budget?: { perQuery?: number } }): Promise<Query>;
}
```

**State transitions**:
1. `forSubject(subject)` → `DirectionStep[]` (each step has ≥1 option)
2. `option.estimate()` → cost preview (no reservation)
3. `option.submit()` → `Query` (reserves tokens)

---

### Query / QueryResult

```typescript
interface Query {
  id: string;
  wait(options?: { timeout?: number }): Promise<QueryResult>;  // throws TimeoutError
}

type QueryStatus = 'pending' | 'running' | 'completed' | 'partial' | 'failed' | 'expired';

interface QueryResult {
  status: QueryStatus;
  errors: QueryError[];
  cost: { estimated: number; reserved: number; final: number | null };
  recordCount: number;
  hasMore: boolean;
  expiresAt: Date | null;
  contextApplication?: string;    // Set by gw.price() (T-08 FR-024)
  rawRecords(): AsyncIterable<unknown>;
  profiles(): AsyncIterable<NormalizedProfile>;
  files(): AsyncIterable<StoredFile>;
}
```

**Pagination**: `rawRecords()`, `profiles()`, and `files()` are lazy async generators. Each page is fetched on demand via cursor (`nextCursor` from API response). Never buffer the full result set.

**TimeoutError**: `query.wait()` throws `TimeoutError` (not returns `{ timedOut: true }`) when the deadline passes before terminal status. The existing tests use `timedOut` check; those tests will be updated.

---

### NormalizedProfile

```typescript
interface AttributeValue {
  value: unknown;
  sourceDataset: string;
  sourceQuery: string;
}

interface NormalizedProfile {
  gwId?: string;
  entityType: string;
  attributes: Record<string, AttributeValue[]>;
  valuesOf(attribute: string): AttributeValue[];
  plain(): Record<string, unknown>;
}
```

---

### StoredFile

```typescript
interface StoredFile {
  fileId: string;
  mimeType: string;
  url: string;
  expiresAt: Date;    // throws ExpiredResultError if past when iterated
  sizeBytes?: number;
}
```

---

### Error Hierarchy

```
GwError (base)
├── AuthError              → replaces / aliases as AuthenticationError (FR-039)
│     401, 403 credential/scope failures
├── RateLimitError         → new alias for ThrottledError (FR-039)
│     429 after retries exhausted; .retryAfter field
├── ValidationError        → unchanged (FR-039)
│     400 with .fields[]
├── AccessError            → unchanged
│     403 with .requirement
├── InsufficientBalanceError → unchanged
│     402
├── SpendingLimitError     → unchanged (client-side, status: 0)
├── TimeoutError           → new (FR-039)
│     Thrown by query.wait() when deadline passes; .queryId field
├── ExpiredResultError     → new (FR-039)
│     Thrown by files() iterator when expiresAt is in the past; .fileId field
├── NotFoundError          → unchanged
└── ApiError               → unchanged (5xx fallback)
```

**Naming note**: The spec uses `AuthenticationError` and `RateLimitError`. The scaffold uses `AuthError` and `ThrottledError`. The plan is to **add named exports** for the spec names as type aliases (`export { AuthError as AuthenticationError, ThrottledError as RateLimitError }`), keeping the original class names to avoid breaking the existing test suite.

---

### HttpClient token cache

```typescript
interface TokenCacheEntry {
  token: string;
  expiresAt: number;   // epoch ms
}
```

**Renewal trigger**: `expiresAt - Date.now() < 60_000` (60 s proactive buffer)

**Concurrent serialisation**: `tokenRenewalPromise: Promise<string> | null` — all concurrent callers await the same promise

**Test injection**: `_injectToken(token: string, expiresIn = 3600): void` — sets `tokenCache` without network; used by Pact tests to bypass OIDC

---

## Validation Rules

| Rule | Location | Behaviour |
|------|----------|-----------|
| `clientId` / `clientSecret` required | `HttpClient` constructor | Throws `AuthenticationError` with message that does not contain the secret |
| Browser environment | `GeneralWisdom` constructor | Throws `Error` with "server-side use only" message |
| `option.submit()` on not-ready option | `DirectionOption.submit` | Throws `Error` listing missing inputs |
| Budget exceeded on submit | `DirectionOption.submit` / `QueriesModule.submit` | Throws `SpendingLimitError` before POST |
| `query.wait()` timeout | `QueriesModuleImpl.wait` | Throws `TimeoutError` with `queryId` |
| `files()` iterator on expired file | `filesGenerator` | Throws `ExpiredResultError` with `fileId` |
| Unknown attribute name in profile | `recordToProfile` | Passes through as plain string — does not throw |
| `subjects.build()` with unknown entity type | `SubjectsModuleImpl.build` | No validation at build time (no network) — validation occurs server-side on submit |
