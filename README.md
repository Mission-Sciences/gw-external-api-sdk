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

## Documentation

Full documentation is available at [developer.platform.generalwisdom.com](https://developer.platform.generalwisdom.com/docs/getting-started/typescript-sdk).

### Quick reference

| Module | Method | Description |
|--------|--------|-------------|
| `gw.subjects` | `.identify(text)` | Resolve free text into platform entities |
| `gw.subjects` | `.build(entityType, options)` | Build a subject value object without a network call |
| `gw.directions` | `.forSubject(subject)` | Fetch available dataset directions for a resolved entity |
| `gw.directions` | `.forEntityType(type)` | Browse standard predicates for an entity type |
| `gw.queries` | `.submit(request)` | Submit an async dataset query directly |
| `gw.queries` | `.lookup(id)` | Resume a known query by ID |
| `gw.balance()` | | Read account token balance |
| `gw.usage(period)` | | Read token usage for a date range |
| `gw.price(request)` | | Estimate query cost without submitting |

### Core workflow

```
subjects.identify()          — resolve entity from free text
  └─▶ directions.forSubject() — discover available datasets
        └─▶ option.submit()   — run the query asynchronously
              └─▶ query.wait() — poll until complete
                    └─▶ result.profiles() — consume normalized records
```

### Error types

| Class | Trigger |
|-------|---------|
| `AuthError` | 401/403 — bad credentials or missing scope |
| `ValidationError` | 400 — invalid request; `.fields` has per-field detail |
| `AccessError` | 403 — dataset requires a grant; `.requirement` says what |
| `InsufficientBalanceError` | 402 — not enough tokens |
| `SpendingLimitError` | Client-side budget ceiling exceeded before submission |
| `ThrottledError` | 429 — still throttled after all retries |
| `NotFoundError` | 404 — entity or query not found |
| `ApiError` | 5xx / unexpected error after retries |

### Agent setup prompt

See [AGENT_SETUP.md](./AGENT_SETUP.md) for a copyable prompt to paste into your AI agent to install and configure the SDK.
