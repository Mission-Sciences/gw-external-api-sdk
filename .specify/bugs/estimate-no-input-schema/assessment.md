# Bug assessment: /queries/estimate accepts invalid runActor params; GET /v1/datasets/:id missing inputSchema

## Summary

Two related deficiencies reported in `feedback/12262026-1.md` item #2:

- **Part A** (SDK-layer, fixed): HTTP 502 responses from `option.submit()` that carry an upstream 422 body were surfaced as a generic `ApiError`. The SDK was not distinguishing invalid-input failures from infrastructure outages.
- **Part B** (platform-layer, deferred): `GET /v1/datasets/:id` returns `enabledEndpoints` without the `inputs` schema for Apify-backed operations. This is a server-side gap in `gw-datasets-api`; the SDK already maps `inputs` from `DatasetDetail.enabledEndpoints[].inputs` when the API returns it.

---

## Part A — HTTP 502 / upstream 422 error surfacing

### Current behaviour (before fix)

`HttpClient.raiseForStatus()` in `src/http/client.ts` handled 400, 422, 401, 402, 403, 404, 409 explicitly and fell through to `default: throw new ApiError(...)` for every other status. HTTP 502 therefore always produced a generic `ApiError` with `.status === 502`.

When the platform forwarded an Apify actor rejection (the actor returns HTTP 422 — invalid input), the platform wrapped it in a 502 `Problem` body:
```json
{
  "code": "upstream_error",
  "detail": "upstream returned HTTP 422: actor input validation failed",
  "status": 502
}
```
The SDK surfaced this as `ApiError` with no indication that it was an input-validation failure vs an infrastructure outage. Callers could not distinguish the two.

### Why `estimate` returned 200

`POST /v1/datasets/:id/queries/estimate` runs the access gates (auth, privy level, ToS) but does **not** validate operation parameters against the actor's input schema. This is by design per the OpenAPI spec comment: *"Used for pricing estimation only; parameter validation occurs at submit time."* Validation only fires when the actor executes at submit time, which is too late to prevent token billing on invalid requests.

### Fix implemented

In `raiseForStatus()`, the `default:` case was augmented with a 502-specific check (lines 307–328 of `src/http/client.ts`):

```typescript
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
```

Detection criteria:
- Detail text contains `'upstream returned HTTP 422'` (precise match for the platform's format)
- Detail text contains `'422'` (broad match for future format variants)
- OR error code is `'upstream_error'` (the stable code the platform uses for all 502 upstream failures)

A genuine infrastructure 502 (e.g., connection refused, platform timeout) using `code: 'api_error'` would still reach `throw new ApiError(...)` when none of the above conditions match.

The thrown `ValidationError` uses `.status === 422` and `.code === 'upstream_error'` (or `'upstream_validation_error'` as fallback), making it distinguishable by callers who check `err instanceof ValidationError`.

### Tests added

Two tests were added in `tests/modules.test.ts` under `describe('HttpClient upstream-422 from 502 (estimate-no-input-schema)')`:

1. `'throws ValidationError when 502 carries upstream 422 indicator'` — mocks a 502 with `code:'upstream_error'` and `detail` containing `'upstream returned HTTP 422'`; asserts `ValidationError`.
2. `'keeps throwing ApiError for genuine 502 infrastructure errors'` — mocks a 502 with `code:'api_error'` and `detail:'Bad gateway'`; asserts `ApiError`.

---

## Part B — Missing inputSchema on GET /v1/datasets/:id (deferred)

### Observation

`GET /v1/datasets/:id` returns `enabledEndpoints: [{ operationId: "runActor" }]` without the `inputs` array for Apify-backed actors. Callers cannot inspect required parameters before submitting.

### SDK analysis

The SDK already maps `inputs` faithfully when the API provides it (`src/modules/sources.ts`, `detailToOperation`, line 105: `inputs: ep.inputs as OperationInputField[] | undefined`). The `DatasetEndpointInfo` type in `src/types/source.ts` exposes `inputs?: OperationInputField[]`.

Similarly, `DirectionOption.inputs` exposes resolved parameter values (the flattened `paramTemplate`), but does not expose the endpoint's field-level schema definition. Adding that would require the directions API to include `inputs` per binding, which it does not currently do.

### Resolution

The gap is at the platform layer:
- `gw-datasets-api` needs to populate `enabledEndpoints[].inputs` from the MDI table for Apify actors.
- `gw-search-api` could use `inputSchema` to pre-filter direction bindings that require parameters the subject's context cannot supply.

No SDK-only fix can close this gap without an additional `GET /v1/datasets/:id` call per direction binding (expensive). Deferred to the platform team.

---

## Hypotheses ranking

| # | Hypothesis | Verdict |
|---|-----------|---------|
| 1 | 502/upstream-422 surfaced as generic `ApiError` | **Confirmed** — fixed in `src/http/client.ts` |
| 2 | `estimate` does not validate actor input schema | **Confirmed** — platform-side by design; deferred |
| 3 | `GET /v1/datasets/:id` omits `inputs` for Apify actors | **Confirmed** — platform-side gap; deferred to `gw-datasets-api` |

## Fix verification

Validation gate results after fix:
- `npm run lint` → ✅ 0 errors
- `npm run typecheck` → ✅ 0 errors
- `npm test` → ✅ 73/73 tests pass (includes the 2 new upstream-422 tests)
