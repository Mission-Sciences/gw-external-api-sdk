# Bug Signal: directions-operationid-fallback

**Slug**: directions-operationid-fallback  
**Date**: 2026-12-08  
**Severity**: P0 (core workflow dead) + P1 (no typed error)

## Signal Source

Eval harness run against v0.1.3, 2026-12-08:
- `gw.directions.forSubject(entity)` returned 207 bindings across 69 predicates.
- Every binding had `ready: false` with `missingInputs: ["operationId"]`.
- `find(o => o.ready)` returns `undefined` → `submit()` is unreachable → core workflow dead.
- The raw HTML output showed each binding has `inputs` populated (paramTemplate resolved correctly) but no `operationId`.
- `binding.datasetId` IS present (confirmed: only `operationId` in missingInputs, not `datasetId`).

## Root Cause (P0)

The API returns `operationId` inside `binding.endpoint.operationId` (a `BindingEndpoint` sub-object)
but NOT at the top-level `binding.operationId` field.

`bindingToOption()` in `src/modules/directions.ts` only checks `binding.operationId` (optional, absent
in live responses). It never reads `binding.endpoint?.operationId` as a fallback.

## Root Cause (P1)

After `forSubject()` returns all `ready: false`, calling `.find(o => o.ready)` silently returns
`undefined`. Any subsequent `.submit()` on `undefined` throws a plain `TypeError` with no actionable
SDK guidance.

## Hypotheses

1. **H1 (confirmed)**: `binding.operationId` is absent; `binding.endpoint.operationId` has the value.
   The fix is: `const operationId = binding.operationId ?? binding.endpoint?.operationId;`
2. **H2 (confirmed)**: No typed `NoReadyOptionsError` exists; callers have no way to get a summary
   of what inputs are missing across all bindings.

## Files Affected

- `src/modules/directions.ts` — `bindingToOption()`, `forSubject()`
- `src/errors/index.ts` — add `NoReadyOptionsError`
- `src/index.ts` — already re-exports `* from './errors/index.js'`; no change needed
