# SDK Evaluation Report

**Run ID**: 5ad9e706-9dac-4133-9aeb-245c53b3b697
**Timestamp**: 2026-12-10T15:16:12.266Z
**SDK version**: 0.1.7
**Model**: amazon-bedrock/global.amazon.ergo-1.0
**Duration**: 300s
**Agent completed**: ⚠️ timed out

## SDK Calls (7 recorded)

| Operation | Status | Note |
|-----------|--------|------|
| Install the SDK | success | SDK 0.1.7 installed; the only deviation was an offline-cache fallback caused by an expired registry token. |
| Account balance | success | Balance retrieved successfully with environment set to dev. |
| Identify an entity | success | Identify resolved 2 entities; the top-ranked entity is shown. |
| Get directions | success | Directions returned 69 predicates with 207 bindings (205 ready). |
| Browse sources | success | Source search returned 50 datasets; the first three are shown. |
| Submit and wait for a query | success | Query q_266c68bf-42cb-4961-afef-71981f604884 reached completed with 1 records after 3 dataset_not_found skip(s). |
| Read profiles | success | First normalized profile retrieved from the query result. |

## Findings (6 dimensions evaluated)

| # | Dimension | Rating (1-5) | Severity | Artefact Reference | Finding | Recommended Change |
|---|-----------|--------------|----------|-------------------|---------|-------------------|
| 1 | documentation_clarity | 3 | high | AGENT_SETUP.md §Install and §Environment variables required; typescript-sdk.mdx §Prerequisites | The SDK workflow itself is documented well enough to execute, but the setup path is not self-sufficient. Neither file explains how to authenticate to the sdk-packages CodeArtifact registry or refresh an expired token; typescript-sdk.mdx punts to "onboarding instructions" that the integrator is not given. AGENT_SETUP.md also defaults environment to prod while stating credentials are environment-scoped, without telling the integrator how to discover which environment their credentials belong to. In this run the registry token was expired and the documented default would have sent dev credentials to prod; I needed an offline npm cache and knowledge outside both files to get to the first authenticated call. | Add a copy-pasteable "First 10 minutes" block to both files: the exact CodeArtifact login/token-refresh commands (domain, owner, region, registry URL), a check that the token is unexpired, and an explicit environment-selection step. Make the credential handoff include the environment string and make the constructor error name the environment it tried and the alternative to try. |
| 2 | example_accuracy | 4 | low | typescript-sdk.mdx §Quick start; AGENT_SETUP.md §Core workflow: identify → directions → query → results | The examples match observed behaviour: identify() returned entities, forSubject(entities[0]) produced ready options, estimate()/submit() threw NotFoundError with code dataset_not_found for three bindings, the loop advanced and the fourth completed, wait() returned status/cost/recordCount, and profiles().plain() worked. The material omission is result quality. The first queryable binding completed with recordCount 1, but plain() was {"error":"No people found for query \"elon musk\""} — a dead-end payload. Both quick starts present the first successful submit as the finish line, so the documented happy path can end in a no-data record. | Add a result-validation step to both quick starts: after wait(), inspect the first profile for dataset-level error/no-data payloads and show a hasUsableProfile() check that continues to the next ready binding when the payload is empty. At minimum, add an explicit warning that recordCount &gt; 0 does not guarantee a useful profile. |
| 3 | error_message_quality | 3 | medium | AGENT_SETUP.md §Error handling and §Recovering from dataset_not_found | The typed error contract works: instanceof NotFoundError and code === "dataset_not_found" were sufficient to drive the skip loop. The actual message, however, was "dataset not found: gw-platform-datasets". That reads like the caller requested a bad dataset, not that a platform binding is not externally queryable, and it names an internal dataset that is deliberately not exposed on direction options. An integrator without the dedicated recovery section would reasonably treat this 404 as terminal. | Change the message to state the condition and remediation, for example: "dataset gw-platform-datasets is not externally queryable in environment 'dev'; advance to the next ready direction binding". Include datasetId, environment, and retryable: false on the error object so the recovery loop does not depend on prose documentation. |
| 4 | auth_flow | 2 | high | AGENT_SETUP.md §Environment variables required; typescript-sdk.mdx §Prerequisites | Auth is the largest source of friction. Credentials come from a GW contact, registry access is a separate CodeArtifact onboarding step, and the environment is an undocumented property of that handoff. Here the registry token expired during the session and could not be refreshed because the current role is denied codeartifact:GetAuthorizationToken; installation only succeeded because this machine already had the tarball cached. An external integrator with no cache and an expired token cannot complete step 1, let alone the first authenticated call. | Ship a preflight command such as npx @mission_sciences/external-sdk doctor and make it the first quick-start step. It should validate registry reachability and token expiry, print the exact CodeArtifact login command, verify GW_CLIENT_ID/GW_CLIENT_SECRET without printing them, test dev and prod, and emit a ready-to-paste constructor using the environment that authenticated. |
| 5 | timeout_guidance | 3 | medium | AGENT_SETUP.md §Quick start step 6 and §Notes; typescript-sdk.mdx §Quick start | The 30-minute default is stated in AGENT_SETUP.md, but the primary developer-docs quick start overrides it to 120_000 without explaining the discrepancy or giving a selection rule. Thirty silent minutes is a poor interactive first-run default: a new integrator cannot tell whether a query is progressing or wedged. My query completed in 164 ms, so the timeout path was not exercised; the docs describe the timedOut shape but leave the integrator to assemble the resume flow. | Use one recommended first-run timeout in both files (for example 120_000 ms), state when to raise it for large datasets, and add an optional onPoll/progress callback so callers can see status changes. Document one canonical resume snippet that uses query.id with gw.queries.lookup() and show the timedOut handling in both quick starts, not only in notes. |
| 6 | overall_ease_of_use | 3 | medium | typescript-sdk.mdx §Quick start; AGENT_SETUP.md §Quick start | Once connectivity and credentials were correct, the SDK was genuinely easy: all seven steps succeeded, the skip-and-advance loop was about ten lines, three dataset_not_found failures were recoverable without special infrastructure, and token handling, polling, and pagination stayed out of the integration code. The score is held down by everything before line one — expired registry auth, no environment discovery, and a first-success query that returned a no-data profile while still looking successful. | Publish a single copy-paste quickstart.mjs in the package and link it from both docs. It should load the three GW_* variables, fail fast with the missing variable name, run balance → identify → directions → skip/submit/wait → profiles, reject error/no-data profiles as a non-zero exit, and run in CI against the dev tenant so the documented happy path is continuously proven. |

## Comparison with previous run

| Dimension | Previous | Current | Delta |
|-----------|----------|---------|-------|
| documentation_clarity | 3 | 3 | 0 → |
| example_accuracy | 3 | 4 | +1 ↑ |
| error_message_quality | 4 | 3 | -1 ↓ |
| auth_flow | 3 | 2 | -1 ↓ |
| timeout_guidance | 3 | 3 | 0 → |
| overall_ease_of_use | 3 | 3 | 0 → |
