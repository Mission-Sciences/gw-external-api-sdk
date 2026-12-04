---
title: "Tasks: TypeScript SDK — gw-external-api-sdk Wave 1"
status: draft
type: tasks
domain: platform
parent: "gw-docs/specs/063-external-api-sdk"
---

# Tasks: TypeScript SDK Wave 1

**Feature directory**: `.specify/specs/063-external-api-sdk/`
**Branch**: `063-external-api-sdk`
**Validation gate**: `npm run lint && npm run typecheck && npm test`

This task list closes the specific gaps identified in `research.md` between the Wave 0 scaffold and the full Wave 1 spec. The scaffold is substantially implemented; every task targets a known gap — no work is duplicated against already-passing tests.

**Run the validation gate before each commit and before pushing.**

---

## Phase 1: Setup — Pact devDependency and vitest configs

These are hard blockers for all Pact tasks; complete before any Phase 3–5 work.

- [ ] T001 Install `@pact-foundation/pact` v12 as a devDependency in `package.json` and commit the updated `package-lock.json` (`npm install --save-dev @pact-foundation/pact`)
- [ ] T002 Create `vitest.pact.config.ts` at the repo root with `pool: 'forks'`, `poolOptions: { forks: { singleFork: true } }`, `include: ['tests/pact/**/*.pact.test.ts']`, and `exclude: []`, so Pact tests run serially on a single port
- [ ] T003 Update `vitest.config.ts` to add `exclude: ['tests/pact/**', 'tests/integration/**']` so the default `npm test` command does not pick up Pact or integration tests
- [ ] T004 Create the `tests/pact/` directory with a `.gitkeep` placeholder (removed when first test file lands in T007)

---

## Phase 2: Foundational — Error class alignment (US1 + US5 prerequisite)

Both user story 1 (auth/token) and user story 5 (rate-limit) name specific error classes that differ from the scaffold. These aliases must exist before any test that imports them.

- [ ] T005 Add `TimeoutError` class to `src/errors/index.ts`: extends `GwError`, constructor `(message: string, code: string, status: number, queryId: string)`, `readonly queryId: string` field (FR-039; data-model rule: `queryId` is required)
- [ ] T006 Add `ExpiredResultError` class to `src/errors/index.ts`: extends `GwError`, constructor `(message: string, code: string, status: number, fileId: string)`, `readonly fileId: string` field (FR-039; data-model rule: `fileId` is required)
- [ ] T007 Add named re-exports to `src/errors/index.ts`: `export { AuthError as AuthenticationError, ThrottledError as RateLimitError }` — these are spec aliases for the existing classes (contracts/sdk-interface.md FR-039); do not rename or delete the originals
- [ ] T008 Re-export `TimeoutError` and `ExpiredResultError` from `src/index.ts` alongside the existing error exports so they appear in the public package surface (contracts/sdk-interface.md exported symbols list)

---

## Phase 3: User Story 1 — Connect and authenticate

**Story goal**: An integrator constructs a `GeneralWisdom` client and calls `gw.balance()`. The SDK silently manages token lifecycle with no credentials in any output.

**Independent test**: After this phase, `npm test` passes with ≥ 1 new unit test covering secret redaction from API error paths, plus the existing 21 tests all still green.

### US1 — Error class unit tests

- [ ] T009 [P] [US1] Add unit tests for `TimeoutError` and `ExpiredResultError` to `tests/errors.test.ts`: verify `.queryId` and `.fileId` fields are set correctly, `instanceof GwError` is true, and `name` matches the class name
- [ ] T010 [P] [US1] Add unit test for `RateLimitError` alias in `tests/errors.test.ts`: verify `new ThrottledError(...)` is `instanceof ThrottledError`, and that `RateLimitError` is the same constructor reference

### US1 — Secret redaction from API error paths

- [ ] T011 [US1] Add unit test to `tests/http-client.test.ts`: when `HttpClient.request()` throws from a non-2xx response, the error message and `code` field MUST NOT contain the literal `clientSecret` value passed to the constructor (FR-002; this covers the `raiseForStatus` path identified as a gap in `research.md`)

### US1 — Pact contract: account balance (auth proof)

