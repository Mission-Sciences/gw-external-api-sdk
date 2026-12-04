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

/** Client-side — the caller's spending limit would be exceeded before submission. */
export class SpendingLimitError extends GwError {
  constructor(message: string) {
    super(message, 'SPENDING_LIMIT_EXCEEDED', 0);
  }
}

/** 429 — still throttled after retries. */
export class ThrottledError extends GwError {}

/** 404 — not found or not visible to the caller. */
export class NotFoundError extends GwError {}

/** 5xx or unexpected error after retries. */
export class ApiError extends GwError {}
