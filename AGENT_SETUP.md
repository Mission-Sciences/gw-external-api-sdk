# General Wisdom External SDK — Agent Setup Prompt

> Copy and paste the block below into your agent to install, configure, and use the `@mission_sciences/external-sdk`.

> **This document is validated automatically.** The `eval/` harness in this repository runs an AI agent against exactly this file (plus `docs/getting-started/typescript-sdk.mdx`) and produces a structured critique. Run `npm run eval` from the repository root to generate a fresh evaluation report.

---

```
Set up the @mission_sciences/external-sdk in this project.

## Install

npm install @mission_sciences/external-sdk

## Environment variables required

GW_CLIENT_ID     — your service-account client ID
GW_CLIENT_SECRET — your service-account client secret

Both credentials are issued from the General Wisdom platform and are **environment-scoped** —
dev credentials only work against dev, prod credentials only work against prod. They must
never appear in browser bundles, client-side code, or logs. The SDK enforces server-side-only
use and will throw at construction time if it detects a browser environment.
Use a backend proxy to surface data to a frontend.

## Instantiate (TypeScript / Node)

import { GeneralWisdom, NotFoundError } from '@mission_sciences/external-sdk';

const gw = new GeneralWisdom({
  clientId: process.env.GW_CLIENT_ID!,
  clientSecret: process.env.GW_CLIENT_SECRET!,
  environment: (process.env.GW_ENVIRONMENT ?? 'prod') as 'prod' | 'dev', // default: 'prod'
  // retries: 3 (default) — automatic back-off on 429s
  // budget: { perQuery: 500 } — optional per-query token ceiling
});

## Core workflow: identify → directions → query → results

// 1. Resolve free text into platform entities
const { entities, subject } = await gw.subjects.identify('Elon Musk, CEO of Tesla');
// entities — all resolved entities, ranked by confidence
// subject  — highest-confidence entity (convenience)

// 2. Browse available sources by entity type (optional discovery step)
const sources = await gw.sources.search({ entityType: 'person' });
// sources — array of source objects; each has:
//   source.name           — human-readable dataset name (e.g. 'People Data Labs')
//   source.status         — 'active' | 'inactive'
//   source.credentialMode — 'platform' | 'customer' | 'none'

// 3. Fetch available dataset directions for the resolved entity
const steps = await gw.directions.forSubject(entities[0]);
// steps         — array of DirectionStep, one per predicate attribute
// step.attribute — predicate name (e.g. HAS_EMAIL, HAS_EMPLOYER)
// step.options  — array of DirectionOption; each option exposes ONLY:
//   option.ready          — boolean: all required inputs are resolved
//   option.missingInputs  — string[]: which inputs are still missing
//   option.inputs         — Record<string,unknown>: resolved parameter values
//   option.estimate()     — async: returns { estimatedTokens, reservedTokens }
//   option.submit()       — async: submits query; throws NotFoundError with
//                           code 'dataset_not_found' if the dataset is not queryable
// No dataset ID, operation ID, or provider metadata is exposed on the option object.

// 4. Find a ready option, skip any that return dataset_not_found
let query;
for (const option of steps.flatMap(s => s.options)) {
  if (!option.ready) continue;
  try {
    const { estimatedTokens } = await option.estimate();
    console.log(`Estimated cost: ${estimatedTokens} tokens`);
    query = await option.submit();
    break;
  } catch (err) {
    if (err instanceof NotFoundError && err.code === 'dataset_not_found') {
      continue; // This dataset is not externally queryable — advance to the next
    }
    throw err;
  }
}
if (!query) throw new Error('No dataset was queryable for this subject');

// 5. Submit has already fired inside the loop — query is the result

// 6. Poll until terminal; use 120 s for interactive sessions (raise for large datasets)
const result = await query.wait({ timeout: 120_000 });
if ('timedOut' in result) {
  // result.lastStatus    — last observed status before timeout
  // result.reservedTokens — tokens still reserved; call /v1/queries/{id} to track
  // Resume by id: const q2 = await gw.queries.lookup(result.queryId); await q2.wait(...)
  throw new Error(`Query timed out (last status: ${result.lastStatus})`);
}

// result.status       — 'completed' | 'failed' | 'expired' | 'partial'
// result.cost.final   — tokens actually consumed
// result.recordCount  — total records returned

// 6. Consume results as normalized profiles
for await (const profile of result.profiles()) {
  if (profile.isErrorEnvelope()) {
    // Platform returned an error envelope: billing_eligible:false, no real data.
    // The query was still marked completed and may have billed tokens (platform bug).
    // Inspect profile.plain() for error/error_class if diagnostics are needed.
    continue;
  }
  console.log(profile.plain()); // flat key→value object
  // profile.valuesOf('email') — multi-source attribute values
  // profile.gwId              — platform entity ID
  // profile.entityType        — e.g. 'person', 'organization'
}

// Or as raw records if you need the unprocessed API shape:
for await (const record of result.rawRecords()) {
  console.log(record);
}

## Build a subject manually (no network call)

const subject = gw.subjects.build('person', {
  attributes: { gwId: 'gw:person:abc123', name: 'Jane Smith' },
});
// Can be passed directly to gw.directions.forSubject()

## Browse directions without a resolved entity

const steps = await gw.directions.forEntityType('organization');
// Calls GET /v1/directions?entityType=organization — returns live platform direction
// templates with real dataset bindings. Falls back to a static predicate list when
// the endpoint is unreachable. Options will only have ready:true once a canonicalId
// is substituted via forSubject().

## Submit a query directly (skip directions)

const query = await gw.queries.submit({
  datasetId: 'ds-companies-house',
  operationId: 'search_by_name',
  parameters: { name: 'Acme Ltd', jurisdiction: 'GB' },
  maxRecords: 50,
});
const result = await query.wait({ timeout: 120_000 }); // 2 min; raise for large datasets

## Resume a known query by ID

const query = await gw.queries.lookup('qry_abc123');
const result = await query.wait({ timeout: 120_000 });

## Account management

const { available, reserved, total } = await gw.balance();
const { tokens, queryCount, requestCount } = await gw.usage({
  from: new Date('2026-01-01'),
  to:   new Date('2026-12-31'),
});

## Estimate cost without submitting

const { estimatedTokens } = await gw.price({
  datasetId: 'ds-companies-house',
  operationId: 'search_by_name',
  parameters: { name: 'Acme Ltd' },
});

## Error handling

import {
  AuthError,           // 401/403 — bad credentials or missing scope
  ValidationError,     // 400     — invalid request; .fields has per-field detail
  AccessError,         // 403     — dataset requires a grant or ToS acceptance
  InsufficientBalanceError, // 402 — not enough tokens
  SpendingLimitError,  // client-side — budget ceiling exceeded; .queryId set if reserved
  ThrottledError,      // 429     — still throttled after all retries
  NotFoundError,       // 404     — entity or query not found
  NetworkError,        // fetch timeout or connection failure; .code is 'REQUEST_TIMEOUT' or 'NETWORK_ERROR'
  ResultsTooLargeError,// 409     — inline results too large; use POST /v1/queries/{id}/export instead
  ApiError,            // 5xx / unexpected
} from '@mission_sciences/external-sdk';

try {
  const query = await option.submit({ budget: { perQuery: 100 } });
  const result = await query.wait();
} catch (err) {
  if (err instanceof SpendingLimitError) {
    // Budget ceiling exceeded. The estimate ran before the submission call,
    // so if err.queryId is undefined, no tokens were reserved. If err.queryId
    // is set, the submission went through and the reserved tokens are tracked
    // under that query ID — poll GET /v1/queries/{id} to confirm.
  } else if (err instanceof InsufficientBalanceError) {
    // API rejected — top up the account
  } else if (err instanceof AuthError) {
    // Check GW_CLIENT_ID / GW_CLIENT_SECRET
  } else if (err instanceof ValidationError) {
    console.error(err.fields); // [{ field, code, message }]
  } else if (err instanceof AccessError) {
    console.error(err.requirement); // what grant is needed
  }
}

## Recovering from dataset_not_found

When option.submit() throws NotFoundError with code === 'dataset_not_found', the dataset
is not externally queryable in the current environment. Advance to the next ready binding
and do not treat this as a terminal failure:

for (const option of steps.flatMap(s => s.options)) {
  if (!option.ready) continue;
  try {
    return await option.submit();
  } catch (err) {
    if (err instanceof NotFoundError && err.code === 'dataset_not_found') {
      continue;
    }
    throw err;
  }
}
throw new Error('No dataset was queryable');

## Configuration reference

GeneralWisdomOptions {
  clientId:        string            // required
  clientSecret:    string            // required
  environment?:    'prod' | 'dev'   // default 'prod'
                               // IMPORTANT: credentials are environment-scoped.
                               // A credential issued for 'dev' will return invalid_client on 'prod'.
                               // If authentication fails, verify this matches the environment your
                               // credentials were issued for.
  address?:        string            // override base URL (testing / local)
  retries?:        number            // default 3; automatic back-off on 429
  requestTimeout?: number            // per-request timeout in ms (default 30 000)
  fetchImpl?:      typeof fetch      // custom fetch for logging, proxying, or cancellation
  budget?: {
    perQuery?: number                // token ceiling applied to every option.submit()
  }
}

## Notes

- Token renewal and rate-limit back-off are automatic — no manual auth calls needed.
- gw.queries.submit() uses an idempotency key (UUID) by default; pass
  options.idempotencyKey to control it for safe retries.
- query.wait() polls at the interval the API suggests (pollAfterSeconds).
  Default timeout is 30 min; use { timeout: 120_000 } for interactive sessions.
  Raise it for large datasets. When it times out, resume by ID with gw.queries.lookup(id).
- When wait() times out it returns { timedOut: true, lastStatus, reservedTokens }
  so you can record the state and resume with gw.queries.lookup(id).
- result.profiles() and result.rawRecords() follow pagination automatically —
  consume each iterable at most once.
- profile.isErrorEnvelope() returns true when a record carries billing_eligible:false
  and an error field. These are platform error objects that the API may still count as
  billable records (platform-layer bug). They are yielded by profiles() so callers can
  inspect the error/error_class fields; skip them with `if (profile.isErrorEnvelope()) continue`.
- subjects.identify() defaults to createEntities: false — entity creation is opt-in
  via { createEntities: true }.
- If result.files() is used, it always yields nothing; the External API does not
  expose a files endpoint. Use POST /v1/queries/{id}/export for download URLs.
- The SDK targets Node 20+. It is ESM-first with a CJS build also included.
```
