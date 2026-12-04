/**
 * @general-wisdom/external-api-sdk
 *
 * TypeScript SDK for the General Wisdom External API.
 * Wraps gw-external-api to handle credentials, pacing, polling and paging.
 *
 * @example
 * ```typescript
 * import { GeneralWisdom } from '@general-wisdom/external-api-sdk';
 *
 * const gw = new GeneralWisdom({
 *   clientId: process.env.GW_CLIENT_ID!,
 *   clientSecret: process.env.GW_CLIENT_SECRET!,
 * });
 *
 * const { entities } = await gw.subjects.identify('Sean Lane, CEO of Blacklight');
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
