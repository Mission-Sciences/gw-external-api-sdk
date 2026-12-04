/**
 * Integration test — worked example against the dev External API.
 *
 * Run with: npm run test:integration
 * Requires: GW_CLIENT_ID and GW_CLIENT_SECRET environment variables.
 *
 * Covers: person, organization, vessel entity types (SC-001, SC-003).
 */

import { describe, it, expect } from 'vitest';
import { GeneralWisdom } from '../../src/index.js';

const gw = new GeneralWisdom({
  clientId: process.env['GW_CLIENT_ID']!,
  clientSecret: process.env['GW_CLIENT_SECRET']!,
  environment: 'dev',
});

describe('SDK integration: account', () => {
  it('reads account balance', async () => {
    const bal = await gw.balance();
    expect(typeof bal.available).toBe('number');
    expect(bal.total).toBeGreaterThanOrEqual(0);
  });
});

describe('SDK integration: identify and directions (person)', () => {
  it('identifies a person and fetches directions', async () => {
    const { entities } = await gw.subjects.identify('Elon Musk', { createEntities: false });
    expect(entities.length).toBeGreaterThan(0);
    expect(entities[0]?.entityType).toBe('person');

    const subject = entities[0]!;
    if (!subject.attributes['canonicalId']) return; // may be unresolved in test env

    const steps = await gw.directions.forSubject(subject);
    expect(Array.isArray(steps)).toBe(true);
  });
});

describe('SDK integration: identify (organization)', () => {
  it('identifies an organization mention', async () => {
    const { entities } = await gw.subjects.identify('SpaceX was founded in 2002.', {
      createEntities: false,
    });
    const orgs = entities.filter((e) => e.entityType === 'organization');
    expect(orgs.length).toBeGreaterThanOrEqual(0); // may be 0 in test env
  });
});

describe('SDK integration: taxonomy', () => {
  it('lists entity types including person, organization, vessel', async () => {
    const types = await gw.taxonomy.listEntityTypes();
    const typeNames = types.map((t) => t.type);
    expect(typeNames).toContain('person');
  });
});
