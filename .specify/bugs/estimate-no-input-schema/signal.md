# Bug signal: /queries/estimate accepts invalid runActor params; GET /v1/datasets/:id missing inputSchema

## Signal source
- Kind: text
- Reference: feedback/12262026-1.md item #2
- Environment: development (GW dev environment, external SDK integration)
- Release: v0.1.8
- Frequency: Multiple actors affected across live integration runs; examples confirmed with HTTP status codes
- Captured: 2026-12-10 by speckit.gw.bug-intake (PII redacted at capture)

## Symptom

**Observed (part A — estimate):** Several Apify actors (e.g., `devil_port369-owner_instagram-scraper`, `cocoa_kit_tiktok-scraper`) pass `/queries/estimate` with HTTP 200, then fail on submit with HTTP 502 (upstream returned HTTP 422) or the dataset run fails because the actor expected different input keys.

**Observed (part B — missing inputSchema):** `GET /v1/datasets/:id` returns `enabledEndpoints: [{ operationId: "runActor" }]` without the `inputSchema` field. Integrators cannot inspect required or optional parameters before calling.

**Expected:** `/queries/estimate` should validate parameters against each operation's `inputSchema` and return `422 ValidationError` for invalid inputs before billing. `GET /v1/datasets/:id` should expose `inputSchema` per enabled operation.

**User note:** This may be related to MDI enrichment mapping rather than a pure API validation gap — the platform may be incorrectly mapping user-supplied parameters to actor inputs before validating.

## Evidence

**Actors observed failing this pattern (from feedback, actor IDs unredacted as non-PII):**
- `devil_port369-owner_instagram-scraper` — HTTP 200 on estimate → HTTP 502 / upstream 422 on submit
- `cocoa_kit_tiktok-scraper` — HTTP 200 on estimate → run failure (wrong input keys)

**SDK-layer observation:**
- `GET /v1/datasets/:id` response shape does not include `inputSchema`; confirmed by feedback author cross-referencing the OpenAPI spec.
- The `422 ValidationError` type was added to the SDK in v0.1.6 for server-side validation responses, but the platform does not send it at `/queries/estimate`.

**User hypothesis:** The platform calls `/queries/estimate` early, before resolving which actor input keys are required, then fails later at submit time when the actor rejects the parameters with HTTP 422 upstream.

## Reproduction hints

1. Find a direction option whose dataset uses `operationId: "runActor"` with actor `devil_port369-owner_instagram-scraper`.
2. Call `option.submit()` — it should succeed.
3. Wait for `query.wait()` to settle — observe `status: "failed"` or `502` during polling.
4. Independently call `GET /v1/datasets/{datasetId}` — confirm `inputSchema` is absent from the response.
5. Attempt `/queries/estimate` with intentionally wrong input keys — confirm HTTP 200 (should be 422).

## Related
- feedback/12262026-1.md item #2
- SDK `src/generated/api.d.ts` — `422 ValidationError` defined but not triggered at estimate
- SDK v0.1.6 release note: "Added a 422 ValidationError type for responses where the server rejects the request due to invalid input"
- Deferred: gw-datasets-api spec for exposing `inputSchema` on dataset GET; gw-search-api spec for filtering mismatched actors
