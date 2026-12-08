/** Typed output from one SDK agent evaluation harness run. */

export type EvalDimension =
  | 'documentation_clarity'
  | 'example_accuracy'
  | 'error_message_quality'
  | 'auth_flow'
  | 'timeout_guidance'
  | 'overall_ease_of_use';

/** One row in the evaluation report — the agent's critique of a single SDK dimension. */
export interface EvalFinding {
  /** Sequential row number, 1-based. */
  index: number;
  dimension: EvalDimension;
  /** Agent-assigned score. 5 = excellent. */
  rating: 1 | 2 | 3 | 4 | 5;
  severity: 'high' | 'medium' | 'low';
  /** Specific file and section cited, e.g. "AGENT_SETUP.md §Notes". */
  artefactRef: string;
  finding: string;
  recommendedChange: string;
}

/** Output of one SDK operation the agent executed. */
export interface SdkCallRecord {
  /** HTML section id attribute, e.g. "op-balance". */
  operationId: string;
  operationName: string;
  /** Request parameters with credential values replaced by [REDACTED]. */
  sanitisedParams: string;
  responseSummary: string;
  status: 'success' | 'error';
  note?: string;
}

/** Complete output of one harness run. */
export interface EvalReport {
  runId: string;
  timestamp: string;
  sdkVersion: string;
  modelId: string;
  durationMs: number;
  agentCompleted: boolean;
  sdkCalls: SdkCallRecord[];
  findings: EvalFinding[];
  previousRunId?: string | null;
}

/** Per-dimension rating change between two consecutive runs. */
export interface DimensionDelta {
  dimension: EvalDimension;
  previousRating: number;
  currentRating: number;
  delta: number;
}
