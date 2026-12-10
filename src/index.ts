/**
 * @mission_sciences/external-sdk
 *
 * TypeScript SDK for the General Wisdom External API.
 * Wraps gw-external-api to handle credentials, pacing, polling and paging.
 *
 * @example
 * ```typescript
 * import { GeneralWisdom } from '@mission_sciences/external-sdk';
 *
 * const gw = new GeneralWisdom({
 *   clientId: process.env.GW_CLIENT_ID!,
 *   clientSecret: process.env.GW_CLIENT_SECRET!,
 * });
 *
 * const { entities } = await gw.subjects.identify('Elon Musk, CEO of Tesla, Inc.');
 * const directions = await gw.directions.forSubject(entities[0]!);
 * const ready = directions.flatMap(d => d.options).find(o => o.ready);
 * if (ready) {
 *   const query = await ready.submit();
 *   const result = await query.wait();
 *   for await (const profile of result.profiles()) {
 *     console.log(profile.plain());
 *   }
 * }
 * ```
 */

export { GeneralWisdom } from './client/general-wisdom.js';
export type { GeneralWisdomOptions } from './client/general-wisdom.js';
export * from './errors/index.js';
export type * from './types/index.js';
export type { TaxonomyModule, EntityTypeSummary, AttributeSummary, RelationshipSummary } from './modules/taxonomy.js';
export type { SubjectsModule } from './modules/subjects.js';
export { normalizeSubjectDescription } from './lib/normalize.js';
export type { DirectionsModule } from './modules/directions.js';
export type { QueriesModule } from './modules/queries.js';
export type { SourcesModule } from './modules/sources.js';
export { CONTRACT_VERSION } from './generated/contract-version.js';
