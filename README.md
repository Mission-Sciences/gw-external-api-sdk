# gw-external-api-sdk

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

See [specs/063-external-api-sdk/spec.md](specs/063-external-api-sdk/spec.md) for the full specification.
