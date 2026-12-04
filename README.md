# gw-external-api-sdk

TypeScript SDK for the General Wisdom External API — wraps gw-external-api to handle credentials,
pacing, polling and paging, and presents the platform vocabulary to external integrators.

## Installation

```bash
npm install @general-wisdom/external-api-sdk
```

## Quick Start

```typescript
import { GeneralWisdom } from '@general-wisdom/external-api-sdk';

const gw = new GeneralWisdom({
  clientId: process.env.GW_CLIENT_ID,
  clientSecret: process.env.GW_CLIENT_SECRET,
});

// Go from a name to a confirmed subject in a short script
const { entities } = await gw.subjects.identify('Sean Lane, CEO of Blacklight');
const directions = await gw.directions.forSubject(entities[0]);
const readyOption = directions.flatMap(d => d.options).find(o => o.ready);
const query = await readyOption.submit();
const result = await query.wait();
for await (const profile of result.profiles()) {
  console.log(profile.plain());
}
```

## Documentation

See [specs/063-external-api-sdk/spec.md](specs/063-external-api-sdk/spec.md) for the full specification.