- [ ] T012 [US1] Create `tests/pact/token.pact.test.ts`: define a PactV3 interaction for `GET /v1/account/balance` with provider state `'account has a balance'`, inject token via `client._injectToken('test-token')`, assert response body matches `{ orgId: like(string()), available: like(0), reserved: like(0), total: like(0) }` (pact-interactions.md interaction 1; research.md PactV3 pattern)

---

## Phase 4: User Story 2 — Identify a subject and run a query end-to-end

**Story goal**: An integrator writes ≤ 40-line script: identify → directions → price → submit → wait → profiles. All the underlying modules already work; this phase wires the remaining gaps and adds missing Pact contracts.

**Independent test**: After this phase, `npm run test:pact` exits 0 with ≥ 5 Pact interactions in `pact/pacts/gw-external-api-sdk-gw-external-api.json`.

### US2 — `query.wait()` timeout throws `TimeoutError`

- [ ] T013 [US2] Update `src/modules/queries.ts` `wait()` method: replace `return { timedOut: true }` with `throw new TimeoutError('Query timed out', 'QUERY_TIMEOUT', 408, queryId)` where `queryId` is the query's `id` field (data-model rule: `query.wait()` throws `TimeoutError` with `.queryId`)
- [ ] T014 [US2] Update the existing `query.wait() timeout` test in `tests/modules.test.ts` to expect a thrown `TimeoutError` with the correct `queryId` rather than a resolved `{ timedOut: true }` return value

### US2 — `result.contextApplication` from `gw.price()`

- [ ] T015 [US2] Update `src/client/general-wisdom.ts` `price()` method to extract `contextApplication` from the estimate response and include it in the returned object (FR-024; data-model: `QueryResult.contextApplication` populated from price); update the return type annotation accordingly

### US2 — `result.files()` implementation and `ExpiredResultError`

- [ ] T016 [US2] Implement `files()` as a lazy async generator in `src/modules/queries.ts`: `GET /v1/queries/{id}/files`, yield each `StoredFile`, throw `ExpiredResultError` with `fileId` when `expiresAt` is in the past at the moment of iteration (data-model rule; FR-031)
- [ ] T017 [US2] Add unit test to `tests/modules.test.ts`: mock a files response with one expired file (`expiresAt` in the past); verify iterating `result.files()` throws `ExpiredResultError` with the correct `fileId`

### US2 — `result.profiles()` pagination

- [ ] T018 [US2] Add cursor-based pagination to `profiles()` async generator in `src/modules/queries.ts`: while `nextCursor` is present in the response, fetch the next page at `GET /v1/queries/{id}/profiles?cursor={cursor}` (research.md pagination pattern; FR-031 never-buffer rule)
- [ ] T019 [P] [US2] Add cursor-based pagination to `rawRecords()` async generator in `src/modules/queries.ts`: same pattern as profiles, `GET /v1/queries/{id}/results?cursor={cursor}` (FR-031)

### US2 — Pact contracts: directions GET, queries submit/status, results, profiles, files

- [ ] T020 [US2] Create `tests/pact/directions.pact.test.ts`: define PactV3 interaction for `GET /v1/directions?entityType=person` with provider state `'taxonomy is available'`, assert response body matches `{ directionTemplate: like({ entityType: string('person'), predicateBindings: eachLike({ predicate: string() }) }) }` (pact-interactions.md interaction 5)
- [ ] T021 [US2] Create `tests/pact/queries.pact.test.ts`: define two PactV3 interactions: (a) `POST /v1/queries` with provider state `'account has sufficient balance'`, body `like({ datasetId: string(), operationId: string() })`, response `{ status: 202, body: like({ queryId: string('qry_01') }) }`; (b) `GET /v1/queries/qry_01JTEST001` with provider state `'query is completed'`, response `like({ id: string(), status: string('completed') })` (pact-interactions.md interactions 7, 8; existing interactions should be code-driven replacements)
- [ ] T022 [US2] Create `tests/pact/results.pact.test.ts`: define two PactV3 interactions: (a) `GET /v1/queries/qry_01JTEST001/results` → `like({ records: eachLike({ gwId: string() }), nextCursor: null })`; (b) `GET /v1/queries/qry_01JTEST001/profiles` → `like({ profiles: eachLike({ gwId: string(), entityType: string('person'), attributes: like({}) }), nextCursor: null })` (pact-interactions.md interactions 9, 10)
- [ ] T023 [US2] Create `tests/pact/files.pact.test.ts`: define PactV3 interaction for `GET /v1/queries/qry_01JTEST001/files` → `like({ files: eachLike({ fileId: string(), mimeType: string(), url: string(), expiresAt: string() }) })` (pact-interactions.md interaction 11)

