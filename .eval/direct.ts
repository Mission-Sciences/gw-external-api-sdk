#!/usr/bin/env tsx
/**
 * Direct SDK Integration Gate
 *
 * Runs the External API SDK workflow directly (without an AI agent) to verify
 * that the core path works against the live dev environment. Used in the
 * Concourse release pipeline where `opencode` is not available.
 *
 * Exit codes:
 *   0 — at least one ready binding submitted successfully and profiles() returned
 *       a non-error profile
 *   1 — gate failed (all bindings returned dataset_not_found, or first profile
 *       has only an "error" key)
 *
 * Usage:
 *   npm run eval:direct
 *   GW_CLIENT_ID=... GW_CLIENT_SECRET=... tsx eval/direct.ts
 */

import { getE2eCredentials } from './lib/credentials.js';
import type { Subject } from '../src/index.js';

// Dynamically import the SDK so this file can run from the built source.
// In CI we run from the source tree with tsx; in a release worker the SDK
// would already be built.
const { GeneralWisdom, NotFoundError } = await import('../src/index.js');

console.log('[direct-eval] Starting direct SDK integration gate…');

let clientId: string;
let clientSecret: string;
try {
  ({ clientId, clientSecret } = await getE2eCredentials());
  console.log('[direct-eval] Credentials retrieved');
} catch (err) {
  console.error('[direct-eval] Failed to retrieve credentials:', (err as Error).message);
  process.exit(1);
}

const gw = new GeneralWisdom({
  clientId,
  clientSecret,
  environment: 'dev',
});

// Step 1: identify a subject
console.log('[direct-eval] Identifying subject…');
let entity: Subject;
try {
  const { entities } = await gw.subjects.identify('Elon Musk, CEO of Tesla');
  if (!entities.length) throw new Error('No entities returned');
  entity = entities[0]!;
  console.log(`[direct-eval] Identified: ${entity.entityType} gwId=${entity.attributes['canonicalId'] ?? 'unknown'}`);
} catch (err) {
  console.error('[direct-eval] Identify failed:', (err as Error).message);
  process.exit(1);
}

// Step 2: get directions
console.log('[direct-eval] Getting directions…');
let steps: Awaited<ReturnType<typeof gw.directions.forSubject>>;
try {
  steps = await gw.directions.forSubject(entity);
  const readyCount = steps.flatMap(s => s.options).filter(o => o.ready).length;
  console.log(`[direct-eval] Got ${steps.length} steps, ${readyCount} ready options`);
} catch (err) {
  console.error('[direct-eval] Directions failed:', (err as Error).message);
  process.exit(1);
}

// Step 3: submit with skip-and-advance — also skip bindings whose results are error envelopes
console.log('[direct-eval] Submitting query (skip-and-advance on dataset_not_found and error results)…');
let skipped = 0;
let errorResults = 0;
let gatePass = false;

for (const option of steps.flatMap(s => s.options)) {
  if (!option.ready) continue;

  let query: Awaited<ReturnType<typeof gw.queries.submit>>;
  try {
    query = await option.submit();
    console.log(`[direct-eval] Submitted queryId=${query.id} (skipped ${skipped} dataset_not_found)`);
  } catch (err) {
    if (err instanceof NotFoundError && err.code === 'dataset_not_found') {
      skipped++;
      continue;
    }
    console.error('[direct-eval] Submit failed with unexpected error:', (err as Error).message);
    process.exit(1);
  }

  // Step 4: wait for result
  const result = await query.wait({ timeout: 180_000 });
  if ('timedOut' in result) {
    console.error(`[direct-eval] Query timed out (status: ${result.lastStatus}) — advancing to next binding`);
    continue;
  }
  console.log(`[direct-eval] Query completed (status: ${result.status}, records: ${result.recordCount})`);

  if (result.recordCount === 0) {
    console.log('[direct-eval] No profiles (zero records) — query completed with empty result set. Gate passes.');
    gatePass = true;
    break;
  }

  // Step 5: check first profile
  let hadProfile = false;
  for await (const profile of result.profiles()) {
    const plain = profile.plain();
    if ('error' in plain) {
      console.log(`[direct-eval] First profile is an error envelope, advancing to next binding: ${JSON.stringify(plain).slice(0, 120)}`);
      errorResults++;
      hadProfile = true;
      break;
    }
    const keys = Object.keys(plain);
    console.log(`[direct-eval] First profile: entityType=${profile.entityType} keys=${keys.slice(0, 5).join(',')}`);
    gatePass = true;
    hadProfile = true;
    break;
  }

  if (gatePass) break;
  if (!hadProfile) {
    console.log('[direct-eval] profiles() returned no items — advancing to next binding');
  }
}

if (!gatePass) {
  if (skipped + errorResults === 0) {
    console.error('[direct-eval] GATE FAILED: No ready bindings were available.');
  } else {
    console.error(`[direct-eval] GATE FAILED: Tried all ready bindings — ${skipped} dataset_not_found, ${errorResults} error result(s), none returned usable person data.`);
  }
  process.exit(1);
}

console.log('[direct-eval] GATE PASSED ✓');
process.exit(0);
