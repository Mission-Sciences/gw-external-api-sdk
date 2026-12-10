/** Profile type definitions. */

export interface AttributeValue {
  value: unknown;
  sourceDataset: string;
  sourceQuery: string;
}

export interface NormalizedProfile {
  gwId?: string;
  entityType: string;
  attributes: Record<string, AttributeValue[]>;
  valuesOf(attribute: string): AttributeValue[];
  plain(): Record<string, unknown>;
  /**
   * Returns `true` when this profile represents a platform error envelope —
   * a record the API returned with `billing_eligible: false` and an `error`
   * field. Error envelopes indicate the query matched no billable data (e.g.
   * the requested county is not supported). They are still yielded by
   * `profiles()` so callers can inspect the `error` and `error_class` fields
   * for diagnostics, but they should not be counted as substantive results.
   *
   * @example
   * ```typescript
   * for await (const profile of result.profiles()) {
   *   if (profile.isErrorEnvelope()) continue; // skip non-billable error records
   *   // process real data...
   * }
   * ```
   */
  isErrorEnvelope(): boolean;
}
