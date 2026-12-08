# General Wisdom External SDK

TypeScript SDK for the General Wisdom External API — wraps gw-external-api to handle credentials,
pacing, polling and paging, and presents the platform vocabulary to external integrators.

## Installation

```bash
npm install @mission_sciences/external-sdk
```

## Quick Start

```typescript
import { GeneralWisdom } from '@mission_sciences/external-sdk';

const gw = new GeneralWisdom({
  clientId: process.env.GW_CLIENT_ID,
  clientSecret: process.env.GW_CLIENT_SECRET,
  environment: 'dev',   // match the environment your credentials were issued for
  // Optional: override per-request timeout (default 30 s)
  requestTimeout: 30_000,
});

// Go from a name to a confirmed subject in a short script
const { entities } = await gw.subjects.identify('Elon Musk, CEO of Tesla, Inc.');
const directions = await gw.directions.forSubject(entities[0]);
const readyOption = directions.flatMap(d => d.options).find(o => o.ready);
const query = await readyOption.submit();
const result = await query.wait();
for await (const profile of result.profiles()) {
  console.log(profile.plain());
}
```

## Configuration

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `clientId` | `string` | — | Service-account client ID |
| `clientSecret` | `string` | — | Service-account client secret |
| `environment` | `'dev' \| 'prod'` | `'prod'` | Target platform environment |
| `address` | `string` | — | Override base URL (testing / proxies) |
| `retries` | `number` | `3` | Max retry attempts on 429 responses |
| `budget.perQuery` | `number` | — | Token spending limit per query |
| `requestTimeout` | `number` | `30_000` | Per-request timeout in milliseconds; throws `NetworkError` on expiry |
| `fetchImpl` | `typeof fetch` | `globalThis.fetch` | Custom `fetch` implementation for testing or proxied environments |

### Base URLs

| Environment | URL |
|-------------|-----|
| `prod` | `https://external.platform.generalwisdom.com` |
| `dev` | `https://external.dev.generalwisdom.com` |

## Documentation

Full documentation is available at [developer.platform.generalwisdom.com](https://developer.platform.generalwisdom.com/docs/getting-started/typescript-sdk).

### Quick reference

| Module | Method | Description |
|--------|--------|-------------|
| `gw.subjects` | `.identify(text)` | Resolve free text into platform entities (defaults to `createEntities: false`) |
| `gw.subjects` | `.build(entityType, options)` | Build a subject value object without a network call |
| `gw.directions` | `.forSubject(subject)` | Fetch available dataset directions for a resolved entity |
| `gw.directions` | `.forEntityType(type)` | Browse standard predicates for an entity type |
| `gw.queries` | `.submit(request)` | Submit an async dataset query directly |
| `gw.queries` | `.lookup(id)` | Resume a known query by ID |
| `gw.balance()` | | Read account token balance |
| `gw.usage(period)` | | Read token usage for a date range; returns `tokens`, `queryCount`, `requestCount` |
| `gw.price(request)` | | Estimate query cost without submitting |

### Core workflow

```
subjects.identify()          — resolve entity from free text
  └─▶ directions.forSubject() — discover available datasets
        └─▶ option.submit()   — run the query asynchronously
              └─▶ query.wait() — poll until complete
                    └─▶ result.profiles() — consume normalized records
```

### query.wait() timeout

`wait()` polls until a terminal status is reached or the timeout expires.
Default timeout is **30 minutes**. When the timeout fires, it returns:

```typescript
{ timedOut: true; lastStatus: QueryStatus | null; reservedTokens: number | null }
```

```typescript
const result = await query.wait({ timeout: 60_000 }); // 1-minute cap
if ('timedOut' in result) {
  console.log('Query still running:', result.lastStatus, 'tokens reserved:', result.reservedTokens);
} else {
  console.log('Done:', result.status);
}
```

### subjects.identify() — entity creation

By default `identify()` does **not** create new platform entities (`createEntities` defaults to
`false`). Pass `{ createEntities: true }` to opt in:

```typescript
// Read-only NER — does not create new entities (default)
const { entities } = await gw.subjects.identify('Acme Corp');

// Allow entity creation when no match is found
const { entities } = await gw.subjects.identify('Acme Corp', { createEntities: true });
```

### Error types

| Class | Trigger |
|-------|---------|
| `AuthError` | 401/403 — bad credentials or missing scope |
| `ValidationError` | 400 — invalid request; `.fields` has per-field detail |
| `AccessError` | 403 — dataset requires a grant; `.requirement` says what |
| `InsufficientBalanceError` | 402 — not enough tokens |
| `SpendingLimitError` | Client-side budget ceiling exceeded; `.queryId` present if query was already accepted |
| `ThrottledError` | 429 — still throttled after all retries |
| `NotFoundError` | 404 — entity or query not found |
| `ResultsTooLargeError` | 409 `results_too_large` — use the export endpoint for large result sets |
| `NetworkError` | Connection refused, DNS failure, or request timeout; `.code` is `REQUEST_TIMEOUT` or `NETWORK_ERROR` |
| `ApiError` | 5xx / unexpected error after retries |

### Agent setup prompt

See [AGENT_SETUP.md](./AGENT_SETUP.md) for a copyable prompt to paste into your AI agent to install and configure the SDK.

---

## Evaluation harness

The `eval/` directory contains an automated agent evaluation harness that measures whether the published SDK documentation is sufficient for an AI agent to implement a full integration unassisted.

```bash
# Obtain the e2e service account credentials (ghostdog-dev AWS profile required)
export GW_CLIENT_ID=$(aws --profile ghostdog-dev ssm get-parameter \
  --name "/gw/dev/external-api/service-accounts" --region us-east-1 \
  --query "Parameter.Value" --output text | \
  node -e "const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); console.log(Object.keys(d)[0])")
export GW_CLIENT_SECRET=$(aws --profile ghostdog-dev ssm get-parameter \
  --name "/gw/dev/external-api/service-accounts/e2e-test/client-secret" \
  --with-decryption --region us-east-1 --query "Parameter.Value" --output text)

# Run the evaluation (output → eval-output/)
npm run eval

# Preview the agent task prompt without running
npm run eval -- --dry-run

# Custom output directory and timeout
npm run eval -- --output /tmp/my-eval --timeout 900
```

The harness launches `opencode` (ergo-1.0 global) in a clean temp directory, instructs the agent to implement the SDK using only `AGENT_SETUP.md` and `docs/getting-started/typescript-sdk.mdx`, and collects the results into:

- `eval-output/eval-output.html` — 7 SDK-call sections + a 6-dimension critique
- `eval-output/eval-report.md` — structured findings table; consecutive runs add a delta comparison

See [`eval/README.md`](./eval/README.md) for full usage and troubleshooting.
