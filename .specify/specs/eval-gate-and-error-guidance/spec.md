---
title: "SDK eval gate and dataset_not_found error guidance"
status: draft
type: feature
domain: platform
parent: ""
roadmap_entry: "063"
---

# SDK Eval Gate and dataset_not_found Error Guidance

**Repository scope**: gw-external-api-sdk only.
**Created**: 2026-12-09

## Background

An external integration eval run against SDK v0.1.6 and the live External API (dev, 2026-12-09) produced three findings not addressed in the 065 spec (findings 1–13, merged). Evidence is in `eval-output/eval-output.html`.

The first three ready bindings returned by `/v1/directions` for a person subject — HAS_CANONICAL_ID, HAS_NAME, HAS_CONFIDENCE_SCORE — all failed at submit with `NotFoundError [dataset_not_found] (404): dataset not found: gw-platform-datasets`. The SDK surfaced them as a generic `NotFoundError` with no code distinguishing this subcase from an entity-not-found or query-not-found error, and no documented recovery path.

The eval harness (`npm run eval`) is not wired into the Concourse release job, so a broken happy path can be released undetected.

A completed query whose `plain()` output is `{"error": "No people found..."}` returned a non-zero profile record count, so the eval logged success despite the profile being an error envelope from a scraper source.

## User Scenarios & Testing

### Story 1 — dataset_not_found is a recoverable skip, not a terminal failure (Priority: P1)

**Independent Test**: Against dev, iterate ready bindings on a person subject. At least one binding returns `dataset_not_found`. The story passes when the SDK's error type exposes the `dataset_not_found` code and the JSDoc documents the recovery pattern.

**Acceptance Scenarios**:

1. **Given** a ready binding whose dataset returns 404 `dataset_not_found` at submit, **When** the integrator catches the error, **Then** the error's `code` is `'dataset_not_found'`, distinguishable in code from `'entity_not_found'` and `'query_not_found'`.
2. **Given** that error code, **When** the integrator reads the JSDoc on `queries.submit()`, **Then** it explains that `dataset_not_found` means the binding is not externally queryable, the correct response is to advance to the next ready binding, and `ready: true` reflects the direction template, not guaranteed dataset availability.
3. **Given** a subject whose first three ready bindings return `dataset_not_found`, **When** an integrator follows the documented pattern, **Then** the fourth binding is submitted and the first three are skipped cleanly.

### Story 2 — The eval harness gates every release (Priority: P1)

**Independent Test**: Introduce a breaking change that causes the first submittable binding to 404. The story passes when the Concourse release job fails before tagging.

**Acceptance Scenarios**:

1. **Given** the Concourse release pipeline, **When** a release is triggered, **Then** `npm run eval` runs before the publish and tag steps.
2. **Given** the eval run, **When** no ready binding submits without `dataset_not_found`, **Then** the eval exits non-zero and the release is blocked.
3. **Given** the eval run, **When** the first profile's `plain()` returns a JSON object whose only key is `"error"`, **Then** the eval exits non-zero and the release is blocked.
4. **Given** a successful eval, **When** the release publishes, **Then** the SDK version and dev run date are recorded in the release notes.

## Requirements

- **FR-001**: `NotFoundError` MUST expose a stable `code` field. The value `'dataset_not_found'` MUST be distinct from `'entity_not_found'` and `'query_not_found'`.
- **FR-002**: The JSDoc on `queries.submit()` MUST document the `dataset_not_found` subcase with a code example showing the skip-and-advance pattern.
- **FR-003**: `npm run eval` MUST run in the Concourse release job before the npm publish and tag steps.
- **FR-004**: The eval script MUST exit non-zero if no ready binding submits successfully, or if the first completed profile's `plain()` returns a JSON object containing only an `"error"` key.

## Success Criteria

- **SC-001**: Against dev, an integrator can branch on `error.code === 'dataset_not_found'` without reading the message string.
- **SC-002**: A seeded release with every binding returning `dataset_not_found` is blocked by the eval gate before publish.
- **SC-003**: A profile whose `plain()` is `{"error":"No people found..."}` causes the eval gate to fail.
