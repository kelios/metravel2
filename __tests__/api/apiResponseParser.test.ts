/**
 * K2: Tests for API error normalization utilities
 * @module __tests__/api/apiResponseParser.test.ts
 */

import {
  getErrorStatus,
} from '@/api/parsers/apiResponseParser';
import { isTransportCancellation as isAbortError } from '@/utils/transportErrors'

describe('apiResponseParser', () => {

  describe('getErrorStatus', () => {
    it('returns status from plain object', () => {
      expect(getErrorStatus({ status: 404 })).toBe(404);
    });
    it('returns status from nested response', () => {
      expect(getErrorStatus({ response: { status: 500 } })).toBe(500);
    });
    it('returns null for non-objects', () => {
      expect(getErrorStatus('error')).toBeNull();
      expect(getErrorStatus(null)).toBeNull();
      expect(getErrorStatus(undefined)).toBeNull();
    });
    it('returns null for missing status', () => {
      expect(getErrorStatus({ message: 'fail' })).toBeNull();
    });
    it('returns null for non-finite status', () => {
      expect(getErrorStatus({ status: 'abc' })).toBeNull();
    });
  });

  describe('isAbortError', () => {
    it('returns true for AbortError', () => {
      const err = new DOMException('Aborted', 'AbortError');
      expect(isAbortError(err)).toBe(true);
    });
    it('returns true for object with name AbortError', () => {
      expect(isAbortError({ name: 'AbortError' })).toBe(true);
    });
    it('returns false for other errors', () => {
      expect(isAbortError(new Error('fail'))).toBe(false);
    });
    it('returns false for non-objects', () => {
      expect(isAbortError(null)).toBe(false);
      expect(isAbortError('AbortError')).toBe(false);
    });
  });
});

