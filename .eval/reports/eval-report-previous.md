# SDK Evaluation Report

**Run ID**: 61b4da5e-fc9b-44bc-9d05-e9a1b576eeba
**Timestamp**: 2026-12-10T14:40:31.023Z
**SDK version**: 0.1.7
**Model**: amazon-bedrock/global.amazon.ergo-1.0
**Duration**: 300s
**Agent completed**: ⚠️ timed out

## SDK Calls (7 recorded)

| Operation | Status | Note |
|-----------|--------|------|
| Install the SDK | success | SDK 0.1.7 is installed in node_modules; registry authentication required the offline cache because the existing npm token was rejected. |
| Account balance | success | The prod call failed authentication, so the credentials were retried against dev; dev succeeded and is used for all remaining steps. |
| Identify an entity | success | Identified 2 entities; the highest-confidence entity is displayed and passed to directions. |
| Get directions | success | Directions are summarised as predicate attribute, option readiness/missing inputs, and resolved input bindings; no dataset or operation IDs are exposed on options. |
| Browse sources | success | Source search returned 50 result(s); the first three name/status/credentialMode tuples are shown. |
| Submit and wait for a query | success | Skipped 3 dataset_not_found option(s), submitted query q_d7a5384d-62e9-41ff-aca0-feae3c63eb81, and reached terminal status completed with 1 record(s). |
| Read profiles | success | The first profile is displayed using plain(); however, it is an error payload with entityType 'unknown' ("No people found"), not a normalized person profile. |

## Findings (6 dimensions evaluated)

| # | Dimension | Rating (1-5) | Severity | Artefact Reference | Finding | Recommended Change |
|---|-----------|--------------|----------|-------------------|---------|-------------------|
| 1 | documentation_clarity | 3 | high | AGENT_SETUP.md §Install / §Environment variables required; typescript-sdk.mdx §Prerequisites | AGENT_SETUP presents "npm install @mission_sciences/external-sdk" as a self-sufficient first step, but the only registry guidance is a pointer in typescript-sdk.mdx to "your onboarding instructions" — a third source this integration was not permitted to use. The configured CodeArtifact token returned 401 and the install succeeded only because the npm cache already contained 0.1.7; on a genuinely fresh machine the two files do not get an integrator to a working install. GW_ENVIRONMENT is also listed as "required" while the constructor silently defaults to prod, and these credentials were dev-scoped, so the documented default guaranteed a failed first call. | Add a "Registry authentication" section containing the exact scoped-registry/npmrc setup, a token-refresh command, and an `npm view @mission_sciences/external-sdk version` verification step, plus explicit offline/CI guidance. Reconcile the environment section with the constructor reference and show separate dev and prod examples, stating plainly that an unset environment means prod. |
| 2 | example_accuracy | 3 | high | typescript-sdk.mdx §Quick start; AGENT_SETUP.md §Core workflow (steps 4–7) | Several shapes matched exactly: option keys were ready/missingInputs/inputs/estimate/submit, and balance/cost fields existed. The end-to-end semantics did not match the "complete investigation journey" claim. The query returned status completed, recordCount 1, and cost.final 2, but profiles() yielded entityType "unknown" whose plain() was {error: "No people found for query \"elon musk\"", scrapedAt: ...}. Neither quick start warns that a completed query can contain a per-dataset error and therefore zero usable person records. Separately, AuthError was observed with HTTP 400 and code TOKEN_EXCHANGE_FAILED, although AGENT_SETUP categorises AuthError as 401/403. | Update both quick starts to treat "completed" as execution completion only: check plain().error on every profile, require entityType !== "unknown", and fail with the dataset error instead of printing success. Correct the AuthError row to include token-exchange HTTP 400 and add a short "completed can still contain errors" note before the profiles example. |
| 3 | error_message_quality | 4 | low | AGENT_SETUP.md §Recovering from dataset_not_found / §Error handling | The auth error is strong: it names the environment, explains invalid_client, and points to the environment/address options. The dataset failure exposes the machine-actionable code dataset_not_found, HTTP 404, and a requestId. However, its human message "dataset not found: gw-platform-datasets" is misleading — the dataset exists but is not externally queryable — and says nothing about advancing to the next binding. Three ready options were skipped in this run; only the documentation's exact instanceof/code pattern made that recoverable, not the message itself. | Change the message to "Dataset gw-platform-datasets is not externally queryable in environment 'dev'; advance to the next ready direction binding" and add structured hints such as retryable: false, advanceToNext: true, and environment. Preserve the existing code, status, and requestId fields. |
| 4 | auth_flow | 3 | high | AGENT_SETUP.md §Environment variables required / §Configuration reference; typescript-sdk.mdx §Constructor options | Token acquisition and renewal are automatic once the environment matches, but there is no environment preflight. With GW_ENVIRONMENT absent, the documented prod default sent dev credentials to prod and failed before a dev retry succeeded. An integrator must spend a failed authenticated call to discover the one required setting. The install path adds a second, unrelated token system: the CodeArtifact npm token was rejected, so API credentials were not the only credentials that had to be repaired. | Make environment an explicit required choice (or require GW_ENVIRONMENT with no silent prod default) and add a documented `await gw.verifyCredentials()` preflight that performs the token exchange and reports environment and expiry before any billed call. In the prerequisites, distinguish npm registry authentication from API client authentication and link both setup procedures. |
| 5 | timeout_guidance | 3 | medium | AGENT_SETUP.md §Core workflow step 6 / §Notes; typescript-sdk.mdx §Quick start | The 30-minute default is stated clearly in AGENT_SETUP, and typescript-sdk explicitly overrides it to 120_000 with a rationale. Those two official quick starts nevertheless disagree: AGENT_SETUP's main loop calls wait() with the 30-minute default, while the docs page recommends two minutes. This query reached completed in roughly 70 seconds; a 30-minute blind wait is inappropriate for an interactive or agent session, and 120 seconds leaves little headroom for slower datasets. | Standardise both quick starts on an explicit 120–300 second timeout and state the expected latency/trade-off. Show the timedOut branch in AGENT_SETUP's main loop, including resuming via gw.queries.lookup(id), and either lower the SDK default or require an explicit timeout for interactive examples. |
| 6 | overall_ease_of_use | 3 | high | AGENT_SETUP.md §Quick start; typescript-sdk.mdx §Quick start | The core abstraction is good: identify, directions, skip-and-advance submit, wait, and profiles are concise, and polling/pagination require no custom code. The session was nevertheless not turnkey. It required an offline npm workaround, an auth-environment retry, three dataset_not_found skips, and manual interpretation of an error record presented as a profile. The examples define success as a terminal SDK response, not as useful data, which is the wrong success criterion for a new integrator. | Publish one runnable preflight/quick-start that verifies registry access and credential environment, uses an explicit wait timeout, skips unqueryable datasets, validates that at least one non-error profile has entityType person, and exits non-zero when only error payloads are returned. Make the eval gate assert that data-level outcome rather than mere absence of thrown exceptions. |

## Comparison with previous run

| Dimension | Previous | Current | Delta |
|-----------|----------|---------|-------|
| documentation_clarity | 3 | 3 | 0 → |
| example_accuracy | 4 | 3 | -1 ↓ |
| error_message_quality | 3 | 4 | +1 ↑ |
| auth_flow | 3 | 3 | 0 → |
| timeout_guidance | 4 | 3 | -1 ↓ |
| overall_ease_of_use | 3 | 3 | 0 → |