---

## Phase 5: User Story 3 — Discover what the API can answer

**Story goal**: An integrator calls `gw.taxonomy.listEntityTypes()` and `gw.taxonomy.listAttributes()` to discover entity types and attributes via the live taxonomy endpoint.

**Independent test**: After this phase, `npm run test:pact` includes a taxonomy interaction; `gw.taxonomy.listAttributes('person')` returns a non-empty list when hit against the dev env.

### US3 — `listAttributes()` implementation

- [ ] T024 [US3] Update `src/modules/taxonomy.ts` `listAttributes()` to call `GET /v1/taxonomy/entity-types` (or the appropriate taxonomy endpoint from the generated API spec) and derive an `AttributeSummary[]` from the response's predicate/attribute data; populate `gw.attributes` map on `GeneralWisdom` as a side effect (FR-011, FR-012; research.md note: listAttributes currently returns `[]`)
- [ ] T025 [US3] Update `src/modules/taxonomy.ts` `listRelationships()` to call `GET /v1/taxonomy/entity-types` and derive `RelationshipSummary[]` from the response (FR-011; currently returns `[]`)

### US3 — Pact contract: taxonomy entity types

- [ ] T026 [US3] Create `tests/pact/taxonomy.pact.test.ts`: define PactV3 interaction for `GET /v1/taxonomy/entity-types` with provider state `'taxonomy is available'`, assert response `like({ entityTypes: eachLike({ type: string('person'), label: string(), identifiable: like(true), category: string() }) })` (pact-interactions.md interaction 2; FR-014)

---

## Phase 6: User Story 4 — Understand pricing before submitting

**Story goal**: An integrator calls `gw.price()`, receives a numeric cost estimate, and gets typed errors for validation failures and spending-limit violations.

**Independent test**: After this phase, the existing estimate Pact interaction is code-driven and `gw.price()` returns `contextApplication`.

### US4 — Directions `forEntityType()` implementation

- [ ] T027 [US4] Update `src/modules/directions.ts` `forEntityType()` to call `GET /v1/directions?entityType={entityType}` and map the response to `DirectionStep[]` instead of returning `[]` (research.md gap; FR-016); inject token via the existing `_injectToken` pattern in the Pact test

### US4 — Pact contract: estimate endpoint

- [ ] T028 [US4] Create `tests/pact/estimate.pact.test.ts`: define PactV3 interaction for `POST /v1/datasets/{id}/queries/estimate` with provider state `'dataset is accessible'`, request body `like({ operationId: string(), parameters: like({}) })`, response `like({ estimatedTokens: like(100), reservedTokens: like(0), contextApplication: string('context_applied') })` (pact-interactions.md interaction 6; ensures `contextApplication` is in the contract)

---

## Phase 7: User Story 5 — Handle transient API failures gracefully

**Story goal**: Rate-limit and retry behaviour is fully tested; idempotency key reuse is verified end-to-end.

**Independent test**: After this phase, the existing rate-limit and idempotency tests pass and the new `RateLimitError` alias is exercised.

### US5 — `RateLimitError` thrown after retries exhausted

- [ ] T029 [US5] Add unit test to `tests/http-client.test.ts`: when every retry receives a `429` with `Retry-After: 1` and the retry limit is exhausted, verify the thrown error is an instance of `ThrottledError` and that it is also `instanceof` the `RateLimitError` alias (FR-005, FR-039)

---

## Phase 8: Integration test — vessel entity type and worked example

**Story goal**: The worked example covers all three entity types and compiles to ≤ 40 lines.

**Independent test**: `npm run test:integration` passes with a vessel identify call added.

