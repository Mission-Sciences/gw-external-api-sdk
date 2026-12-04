# Quickstart Validation Guide: TypeScript SDK — Wave 1

**Branch**: `063-external-api-sdk`

This guide describes how to validate the Wave 1 SDK implementation end-to-end. It is not a full tutorial — see the spec and integration test for complete scenarios.

---

## Prerequisites

1. Node.js ≥ 20
2. `npm ci` from the repo root
3. For integration tests: `GW_CLIENT_ID` and `GW_CLIENT_SECRET` environment variables set to gw-test-data dev credentials

---

## 1. Unit test suite (validation gate)

```bash
npm run lint       # must exit 0
npm run typecheck  # must exit 0
npm test           # must exit 0 — all unit tests pass
```

**Expected**: All test files in `tests/` (excluding `tests/pact/` and `tests/integration/`) pass. After Wave 1, the count should be ≥ 30 tests (21 existing + new error class tests + new http-client test + new timeout test).

---

## 2. Pact consumer contracts

```bash
npm run test:pact
```

**Expected**: Each Pact test executes against a local PactV3 mock server and updates `pact/pacts/gw-external-api-sdk-gw-external-api.json`. The file should contain all 11 interactions.

```bash
# Count interactions in the generated pact file
node -e "const p = JSON.parse(require('fs').readFileSync('pact/pacts/gw-external-api-sdk-gw-external-api.json','utf8')); console.log(p.interactions.length + ' interactions');"
```

**Expected output**: `11 interactions`

---

## 3. Contract generation check

```bash
# Requires gw-external-api checked out as a sibling (or GW_EXTERNAL_API_OPENAPI set)
npm run contract:check
```

**Expected output**: `contract:check OK` (or `contract:check SKIPPED` if gw-external-api is not co-located)

---

## 4. TypeScript compilation clean build

```bash
npm run build
```

**Expected**: ESM, CJS, and types outputs all produced in `dist/` with no errors.

---

## 5. Integration test against dev (requires live credentials)

```bash
GW_CLIENT_ID=<from-gw-test-data> GW_CLIENT_SECRET=<from-gw-test-data> npm run test:integration
```

**Expected scenarios**:
- Account balance: `gw.balance()` returns `{ available: number, reserved: number, total: number }`
- Person identify: `gw.subjects.identify('Elon Musk')` returns ≥1 entity of type `person`
- Organization identify: `gw.subjects.identify('SpaceX was founded in 2002.')` does not throw
- **Vessel identify** (new): `gw.subjects.identify('MV Ever Given')` returns a vessel entity or empty list
- Taxonomy: `gw.taxonomy.listEntityTypes()` returns a list including `person`

**Worked example (≤ 40 lines)**: The `tests/integration/sdk.integration.test.ts` file serves as the worked example. It must compile and run without error.

---

## 6. Error class smoke check

```bash
node -e "
const { AuthenticationError, RateLimitError, TimeoutError, ExpiredResultError, ValidationError } = require('./src/errors/index.js');
// Should succeed without exceptions
const t = new TimeoutError('timed out', 'TIMEOUT', 408, 'qry_test');
console.log('TimeoutError queryId:', t.queryId);
const e = new ExpiredResultError('expired', 'EXPIRED', 410, 'file_test');
console.log('ExpiredResultError fileId:', e.fileId);
console.log('All error classes present');
"
```

**Expected**: Fields printed without error.

---

## Validation summary checklist

| Check | Command | Pass condition |
|-------|---------|----------------|
| Lint | `npm run lint` | Exit 0 |
| Typecheck | `npm run typecheck` | Exit 0 |
| Unit tests | `npm test` | ≥ 30 tests passing, exit 0 |
| Pact tests | `npm run test:pact` | 11 interactions written to pact file |
| Contract check | `npm run contract:check` | OK or SKIPPED |
| Build | `npm run build` | Exit 0 |
| Integration | `npm run test:integration` | All scenarios pass against dev |
