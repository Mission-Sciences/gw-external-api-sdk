#!/usr/bin/env node
/**
 * contract-check.js — verify that src/generated/api.d.ts matches what
 * openapi-typescript would generate from the current OpenAPI spec.
 *
 * Exits non-zero when a mismatch is detected, blocking the release pipeline.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const GENERATED = join(import.meta.dirname, '../src/generated/api.d.ts');

if (!existsSync(GENERATED)) {
  console.log('No generated types found. Run npm run contract:generate first.');
  process.exit(0);
}

const committed = readFileSync(GENERATED, 'utf8');
let generated;
try {
  generated = execSync('npx openapi-typescript ../../gw-external-api/openapi.yaml --silent', {
    encoding: 'utf8',
  });
} catch (err) {
  console.error('contract:check failed — could not generate types:', err.message);
  process.exit(1);
}

if (committed.trim() !== generated.trim()) {
  console.error('contract:check FAILED — generated types differ from committed src/generated/api.d.ts');
  console.error('Run: npm run contract:generate');
  process.exit(1);
}

console.log('contract:check OK');
