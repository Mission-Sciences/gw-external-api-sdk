/** Typed error classes for the General Wisdom SDK (T-11). */

/** Base class for all SDK errors. */
export class GwError extends Error {
  /** Stable machine-readable code from the API. */
  readonly code: string;
  /** HTTP response status. */
  readonly status: number;
  /** Request identifier from the API for support. */
  readonly requestId: string | undefined;

  constructor(message: string, code: string, status: number, requestId?: string) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

/** 401/403 — credentials rejected or permission missing. */
export class AuthError extends GwError {}

/** 400 — invalid request; carries per-field errors. */
export class ValidationError extends GwError {
  readonly fields: Array<{ field: string; code: string; message: string }>;

  constructor(
    message: string,
    code: string,
    status: number,
    fields: Array<{ field: string; code: string; message: string }>,
    requestId?: string
  ) {
    super(message, code, status, requestId);
    this.fields = fields;
  }
}

/** 403 — dataset needs a grant, privy level or ToS acceptance. */
export class AccessError extends GwError {
  readonly requirement: string;

  constructor(message: string, code: string, status: number, requirement: string, requestId?: string) {
    super(message, code, status, requestId);
    this.requirement = requirement;
  }
}

/** 402 — balance cannot cover the reservation. */
export class InsufficientBalanceError extends GwError {}

/** Client-side — the caller's spending limit would be exceeded before or after submission. */
export class SpendingLimitError extends GwError {
  /** Query ID, present when the query was already accepted before the budget check fired. */
  readonly queryId: string | undefined;

  constructor(message: string, queryId?: string) {
    super(message, 'SPENDING_LIMIT_EXCEEDED', 0);
    this.queryId = queryId;
  }
}

/** 429 — still throttled after retries. */
export class ThrottledError extends GwError {}

/**
 * 404 — not found or not visible to the caller.
 *
 * The `.code` property carries the stable machine-readable reason from the API:
 * - `'dataset_not_found'` — the dataset is not externally queryable (recoverable — skip to the next binding)
 * - `'entity_not_found'` — the entity does not exist in the data store
 * - `'query_not_found'` — the query ID is unknown or expired
 */
export class NotFoundError extends GwError {}

/** 409 results_too_large — result set exceeds the inline limit; use the export endpoint. */
export class ResultsTooLargeError extends GwError {
  constructor(message: string, requestId?: string) {
    super(message, 'results_too_large', 409, requestId);
  }
}

/** Network-level failure — connection refused, DNS error, or request timeout. */
export class NetworkError extends GwError {
  constructor(message: string, code: 'REQUEST_TIMEOUT' | 'NETWORK_ERROR', requestId?: string) {
    super(message, code, 0, requestId);
  }
}

/** 5xx or unexpected error after retries. */
export class ApiError extends GwError {}

/**
 * Thrown (opt-in) when `forSubject()` returns directions but none of the bindings
 * are ready to submit — every binding has at least one missing required input.
 *
 * Pass `{ throwIfNoneReady: true }` to `forSubject()` to enable.
 */
export class NoReadyOptionsError extends GwError {
  /** Number of predicates returned by the directions API. */
  readonly predicateCount: number;
  /** Total number of bindings across all predicates. */
  readonly bindingCount: number;
  /** Deduplicated list of all missing input names across every binding. */
  readonly missingInputs: string[];

  constructor(predicateCount: number, bindingCount: number, missingInputs: string[]) {
    const summary = missingInputs.length ? ` Missing inputs: ${missingInputs.join(', ')}.` : '';
    super(
      `No dataset bindings are ready to submit. ` +
        `${predicateCount} predicates returned ${bindingCount} bindings, all with missing required inputs.` +
        summary,
      'NO_READY_OPTIONS',
      0,
    );
    this.predicateCount = predicateCount;
    this.bindingCount = bindingCount;
    this.missingInputs = missingInputs;
  }
}
