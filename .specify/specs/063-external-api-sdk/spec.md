---
title: "TypeScript SDK — gw-external-api-sdk Wave 1 implementation"
status: draft
type: feature
domain: platform
parent: "gw-docs/specs/063-external-api-sdk"
roadmap_entry: "063"
program_epic: ""
---

# TypeScript SDK for the External API — gw-external-api-sdk implementation

**Parent spec**: [gw-docs/specs/063-external-api-sdk/spec.md](../../../gw-docs/specs/063-external-api-sdk/spec.md)

**Branch**: `063-external-api-sdk`

**Repository scope**: This spec covers only the gw-external-api-sdk repository's implementation work. Wave 0 (scaffold, Spec Kit, Concourse pipeline, constitution) is already complete on main.

**Created**: 2026-12-04

**Status**: Draft

## Overview

Implement the full SDK core in gw-external-api-sdk for the General Wisdom External API. The SDK is a thin server-side TypeScript library that lets an integrator go from a name to a confirmed subject in a short script.

**Wave 0 — Already merged to main**:
- TypeScript scaffold (package.json, tsconfig, vitest, src/index.ts, types, errors)
- Spec Kit, constitution, Concourse pipeline, catalog-info.yaml

**This wave (Wave 1 SDK core)**: T-04 through T-13 — connection and credentials, taxonomy, subjects, directions, pricing, queries, results, error types, contract generation, and integration test.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Connect and authenticate (Priority: P1)

An integrator installs the SDK in a Node.js project, constructs a `GeneralWisdom` client with their `clientId` and `clientSecret`, and immediately calls `gw.balance()` to verify the connection. The SDK silently obtains and caches an access token so the integrator never manages tokens directly.

**Why this priority**: Authentication is the prerequisite for every other SDK operation. Without a working client, nothing else is testable.

**Independent Test**: Construct a `GeneralWisdom` instance with valid credentials pointing at the dev environment and call `gw.balance()`. Verify the response contains `available`, `reserved`, and `total` fields.

**Acceptance Scenarios**:

1. **Given** valid `clientId` and `clientSecret`, **When** a `GeneralWisdom` instance is constructed, **Then** no network call is made at construction time and no credentials appear in any log output or error message.
2. **Given** a constructed client, **When** `gw.balance()` is called, **Then** an access token is obtained from the token endpoint, cached, and the balance response is returned without the integrator supplying a token.
3. **Given** an access token that is nearing expiry, **When** any SDK method is called concurrently by multiple coroutines, **Then** exactly one token-renewal request is made and all callers receive a valid response.
4. **Given** `clientId` or `clientSecret` is omitted, **When** the client is constructed, **Then** an `AuthenticationError` is thrown with a message that does not contain the secret value.
5. **Given** the SDK is imported in a browser environment (detected when both `window` and `document` globals are defined), **When** a `GeneralWisdom` instance is constructed, **Then** an explanatory error is thrown immediately.

---

### User Story 2 — Identify a subject and run a query end-to-end (Priority: P1)

An integrator writes a script of ≤ 40 lines that: identifies a named person, selects a direction, prices it, submits a query, waits for completion, and reads back profile records. This is the primary SDK use-case described in the program spec.

**Why this priority**: This end-to-end flow is the core value proposition of the SDK. It is also the integration test (T-13) required by the success criteria.

**Independent Test**: The worked example script compiles, runs against the dev environment with gw-test-data credentials, and exits without error, returning at least one profile record.

**Acceptance Scenarios**:

