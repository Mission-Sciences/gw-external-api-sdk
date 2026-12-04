#!/usr/bin/env node
/**
 * contract-check.js — verify that src/generated/api.d.ts matches what
 * openapi-typescript would generate from the current OpenAPI spec.
 *
 * Exits non-zero when a mismatch is detected, blocking the release pipeline.
 * Exits 0 (gracefully) when the OpenAPI spec cannot be located — this happens
 * when gw-external-api is not checked out as a sibling of this repo (e.g. in
 * CI environments that check out only this repository).
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const GENERATED = join(import.meta.dirname, '../src/generated/api.d.ts');

if (!existsSync(GENERATED)) {
  console.log('No generated types found. Run npm run contract:generate first.');
  process.exit(0);
}

// Resolve the OpenAPI spec: try several candidate paths in order.
const candidates = [
  // Standard project layout: gw-external-api is a sibling of gw-external-api-sdk.
  join(import.meta.dirname, '../../../gw-external-api/openapi.yaml'),
  // Worktree layout: both repos are checked out under worktrees/<repo>/<branch>.
  join(import.meta.dirname, '../../../../gw-external-api/openapi.yaml'),
  // Package.json convention (kept for backwards compat with main checkout).
  join(import.meta.dirname, '../../gw-external-api/openapi.yaml'),
  // Explicit override via environment variable.
  ...(process.env['GW_EXTERNAL_API_OPENAPI']
    ? [resolve(process.env['GW_EXTERNAL_API_OPENAPI'])]
    : []),
];

const specPath = candidates.find(existsSync);

if (!specPath) {
  console.log(
    'contract:check SKIPPED — gw-external-api/openapi.yaml not found next to this checkout.',
  );
  console.log('Checked:', candidates.join(', '));
  console.log('Set GW_EXTERNAL_API_OPENAPI to override.');
  process.exit(0);
}

const committed = readFileSync(GENERATED, 'utf8');
let generated;
try {
  generated = execSync(`npx openapi-typescript "${specPath}" --silent`, {
    encoding: 'utf8',
  });
} catch (err) {
  console.error('contract:check failed — could not generate types:', err.message);
  process.exit(1);
}

if (committed.trim() !== generated.trim()) {
  console.error(
    'contract:check FAILED — generated types differ from committed src/generated/api.d.ts',
  );
  console.error('Run: npm run contract:generate');
  process.exit(1);
}

console.log('contract:check OK');
