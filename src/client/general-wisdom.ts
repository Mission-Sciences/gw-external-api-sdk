/**
 * GeneralWisdom — the main SDK client.
 *
 * Instantiate once with service-account credentials. All SDK methods are
 * accessible via this instance. Token renewal and rate-limit handling are
 * automatic.
 */

import type { DirectionsModule } from '../modules/directions.js';
import type { QueriesModule } from '../modules/queries.js';
import type { SourcesModule } from '../modules/sources.js';
import type { SubjectsModule } from '../modules/subjects.js';
import type { TaxonomyModule } from '../modules/taxonomy.js';

export interface GeneralWisdomOptions {
  /** Service-account client ID. */
  clientId: string;
  /** Service-account client secret. MUST NOT appear in logs or error output. */
  clientSecret: string;
  /**
   * Platform environment.
   * @default 'prod'
   */
  environment?: 'dev' | 'prod';
  /**
   * Override the API base URL for testing.
   * Takes precedence over `environment`.
   */
  address?: string;
  /**
   * Maximum number of retries on rate-limit (429) responses.
   * @default 3
   */
  retries?: number;
  /**
   * Optional spending limit per query submission (in tokens).
   * A submission that would reserve more than this amount is refused before
   * it reaches the API.
   */
  budget?: {
    perQuery?: number;
  };
}

/** Placeholder for the full GeneralWisdom client. */
export class GeneralWisdom {
  readonly subjects!: SubjectsModule;
  readonly directions!: DirectionsModule;
  readonly queries!: QueriesModule;
  readonly sources!: SourcesModule;
  readonly taxonomy!: TaxonomyModule;

  constructor(_options: GeneralWisdomOptions) {
    // Detect browser environment and refuse startup.
    if (typeof (globalThis as Record<string, unknown>)['window'] !== 'undefined') {
      throw new Error(
        'GeneralWisdom SDK is for server-side use only. ' +
          'It cannot be used in a browser because it handles service-account credentials. ' +
          'Use a backend proxy to call the External API from a frontend application.'
      );
    }
    // Full implementation delivered in T-04 through T-11.
    throw new Error(
      'GeneralWisdom SDK scaffold — full implementation in progress (T-04 to T-11).'
    );
  }

  /** Read the account token balance. */
  async balance(): Promise<{ available: number; reserved: number; total: number }> {
    throw new Error('Not yet implemented.');
  }

  /** Read token usage for a given period. */
  async usage(_period: { from: Date; to: Date }): Promise<{ tokens: number }> {
    throw new Error('Not yet implemented.');
  }

  /** Version of the External API OpenAPI spec this SDK was built from. */
  static contractVersion(): string {
    return '0.0.0-placeholder';
  }
}