1. **Given** a text string such as `"Elon Musk"`, **When** `gw.subjects.identify(text)` is called, **Then** a `Subject` object is returned with an `entityType` field and at least one attribute.
2. **Given** a `Subject`, **When** `gw.directions.forSubject(subject)` is called, **Then** a list of `DirectionOption` objects is returned, each with an `estimate()` and `submit()` shorthand.
3. **Given** a `DirectionOption`, **When** `option.submit()` is called, **Then** a `Query` object is returned with an `id` and a `wait()` method.
4. **Given** a submitted `Query`, **When** `query.wait({ timeout: 60_000 })` is called, **Then** polling occurs at the API-suggested interval (or at a 2-second fallback if the API supplies none) and the method resolves when the query reaches a final status.
5. **Given** a completed `Query`, **When** `result.profiles()` is iterated, **Then** profile records are returned as an async iterable with `profile.valuesOf(attribute)` and `profile.plain()` available on each.

---

### User Story 3 — Discover what the API can answer (Priority: P2)

An integrator calls `gw.taxonomy.listEntityTypes()` to discover supported entity types, then `gw.taxonomy.listAttributes(entityType)` to understand available attributes before building a subject or direction request.

**Why this priority**: Taxonomy discovery is needed for integrators building generic or multi-entity-type tools. It unblocks dynamic query construction but is not required for the core worked example.

**Independent Test**: Call `gw.taxonomy.listEntityTypes()` against the dev environment and verify the result contains at least person, company, and vessel entity types.

**Acceptance Scenarios**:

1. **Given** a connected client, **When** `gw.taxonomy.listEntityTypes()` is called, **Then** a typed array of entity-type descriptors is returned.
2. **Given** an entity type, **When** `gw.taxonomy.listAttributes(entityType)` is called, **Then** an attribute map is returned and stored on `gw.attributes` for subsequent use.
3. **Given** an attribute name not present in the current taxonomy response, **When** it is encountered in a profile record, **Then** it passes through as a plain string rather than throwing.
4. **Given** a client, **When** `gw.taxonomy.contractVersion()` is called, **Then** the contract version string is returned and matches `GeneralWisdom.contractVersion()`.

---

### User Story 4 — Understand pricing before submitting (Priority: P2)

An integrator calls `gw.price(request)` to get a cost estimate before committing tokens, and receives a structured `PriceResult` that includes the expected token cost and any validation errors.

**Why this priority**: Pricing is a risk-management feature that integrators will use before large or automated submissions. It is independently useful but not required for the core flow.

**Independent Test**: Build a subject and direction request, then call `gw.price(request)` without submitting; verify a numeric cost estimate is returned.

**Acceptance Scenarios**:

1. **Given** a valid direction request, **When** `gw.price(request)` is called, **Then** a `PriceResult` with an estimated token cost and `contextApplication` is returned.
2. **Given** a direction request that exceeds the account's spending limit, **When** `gw.price(request)` is called, **Then** a `SpendingLimitError` is thrown before any query is submitted.
3. **Given** a direction request with invalid fields, **When** `gw.price(request)` is called, **Then** a `ValidationError` is thrown with a `fields[]` array identifying the invalid fields.

---

### User Story 5 — Handle transient API failures gracefully (Priority: P2)

An integrator's script encounters a `429 Too Many Requests` response. The SDK automatically reads the `Retry-After` header, waits the indicated duration, and retries — transparently to the integrator — up to the configured `retries` limit.

**Why this priority**: Rate-limit handling is a production-readiness requirement. Without it, any burst of SDK calls will surface raw HTTP errors to integrators.

**Independent Test**: Mock a `429` response with a `Retry-After: 1` header; verify the SDK waits approximately 1 second, retries the request, and resolves successfully on the retry.

**Acceptance Scenarios**:

1. **Given** the API returns `429` with a `Retry-After` header, **When** any SDK method encounters this response, **Then** the SDK waits at least the indicated number of seconds before retrying.
2. **Given** a configured `retries` limit is exceeded, **When** every attempt receives `429`, **Then** a `RateLimitError` is thrown after the last retry.
3. **Given** an idempotency key is generated for a `submit()` call, **When** the same submit is retried after a `429`, **Then** the identical idempotency key is used for every retry of that call.

---

