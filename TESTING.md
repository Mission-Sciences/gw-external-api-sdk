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
