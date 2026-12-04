import { describe, expect, it } from 'vitest';
import { GeneralWisdom } from '../src/client/general-wisdom.js';

describe('GeneralWisdom', () => {
  it('refuses to start in a browser environment', () => {
    // Simulate browser environment
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', { value: {}, writable: true, configurable: true });

    try {
      expect(() => new GeneralWisdom({ clientId: 'id', clientSecret: 'secret' })).toThrow(
        /server-side use only/
      );
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as Record<string, unknown>)['window'];
      } else {
        Object.defineProperty(globalThis, 'window', { value: originalWindow, writable: true, configurable: true });
      }
    }
  });

  it('contractVersion returns a string', () => {
    expect(typeof GeneralWisdom.contractVersion()).toBe('string');
  });
});