### Edge Cases

- What happens when `query.wait()` times out before the query reaches a final status? A `TimeoutError` is thrown with the query id so the integrator can poll independently.
- What happens when `result.rawRecords()` or `result.profiles()` is iterated on a failed query? The iterator yields nothing (empty); `QueryResult.errors` carries the failure details.
- What happens when the API returns a file reference in `result.files()` but the file has expired (`expiresAt` is before the local system clock at the moment of iteration)? An `ExpiredResultError` is thrown on that iteration step.
- What happens when `gw.subjects.build()` is called with an entity type the taxonomy does not recognise? A `ValidationError` is thrown locally without a network call.
- What happens when `contract:check` finds the generated types diverge from the live API spec? The check exits non-zero; the CI `pr-check` job fails and the PR cannot merge.

## Requirements *(mandatory)*

### Functional Requirements

**Connection and credentials (T-04)**

- **FR-001**: The SDK MUST expose a `GeneralWisdom` constructor accepting `clientId`, `clientSecret`, `environment: 'dev' | 'prod'`, and an optional `address` override.
- **FR-002**: The SDK MUST redact credentials and access tokens from all log output and error messages; no secret value may appear in any string the SDK emits.
- **FR-003**: The SDK MUST detect a browser execution environment — defined as a runtime where both the `window` and `document` globals are defined — at construction time and throw an explanatory error rather than initialising.
- **FR-004**: The SDK MUST obtain, cache, and proactively renew access tokens; a token MUST be refreshed when fewer than 60 seconds remain on its lifetime so callers never receive an expired-token error from the API.
- **FR-005**: When the API responds with `429 Too Many Requests`, the SDK MUST read the `Retry-After` header, wait the indicated duration, and retry, up to the configured `retries` limit (default: 3).
- **FR-006**: Each `submit()` call MUST generate an idempotency key as a UUID v4 string (via `crypto.randomUUID()`) that is reused for every retry of that specific call.
- **FR-007**: The SDK MUST expose `gw.balance()` returning `{ available, reserved, total }` and `gw.usage(period)`.

**Taxonomy (T-05)**

- **FR-011**: The SDK MUST expose `gw.taxonomy.listEntityTypes()`, `gw.taxonomy.readEntityType(type)`, `gw.taxonomy.listAttributes(type)`, `gw.taxonomy.listRelationships(type)`, `gw.taxonomy.listCapabilities()`, and `gw.taxonomy.contractVersion()`.
- **FR-012**: The SDK MUST build a `gw.attributes` map at runtime from the External API taxonomy response.
- **FR-013**: Unknown attribute names MUST pass through as plain strings rather than throwing.
- **FR-014**: A Pact consumer contract MUST be published for the `GET /v1/taxonomy/entity-types` endpoint.

**Subject builder (T-06)**

- **FR-008**: The SDK MUST expose `gw.subjects.build(entityType, { attributes?, related? })` as a pure local operation (no network call).
- **FR-009**: The SDK MUST expose `gw.subjects.identify(text, { createEntities?: false })` backed by the `POST /v1/subjects/identify` endpoint.
- **FR-010**: A Pact consumer contract MUST be published for `POST /v1/subjects/identify`.

**Directions (T-07)**

- **FR-016**: The SDK MUST expose `gw.directions.forSubject(subject, { attributes? })` backed by `POST /v1/directions` and `gw.directions.forEntityType(entityType)` backed by `GET /v1/directions?entityType={entityType}`.
- **FR-017**: Each `DirectionOption` MUST expose `option.estimate()` and `option.submit()` shorthand methods.
- **FR-018**: Pact consumer contracts MUST be published for `POST /v1/directions` and `GET /v1/directions`.

**Checking and pricing (T-08)**