- [ ] T030 [P] Update `tests/integration/sdk.integration.test.ts` to add a vessel identify test: call `gw.subjects.identify('MV Ever Given')` and assert the result does not throw and returns a list (may be empty if not in dev data); add a comment `// vessel` for the entity-type annotation (FR-048 three entity types: person, company, vessel; quickstart.md scenario)
- [ ] T031 [P] Verify the worked example in `tests/integration/sdk.integration.test.ts` compiles and is ≤ 40 lines of non-comment, non-blank TypeScript; count lines with `grep -v '^\s*//' | grep -v '^\s*$' | wc -l` and fail if > 40 (SC-001)

---

## Phase 9: Polish and cross-cutting concerns

- [ ] T032 Regenerate `src/generated/api.d.ts` by running `npm run contract:generate` from the repo root (requires `gw-external-api` checked out as a sibling or `GW_EXTERNAL_API_OPENAPI` set); commit the updated file if any schemas changed — particularly `GET /v1/queries/{id}/profiles` and `GET /v1/queries/{id}/files` schemas needed by T022 and T023 (FR-045; research.md note: profiles/files schemas absent from current stub)
- [ ] T033 Run `npm run contract:check` and verify it exits 0 or `SKIPPED`; if it exits non-zero, update `src/generated/api.d.ts` via `contract:generate` and re-run until passing (FR-046; SC-005)
- [ ] T034 Run the full validation gate: `npm run lint && npm run typecheck && npm test` — fix every failure before pushing; verify test count is ≥ 30 (quickstart.md expected count)
- [ ] T035 Run `npm run test:pact` and verify it exits 0 and the pact file contains 11 interactions; verify with `node -e "const p = JSON.parse(require('fs').readFileSync('pact/pacts/gw-external-api-sdk-gw-external-api.json','utf8')); console.log(p.interactions.length + ' interactions');"` (SC-004; quickstart.md step 2)

---

## Dependencies

```
Phase 1 (T001–T004) → Phase 2 (T005–T008) → all other phases
Phase 2 (T005–T008) → Phase 3 US1 error tests (T009–T011)
Phase 1 (T001–T002) → all Pact test files (T012, T020–T023, T026, T028)
T013 (TimeoutError thrown) → T014 (update existing test)
T005 (TimeoutError class) → T013, T014, T017
T006 (ExpiredResultError class) → T016, T017
T015 (contextApplication in price()) → T028 (Pact contract includes it)
T016 (files() implementation) → T023 (Pact contract calls real generator)
T018 (profiles pagination) → T022 (Pact contract exercises paginator)
T024 (listAttributes real impl) → T026 (Pact contract exercises real call)
T032 (contract:generate) → T033 (contract:check)
All implementation tasks → T034 (gate), T035 (pact count)
```

## Parallel opportunities

The following groups can run simultaneously once their listed prerequisites are done:

- **After Phase 1**: T005, T006, T007, T008 (error alignment — all edit different error class definitions)
- **After Phase 2**: T009, T010, T011 (unit tests — different test files)
- **After T005+T006**: T013+T016 (TimeoutError path in queries.ts, files() generator — same file but different methods)
- **After T001+T002**: All Pact test file creations (T012, T020, T021, T022, T023, T026, T028) — different files, same provider name
- **After T013**: T014 (update test); independently: T015 (price contextApplication), T018 (profiles pagination), T019 (rawRecords pagination)
- **T030 and T031** (integration test updates — same file, sequence: T030 then T031)
- **T032 and T033** (contract generate then check — strict sequence)

## Implementation strategy (MVP first)

**MVP (Phases 1–4 + Phase 9 gate)**:
- Install Pact devDep and wire vitest configs → error aliases → `TimeoutError` throw in `wait()` → `files()` generator + `ExpiredResultError` → account-balance Pact → queries/results/profiles/files Pact → validation gate green

**Incremental delivery order**:
1. Phase 1 (unblock Pact) → Phase 2 (unblock error tests) → gate
2. Phase 3 US1 unit tests → Phase 4 US2 implementation gaps → Phase 4 Pact contracts → gate + pact count check
3. Phase 5 US3 taxonomy → Phase 6 US4 directions + estimate Pact → Phase 7 US5 rate-limit test → gate
4. Phase 8 integration test → Phase 9 polish + final gate

Each increment leaves `npm test` green before moving to the next.
