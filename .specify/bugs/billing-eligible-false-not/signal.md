# Bug signal: Error-only result billed as completed despite billing_eligible:false

## Signal source
- Kind: text
- Reference: feedback/12262026-1.md item #1 · query q_4b1910b7-057b-4582-9bad-0158c99be4a4
- Environment: development (GW dev environment, external SDK integration)
- Release: v0.1.8
- Frequency: Reproduced in multiple live integration runs; at least one confirmed example with concrete query/response JSON
- Captured: 2026-12-10 by speckit.gw.bug-intake (PII redacted at capture)

## Symptom

**Observed:** A query against `shelvick/county-property-records` returns `status: "completed"`, `recordCount: 1`, and bills 2–9 SMART tokens. The single returned record is an error envelope: `status: "not_covered"`, `error_class: "owner_search_requires_county"`, `billing_eligible: false`. No actual property data was returned.

**Expected:** When all records carry `billing_eligible: false`, the platform should settle cost to 0 SMART, report `recordCount: 0` (or surface a `no_match` / `NOT_COVERED` status), and not bill for the error object.

## Evidence

**Concrete query example (redacted):**
```json
{
  "queryId": "q_4b1910b7-057b-4582-9bad-0158c99be4a4",
  "datasetId": "c1dd0050-51e6-52b5-a62c-7bf51ed208e7",
  "dataset": "shelvick/county-property-records",
  "gwResult": {
    "status": "completed",
    "recordCount": 1,
    "tokensCost": 9
  },
  "requestParameters": {
    "state": "VA",
    "ownerLookups": ["VA/[REDACTED:name]"],
    "includeHistory": true,
    "maxRecords": 5,
    "maxResultsPerOwner": 5
  },
  "rawRecord": {
    "status": "not_covered",
    "error_class": "owner_search_requires_county",
    "error": "owner-search-requires-county: statewide owner search is available for [states list]. For VA, pass VA/County/Owner Name using one of these owner-capable counties: ...",
    "billing_eligible": false,
    "owner_name": null,
    "parcel_id": null,
    "situs_address": null,
    "assessed_value": null
  }
}
```

**AWS investigation (2026-12-10):**
- Query `q_4b1910b7-057b-4582-9bad-0158c99be4a4` NOT FOUND in `gw-dataset-queries-dev` or `gw-apify-queries-dev` DynamoDB tables. This is consistent with the query belonging to an external user's org partition (not the gw profile). TTL is disabled on `gw-dataset-queries-dev`, so absence confirms external org scope.
- Tables inspected: `gw-dataset-queries-dev` (key: `id`), `gw-apify-queries-dev` (key: `queryId`), S3 `gw-dev-query-exports` (empty).

**SDK behavior (confirmed by source inspection):**
- `src/modules/queries.ts` line 207: `recordCount` is taken directly from `status.recordCount` returned by the API — no SDK-side filter.
- `profiles()` (line 223): iterates every record from `GET /v1/queries/{id}/results` and passes each through `recordToProfile()` with no error-envelope guard.
- `recordToProfile()` (line 271): includes ALL non-underscore fields in `attributes`; an error record with `billing_eligible: false` is surfaced as a profile with `plain()` containing `{ status: "not_covered", billing_eligible: false, error: "..." }`.
- The eval harness gate (`harness.ts` Gate B) already checks `if ('error' in plain)` to detect this condition and fail the eval, confirming the pattern is known and observable.

**Conclusion:** The SDK correctly relays what the platform returns. The bug is at the platform layer: the API counts error envelopes as billable records, sets `status: completed`, and charges SMART tokens before inspecting `billing_eligible`. The SDK has no compensating guard.

## Reproduction hints

1. Submit a query to `shelvick/county-property-records` with `state: "VA"` and an owner name without a county component (e.g., `"VA/[name]"` instead of `"VA/[County]/[name]"`).
2. Wait for `query.wait()` to resolve with `status: "completed"` and `recordCount: 1`.
3. Call `result.profiles()` and inspect `profile.plain()` — observe `status: "not_covered"` and `billing_eligible: false`.
4. Check org token balance — 2–9 SMART tokens have been deducted.

Alternatively: check the SDK eval harness Gate B, which reliably triggers this condition.

## Related
- feedback/12262026-1.md item #1
- Eval harness `harness.ts` Gate B: "First profile plain() contains an 'error' key"
- SDK `src/modules/queries.ts` lines 207, 223–232, 271–310