- **FR-021**: The SDK MUST expose `gw.price(request, params?)` backed by the `POST /v1/datasets/{id}/queries/estimate` endpoint.
- **FR-022**: A `ValidationError` with a `fields[]` array MUST be thrown when the estimate endpoint returns field-level validation failures.
- **FR-023**: A `SpendingLimitError` MUST be thrown when the request exceeds the account's configured spending limit.
- **FR-024**: Subject context MUST be forwarded in the estimate request; `result.contextApplication` MUST be populated from the response.
- **FR-025**: A Pact consumer contract MUST be published for `POST /v1/datasets/{id}/queries/estimate`.

**Query submission and waiting (T-09)**

- **FR-027**: The SDK MUST expose `gw.queries.submit(request, { idempotencyKey?, budget?, throwOnFailure? })`.
- **FR-028**: The SDK MUST expose `query.wait({ timeout? })` which polls at the API-suggested interval — defaulting to a 2-second poll interval if the API supplies none — and resolves on a final query status. The default timeout is 5 minutes (300 000 ms) unless overridden by the caller.
- **FR-029**: The SDK MUST expose `gw.queries.lookup(id)` to fetch an existing query by id.
- **FR-032**: Pact consumer contracts MUST be published for `POST /v1/queries` and `GET /v1/queries/{id}`.

**Results and profiles (T-10)**

- **FR-030**: `QueryResult` MUST expose `status`, `errors`, `cost`, `recordCount`, `hasMore`, and `expiresAt`.
- **FR-031**: `result.rawRecords()`, `result.profiles()`, and `result.files()` MUST be implemented as async generators; records MUST NOT be accumulated into an array regardless of result set size.
- **FR-033**: `profile.valuesOf(attribute)` MUST return a typed array and `profile.plain()` MUST return a plain object.
- **FR-034**: Pact consumer contracts MUST be published for `GET /v1/queries/{id}/results`, `GET /v1/queries/{id}/profiles`, and `GET /v1/queries/{id}/files`.

**Typed errors (T-11)**

- **FR-039**: The SDK MUST expose a typed error hierarchy (already scaffolded): `GwError`, `AuthenticationError` (alias for `AuthError`), `RateLimitError` (alias for `ThrottledError`), `ValidationError`, `SpendingLimitError`, `TimeoutError`, `ExpiredResultError`.
- **FR-040**: Each error class MUST carry structured fields appropriate to its type (`ValidationError.fields[]`, `RateLimitError.retryAfter`, `TimeoutError.queryId`, `ExpiredResultError.fileId`); unit tests MUST cover each class.

**Contract generation and release check (T-12)**

- **FR-045**: Running `npm run contract:generate` MUST produce up-to-date TypeScript types in `src/generated/` from the External API OpenAPI spec using `openapi-typescript`.
- **FR-046**: Running `npm run contract:check` MUST exit non-zero if the generated types diverge from the current External API spec.
- **FR-047**: `GeneralWisdom.contractVersion()` (static method) MUST return the same version string as the exported `CONTRACT_VERSION` constant from `src/generated/contract-version.ts`.

**Integration test (T-13)**

- **FR-048**: A worked example script MUST be ≤ 40 non-blank, non-comment lines of TypeScript, compile without errors, and exercise person, company, and vessel entity types end-to-end against the dev environment.
- **FR-049**: The integration test MUST obtain credentials exclusively from the gw-test-data MCP server; no credentials may be hard-coded or committed to the repository.

### Key Entities

- **GeneralWisdom**: The SDK client object. Holds credential configuration, token cache, and namespace accessors (`taxonomy`, `subjects`, `directions`, `queries`).
- **Subject**: A structured representation of a real-world entity (person, company, vessel, etc.) with typed attributes and optional related subjects.
- **DirectionOption**: A callable option returned by a directions lookup; carries a direction descriptor and shorthand methods for pricing and submission.
- **Query**: A submitted query in progress; exposes `wait()` and a `QueryResult` once complete.
- **QueryResult**: The outcome of a completed query: status, cost, record counts, and lazy async iterables for records, profiles, and files.
- **Profile**: A structured result record for a subject, with typed attribute access methods.

