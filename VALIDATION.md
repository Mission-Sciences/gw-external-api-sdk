# Validation

Run these commands before every commit and push. All must exit 0.

## Local Validation Gate

```bash
npm install
npm run typecheck
npm test
npm run lint
npm run lint:md
```

## Integration Tests

Requires dev credentials from gw-test-data:

```bash
export GW_CLIENT_ID=<from gw-test-data>
export GW_CLIENT_SECRET=<from gw-test-data>
npm run test:integration
```

## Pact Tests

```bash
npm run test:pact
```
