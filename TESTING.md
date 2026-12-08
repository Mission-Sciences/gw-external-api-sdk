# Testing

## Unit Tests

```bash
npm test
```

Runs with Vitest. Tests are in `tests/` (excluding `tests/integration/` and `tests/pact/`).

## Pact Consumer Tests

```bash
npm run test:pact
```

Consumer contracts for gw-external-api. Contracts are written to `pact/pacts/`.

## Integration Tests

```bash
export GW_CLIENT_ID=<from gw-test-data>
export GW_CLIENT_SECRET=<from gw-test-data>
npm run test:integration
```

Runs the worked example in `tests/integration/` against the dev environment.

## Evaluation Harness

```bash
# Credentials — e2e service account from SSM (ghostdog-dev AWS profile)
export GW_CLIENT_ID=<Cognito app client ID from /gw/dev/external-api/service-accounts>
export GW_CLIENT_SECRET=<secret from /gw/dev/external-api/service-accounts/e2e-test/client-secret>

npm run eval
```

Launches an OpenCode agent (`ergo-1.0 global`) in a clean temp directory. The agent is given only `AGENT_SETUP.md` and `docs/getting-started/typescript-sdk.mdx` as permitted sources, implements the full core workflow, and writes a structured critique across 6 dimensions.

Output: `eval-output/eval-output.html` (7 SDK-call sections + critique) and `eval-output/eval-report.md` (findings table). See [`eval/README.md`](./eval/README.md) for the full credential retrieval command and all options.
