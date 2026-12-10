# `@mission_sciences/external-sdk` — Release History

## v0.1.9
- Added `profile.isErrorEnvelope()` to `NormalizedProfile` so callers can detect and skip records where the platform returned a completed query but all records carry `billing_eligible: false` (e.g. `not_covered` / `owner_search_requires_county` error envelopes), without suppressing them from `profiles()`.
- Fixed `subjects.identify()` returning empty entities for descriptions containing double-quoted inline nicknames (e.g. `Carlton "Bubba" Fox`). Quoted single-word nickname tokens flanked by name words are now stripped before the API call. The normalisation function is exported as `normalizeSubjectDescription` for callers who pre-process inputs.
- HTTP 502 responses from `/v1/queries` whose body indicates an upstream actor rejection (HTTP 422) now throw `ValidationError` instead of a generic `ApiError`, so callers can distinguish invalid-input failures from infrastructure errors.
- Fixed eval harness credential retrieval broken by opencode v2.5.1 API syntax change; added AWS Cognito fallback so the eval gate runs without manual credential setup.

## v0.1.8
- The evaluation agent now installs the SDK from the public npm registry rather than a private registry, so agents running outside the internal network can complete a post-release evaluation without manual registry configuration.
- Standardised the `wait()` timeout to 120 seconds across all SDK operations for consistent behaviour.
- Evaluation run reports are now written to `.eval/reports/` (versioned and browser-opened on completion) rather than the SDK root directory.

## v0.1.7
- `dataset_not_found` errors are now surfaced as a distinct `NotFoundError` error code rather than a generic error, so callers can distinguish "this dataset does not exist" from other failure modes.
- Added JSDoc examples to `submit()` documenting the skip-and-advance loop pattern for handling `dataset_not_found` responses during queries.
- The evaluation gate's `npm run eval` command now runs in a direct API mode with no external tooling dependency, making it usable in CI without additional setup.
- Fixed the evaluation gate incorrectly treating any error key in a plain response as a failure — only actual error conditions now fail the gate.
- Fixed the evaluation gate crashing when the entity registry returned non-queryable bindings; those bindings are now correctly filtered out before validation.
- Fixed the evaluation gate prompt so it references the documented skip-and-advance recovery loop rather than stopping on the first `dataset_not_found` response.
- Fixed an auth error message that was missing the environment label, making it harder to diagnose which environment a token exchange failure came from.
- Improved agent setup documentation with a dedicated section on the skip-and-advance loop for `dataset_not_found` responses and guidance on dataset_not_found recovery.

## v0.1.6
- Exposed the `providerName` and `actorId` fields from MDI input so callers can inspect them directly on query results.
- Added a `422 ValidationError` type for responses where the server rejects the request due to invalid input, distinguishing it from other 4xx errors.
- Fixed the SDK defaulting to the wrong environment when no environment was explicitly specified.

## v0.1.5
- Fixed profile normalisation incorrectly passing raw provider records through `recordToProfile`, which caused profiles to be returned with no `gwId` and an `unknown` entity type.

## v0.1.4
- Fixed a profile intake bug where normalisation returned `gwId=undefined` and `entityType=unknown` for valid records, causing profile lookups to silently return incomplete data.

## v0.1.3
- Addressed 13 integration feedback issues including: improved error messages, corrected `operationId` fallback in directions, added a `NoReadyOptionsError` for when no direction options are ready, and miscellaneous type and documentation corrections.
- Added an agent evaluation harness (`npm run eval:agent`) for post-release SDK correctness verification against a live environment.

## v0.1.2
- Added MIT license.
- Fixed missing `repository` field in `package.json`, which is required for npm provenance signing.
- npm publish verification now retries for up to 3 minutes to account for CDN propagation delays before reporting success.
- Upgraded to Node.js 24.

## v0.1.1
- Published as `@mission_sciences/external-sdk` on npm (renamed from the initial internal package name).
- Fixed npm publish exit code capture so pipeline failures on publish errors are correctly detected.
- Moved npm publishing to GitHub Actions using OIDC trusted publishing — no long-lived tokens required.
