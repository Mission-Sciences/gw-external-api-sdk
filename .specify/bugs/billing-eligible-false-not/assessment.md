# Bug assessment: Error-only result billed as completed despite billing_eligible:false

## Signal
`.specify/bugs/billing-eligible-false-not/signal.md`

## Root cause

The platform API marks a query `status: "completed"` and charges SMART tokens even when the sole
returned record is an error envelope (`billing_eligible: false`). This is a **platform-layer bug**:
the API counts the error object as a billable record before inspecting `billing_eligible`.

The SDK has no compensating guard. `recordToProfile()` in `src/modules/queries.ts` (lines 271–311)
includes ALL non-underscore fields in `attributes`, so an error record surfaces as a
`NormalizedProfile` whose `plain()` returns `{ status: "not_covered", billing_eligible: false,
error: "..." }`. The only existing detection is an ad-hoc `'error' in plain` check in the eval
harness Gate B — it is not part of the SDK contract.

**Confirmed by source inspection:**
- `recordCount` (line 207): taken directly from `status.recordCount` — no SDK filter.
- `profiles()` (lines 223–232): iterates every record with no error-envelope guard.
- `recordToProfile()` (lines 271–311): faithfully maps every field; callers cannot distinguish
  error envelopes from real data records without duplicating the ad-hoc check.

## Is an SDK-side guard appropriate?

Yes, with the right shape. The SDK **should not silently suppress** error envelopes — callers may
want to inspect the `error` and `error_class` fields for diagnostics. The correct fix is to
**expose detection** via a first-class method on `NormalizedProfile`, so callers can skip or count
error envelopes without duplicating the `'error' in plain()` pattern.

## Reproduction

A unit test that feeds an error-envelope record through `recordToProfile()` and confirms the
resulting profile:
1. Returns `true` from `profile.isErrorEnvelope()`.
2. Has `plain()` containing `{ billing_eligible: false, error: "..." }`.
3. Has `gwId === undefined` and `entityType === "unknown"` (graceful fallbacks).

## Fix approach

1. Add `isErrorEnvelope(): boolean` to the `NormalizedProfile` interface in
   `src/types/profile.ts`.
2. In `recordToProfile()` (`src/modules/queries.ts`), detect error envelopes: a record has
   `'error' in record` AND `record['billing_eligible'] === false`. Populate the method
   accordingly.
3. Add unit tests covering:
   - Error-envelope record → `isErrorEnvelope()` returns `true`
   - Normal record → `isErrorEnvelope()` returns `false`
   - `profiles()` iterable still yields error envelopes (not suppressed)
4. Update `AGENT_SETUP.md` to document the pattern so agent callers know to check
   `profile.isErrorEnvelope()` before processing results.

## Hypothesis ranking

| # | Hypothesis | Confidence | Ruled out? |
|---|-----------|-----------|-----------|
| 1 | Platform charges for error envelopes before inspecting billing_eligible | High | No (confirmed by evidence; fix needed there separately) |
| 2 | SDK has no detection API for error envelopes, forcing callers to replicate ad-hoc checks | High | No — this is the SDK fix being applied here |
| 3 | SDK silently suppresses error envelopes from profiles() | Low | Ruled out — suppression is NOT the right fix |
