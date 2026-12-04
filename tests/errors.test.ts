import { describe, expect, it } from 'vitest';
import {
  AccessError,
  ApiError,
  AuthError,
  GwError,
  InsufficientBalanceError,
  NotFoundError,
  SpendingLimitError,
  ThrottledError,
  ValidationError,
} from '../src/errors/index.js';

describe('GwError base class', () => {
  it('carries required fields', () => {
    const err = new GwError('test', 'TEST_CODE', 400, 'req-123');
    expect(err.code).toBe('TEST_CODE');
    expect(err.status).toBe(400);
    expect(err.requestId).toBe('req-123');
    expect(err.message).toBe('test');
    expect(err instanceof Error).toBe(true);
    expect(err instanceof GwError).toBe(true);
  });
});

describe('AuthError', () => {
  it('is an AuthError and GwError', () => {
    const err = new AuthError('Unauthorized', 'AUTH_FAILED', 401);
    expect(err instanceof AuthError).toBe(true);
    expect(err instanceof GwError).toBe(true);
  });
});

describe('ValidationError', () => {
  it('carries field errors', () => {
    const fields = [{ field: 'name', code: 'REQUIRED', message: 'Name is required' }];
    const err = new ValidationError('Invalid request', 'VALIDATION_FAILED', 400, fields);
    expect(err.fields).toEqual(fields);
    expect(err instanceof ValidationError).toBe(true);
  });
});

describe('SpendingLimitError', () => {
  it('is distinguishable from API errors', () => {
    const err = new SpendingLimitError('Spending limit exceeded');
    expect(err.status).toBe(0);
    expect(err instanceof SpendingLimitError).toBe(true);
    expect(err instanceof GwError).toBe(true);
  });
});

describe('Error hierarchy', () => {
  it('each error type is distinguishable in catch blocks', () => {
    const errors = [
      new AuthError('', 'AUTH', 401),
      new ValidationError('', 'VAL', 400, []),
      new AccessError('', 'ACC', 403, 'grant'),
      new InsufficientBalanceError('', 'BAL', 402),
      new SpendingLimitError(''),
      new ThrottledError('', 'THROTTLE', 429),
      new NotFoundError('', 'NOT_FOUND', 404),
      new ApiError('', 'API_ERR', 500),
    ];
    const kinds = errors.map(e => e.constructor.name);
    expect(new Set(kinds).size).toBe(errors.length);
  });
});
