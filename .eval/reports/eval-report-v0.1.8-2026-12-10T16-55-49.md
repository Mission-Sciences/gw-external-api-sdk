# SDK Evaluation Report

**Run ID**: 49ce0f88-62d7-48c1-ad4d-af20c56694d4
**Timestamp**: 2026-12-10T16:55:49.532Z
**SDK version**: 0.1.8
**Model**: amazon-bedrock/global.amazon.ergo-1.0
**Duration**: 60s
**Agent completed**: ⚠️ timed out

## SDK Calls (7 recorded)

| Operation | Status | Note |
|-----------|--------|------|
| Install the SDK | success | SDK installed successfully from the project-scoped registry in .npmrc. |
| Account balance | error | balance() failed: Token exchange failed (400) [env: prod]: {"error":"invalid_client"}. Credentials are environment-scoped. If these credentials were issued for 'dev', set environment: 'dev'. |
| Identify an entity | error | identify() failed: Token exchange failed (400) [env: prod]: {"error":"invalid_client"}. Credentials are environment-scoped. If these credentials were issued for 'dev', set environment: 'dev'. |
| Get directions | error | directions.forSubject() failed: No entity available from step 3 |
| Browse sources | error | sources.search() failed: Token exchange failed (400) [env: prod]: {"error":"invalid_client"}. Credentials are environment-scoped. If these credentials were issued for 'dev', set environment: 'dev'. |
| Submit and wait for a query | error | Query step failed: No directions available from step 4 |
| Read profiles | error | profiles() failed: No completed query result available from step 6 |

## Findings (0 dimensions evaluated)

| # | Dimension | Rating (1-5) | Severity | Artefact Reference | Finding | Recommended Change |
|---|-----------|--------------|----------|-------------------|---------|-------------------|