## Pact Consumer Contract

The SDK is a Pact consumer of gw-external-api. Consumer contracts live in `pact/pacts/`. After publishing to the broker, gw-external-api (order 2 in the program) adds gw-external-api-sdk to its provider verifier.

The Pact auth proof interaction is `GET /v1/account/balance` (interaction 1 below), which requires a valid bearer token and therefore implicitly proves credential exchange. `POST /v1/token` is not contracted separately.

**Eleven interactions to cover**:

| # | Endpoint | Used by |
|---|----------|---------|
| 1 | `GET /v1/account/balance` | T-04 credential exchange / balance proof |
| 2 | `GET /v1/taxonomy/entity-types` | T-05 taxonomy |
| 3 | `POST /v1/subjects/identify` | T-06 subject identification |
| 4 | `POST /v1/directions` | T-07 directions for subject |
| 5 | `GET /v1/directions` | T-07 directions for entity type |
| 6 | `POST /v1/datasets/{id}/queries/estimate` | T-08 pricing |
| 7 | `POST /v1/queries` | T-09 submission |
| 8 | `GET /v1/queries/{id}` | T-09 status polling |
| 9 | `GET /v1/queries/{id}/results` | T-10 results |
| 10 | `GET /v1/queries/{id}/profiles` | T-10 profiles |
| 11 | `GET /v1/queries/{id}/files` | T-10 files |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An integrator can go from zero to a running worked example (identify → query → profiles) in a script of ≤ 40 non-blank, non-comment lines against the dev environment.
- **SC-002**: All unit tests pass (`npm test` exits 0) with coverage of token renewal, concurrent requests, browser detection, rate-limit wait, idempotency key reuse, and secret absence from error output.
- **SC-003**: The worked example script successfully returns profile records for all three supported entity types (person, company, vessel) using gw-test-data credentials.
- **SC-004**: All eleven Pact consumer contracts (interactions 1–11 above) are published to the broker and the gw-external-api provider verification passes against them.
- **SC-005**: `npm run contract:check` exits 0 with the generated types in sync with the live External API spec.
- **SC-006**: The Concourse `pr-check` job is green and the PR is merged to main.

## Assumptions

- Program 062 (gw-external-api) is fully delivered and all eleven contracted endpoints are live in the dev environment before integration tests run.
- The gw-test-data MCP server provides credentials for person, company, and vessel entity types in the dev environment; no credentials are sourced from any other location.
- The SDK targets server-side Node.js (LTS) only; browser support is explicitly out of scope and actively rejected at runtime.
- `openapi-typescript` is an acceptable tool for contract generation; its output format is stable enough for the `contract:check` gate.
- The Pact broker is reachable from the CI worker; contract publication is a push-on-merge step in the Concourse `pr-check` pipeline.
- Wave 0 scaffold (package.json, tsconfig, vitest, src/index.ts, base types and error stubs) is merged to `origin/main` before this branch is cut.

## Dependencies

- **Depends on**: gw-external-api running in dev environment (integration tests, T-13)
- **Pact ordering**: This repo's consumer contracts MUST be on the Pact broker before gw-external-api (order 2 in the program) runs provider verification
- **Wave 0 must be on main**: The scaffold merged in Wave 0 is a prerequisite; this branch is cut from that merged state

## Validation Gate

```bash
npm run lint
npm run typecheck
npm test
```

## Affected repositories *(mandatory; filled in by speckit.gw.impact)*

| Order | Repository | Role | Depends on | Reason |
|-------|------------|------|------------|--------|
| 1 | gw-external-api-sdk | pact-consumer / library | - | Implements SDK core; publishes Pact consumer contracts for all eleven endpoints |

**Multi-repo**: no (child of gw-docs/specs/063-external-api-sdk)
