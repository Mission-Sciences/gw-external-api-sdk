# SDK Public Interface Contract

**Package**: `@general-wisdom/external-api-sdk`
**Branch**: `063-external-api-sdk`

This document describes the public TypeScript interface that the SDK exports. It is the contract between the SDK and its consumers (integrators). It does **not** describe internal implementation details.

---

## Exported symbols

```typescript
// Main client
export { GeneralWisdom } from './client/general-wisdom.js';
export type { GeneralWisdomOptions } from './client/general-wisdom.js';

// Error classes
export {
  GwError,
  AuthError,
  AuthError as AuthenticationError,  // spec alias
  ValidationError,
  AccessError,
  InsufficientBalanceError,
  SpendingLimitError,
  ThrottledError,
  ThrottledError as RateLimitError,  // spec alias
  TimeoutError,                       // new
  ExpiredResultError,                 // new
  NotFoundError,
  ApiError,
} from './errors/index.js';

// Public types
export type {
  Subject,
  RelatedEntity,
  Direction,
  DirectionOption,
  DirectionStep,
  Query,
  QueryResult,
  QueryStatus,
  QueryError,
  QueryCost,
  NormalizedProfile,
  AttributeValue,
  StoredFile,
  SourceOperation,
  SourceReliability,
} from './types/index.js';

// Module interfaces (for type-only consumers)
export type { TaxonomyModule, EntityTypeSummary, AttributeSummary, RelationshipSummary } from './modules/taxonomy.js';
export type { SubjectsModule } from './modules/subjects.js';
export type { DirectionsModule } from './modules/directions.js';
export type { QueriesModule } from './modules/queries.js';
export type { SourcesModule } from './modules/sources.js';

// Contract version
export { CONTRACT_VERSION } from './generated/contract-version.js';
```

---

## `GeneralWisdom` class interface

```typescript
class GeneralWisdom {
  // Namespace accessors (read-only)
  readonly taxonomy: TaxonomyModule;
  readonly subjects: SubjectsModule;
  readonly directions: DirectionsModule;
  readonly queries: QueriesModule;
  readonly sources: SourcesModule;

  constructor(options: GeneralWisdomOptions);

  // Account
  balance(): Promise<{ available: number; reserved: number; total: number }>;
  usage(period: { from: Date; to: Date }): Promise<{ tokens: number }>;

  // Pricing
  price(
    request: {
      datasetId: string;
      operationId: string;
      parameters?: Record<string, unknown>;
      maxRecords?: number;
    },
    params?: { budget?: { perQuery?: number } },
  ): Promise<{
    estimatedTokens: number;
    reservedTokens: number;
    contextApplication?: string;
  }>;

  // Contract introspection
  static contractVersion(): string;
}
```

---

## `TaxonomyModule` interface

```typescript
interface TaxonomyModule {
  listEntityTypes(options?: { category?: string; identifiable?: boolean }): Promise<EntityTypeSummary[]>;
  readEntityType(type: string): Promise<EntityTypeSummary | null>;
  listAttributes(entityType?: string): Promise<AttributeSummary[]>;
  listRelationships(typeA?: string, typeB?: string): Promise<RelationshipSummary[]>;
  listCapabilities(): Promise<string[]>;
  contractVersion(): Promise<string>;
}
```

---

## `SubjectsModule` interface

```typescript
interface SubjectsModule {
  build(entityType: string, options?: { attributes?: Record<string, unknown>; related?: RelatedEntity[] }): Subject;
  identify(text: string, options?: { createEntities?: boolean }): Promise<{
    entities: Subject[];
    relationships: unknown[];
    subject?: Subject;
  }>;
}
```

---

## `DirectionsModule` interface

```typescript
interface DirectionsModule {
  forSubject(subject: Subject, options?: { attributes?: string[] }): Promise<DirectionStep[]>;
  forEntityType(entityType: string): Promise<DirectionStep[]>;
}
```

---

## `QueriesModule` interface

```typescript
interface QueriesModule {
  submit(
    request: { datasetId: string; operationId: string; parameters?: Record<string, unknown>; maxRecords?: number },
    options?: { idempotencyKey?: string; budget?: { perQuery?: number }; throwOnFailure?: boolean },
  ): Promise<Query>;

  lookup(id: string): Promise<Query>;
}
```

---

## `Query` interface

```typescript
interface Query {
  id: string;
  wait(options?: { timeout?: number }): Promise<QueryResult>;
  // Throws TimeoutError when timeout passes before terminal status
}
```

---

## `QueryResult` interface

```typescript
interface QueryResult {
  status: QueryStatus;         // 'pending' | 'running' | 'completed' | 'partial' | 'failed' | 'expired'
  errors: QueryError[];
  cost: QueryCost;             // { estimated, reserved, final }
  recordCount: number;
  hasMore: boolean;
  expiresAt: Date | null;
  contextApplication?: string; // populated by gw.price()

  rawRecords(): AsyncIterable<unknown>;
  profiles(): AsyncIterable<NormalizedProfile>;
  files(): AsyncIterable<StoredFile>;
  // files() throws ExpiredResultError when a file's expiresAt is in the past
}
```

---

## Error classes

```typescript
class GwError extends Error {
  code: string;
  status: number;
  requestId?: string;
}

class AuthError extends GwError {}            // 401/403
// export alias: AuthenticationError

class RateLimitError extends GwError {        // 429 after retries
  retryAfter?: number;                        // seconds from Retry-After header
}
// export alias for ThrottledError

class ValidationError extends GwError {
  fields: Array<{ field: string; code: string; message: string }>;
}

class AccessError extends GwError {
  requirement: string;
}

class InsufficientBalanceError extends GwError {} // 402

class SpendingLimitError extends GwError {}       // client-side, status: 0

class TimeoutError extends GwError {
  queryId: string;
}

class ExpiredResultError extends GwError {
  fileId: string;
}

class NotFoundError extends GwError {}            // 404

class ApiError extends GwError {}                 // 5xx
```
