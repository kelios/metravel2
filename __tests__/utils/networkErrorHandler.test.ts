// __tests__/utils/networkErrorHandler.test.ts
import { Platform } from 'react-native';
import {
  isNetworkError,
  isAuthError,
  isServerError,
  getUserFriendlyNetworkError,
} from '@/utils/networkErrorHandler';
import { describeNativeNetworkFailure, describeNetworkFailure } from '@/utils/networkFailureTag';
import { ApiError } from '@/api/client';
import { restoreWindowStubs, stubWindowProperties } from '../helpers/windowStubs';

jest.mock('@/utils/toast', () => ({
  __esModule: true,
  showToast: jest.fn(),
}));

describe('networkErrorHandler', () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'web',
    });

    stubWindowProperties({
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      navigator: { onLine: true },
    });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOS,
    });
    restoreWindowStubs();
  });

  describe('isNetworkError', () => {
    it('should identify network errors', () => {
      const networkError = new Error('Network request failed');
      expect(isNetworkError(networkError)).toBe(true);
    });

    it('should identify timeout errors', () => {
      const timeoutError = new Error('Request timeout');
      expect(isNetworkError(timeoutError)).toBe(true);
    });

    it('should identify fetch errors', () => {
      const fetchError = new Error('Failed to fetch');
      expect(isNetworkError(fetchError)).toBe(true);
    });

    it('should identify ApiError with status 0', () => {
      const apiError = new ApiError(0, 'Network error', { offline: true });
      expect(isNetworkError(apiError)).toBe(true);
    });

    it('should not identify non-network errors', () => {
      const validationError = new Error('Validation failed');
      expect(isNetworkError(validationError)).toBe(false);
    });

    it('should handle null and undefined', () => {
      expect(isNetworkError(null)).toBe(false);
      expect(isNetworkError(undefined)).toBe(false);
    });

    it('detects offline state via navigator.onLine on web', () => {
      delete (globalThis as any).navigator;
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          onLine: false,
        },
      });
      expect(isNetworkError(new Error('Some error'))).toBe(true);
    });
  });

  describe('isAuthError', () => {
    it('should identify 401 errors', () => {
      const authError = new ApiError(401, 'Unauthorized');
      expect(isAuthError(authError)).toBe(true);
    });

    it('should identify 403 errors', () => {
      const forbiddenError = new ApiError(403, 'Forbidden');
      expect(isAuthError(forbiddenError)).toBe(true);
    });

    it('should identify auth errors by message', () => {
      const error = new Error('unauthorized');
      expect(isAuthError(error)).toBe(true);
    });

    it('should not identify non-auth errors', () => {
      const error = new Error('Network failed');
      expect(isAuthError(error)).toBe(false);
    });
  });

  describe('isServerError', () => {
    it('should identify 5xx errors', () => {
      const serverError = new ApiError(500, 'Internal Server Error');
      expect(isServerError(serverError)).toBe(true);
    });

    it('should identify 503 errors', () => {
      const unavailableError = new ApiError(503, 'Service Unavailable');
      expect(isServerError(unavailableError)).toBe(true);
    });

    it('should not identify 4xx errors as server errors', () => {
      const clientError = new ApiError(404, 'Not Found');
      expect(isServerError(clientError)).toBe(false);
    });
  });

  describe('getUserFriendlyNetworkError', () => {
    it('should return user-friendly message for network errors', () => {
      const error = new Error('Network request failed');
      const message = getUserFriendlyNetworkError(error);
      
      expect(message).toMatch(/подключ|интернет/i);
    });

    it('should return specific message for 401', () => {
      const error = new ApiError(401, 'Unauthorized');
      const message = getUserFriendlyNetworkError(error);
      
      expect(message).toMatch(/авториза|войдите/i);
    });

    it('should return specific message for 403', () => {
      const error = new ApiError(403, 'Forbidden');
      const message = getUserFriendlyNetworkError(error);
      
      expect(message).toContain('Доступ запрещен');
    });

    it('should return specific message for 404', () => {
      const error = new ApiError(404, 'Not Found');
      const message = getUserFriendlyNetworkError(error);
      
      expect(message).toContain('не найден');
    });

    it('should return specific message for 5xx', () => {
      const error = new ApiError(500, 'Server Error');
      const message = getUserFriendlyNetworkError(error);
      
      expect(message).toContain('сервера');
    });

    it('should handle null error', () => {
      const message = getUserFriendlyNetworkError(null);
      expect(message).toBeTruthy();
    });

    it('falls back to original message for ApiError with non-special status', () => {
      const error = new ApiError(418, 'I am a teapot');
      expect(getUserFriendlyNetworkError(error)).toContain('teapot');
    });
  });
});


describe('describeNetworkFailure (#1943)', () => {
  it('tags a fetch failure with host, kind and UTC time', () => {
    const error = new TypeError('Network error while fetching https://metravel.by/api/user/login/. Is the API server running?');
    expect(describeNetworkFailure(error)).toMatch(/^\[metravel\.by · unreachable · \d{2}:\d{2}:\d{2}Z\]$/);
  });

  it('tags a timeout with its duration', () => {
    const error = new Error('Превышено время ожидания (10000 ms). Попробуйте позже');
    error.name = 'TimeoutError';
    expect(describeNetworkFailure(error)).toMatch(/· timeout-10s ·/);
  });

  it('tags an offline ApiError', () => {
    expect(describeNetworkFailure(new ApiError(0, 'Network error', { offline: true }))).toMatch(/· offline ·/);
  });

  it('appends the tag to the user-facing network message', () => {
    const text = getUserFriendlyNetworkError(new TypeError('Network request failed'));
    expect(text).toMatch(/\[[^\]]+ · unreachable · \d{2}:\d{2}:\d{2}Z\]$/);
  });

  it('builds an English NSURLError line with host', () => {
    const error = Object.assign(new TypeError('Network request failed https://metravel.by/api/user/login/'), {
      code: -1001,
      domain: 'NSURLErrorDomain',
    });
    expect(describeNativeNetworkFailure(error)).toBe('NSURLError -1001 (timedOut) @ metravel.by');
    expect(getUserFriendlyNetworkError(error)).toMatch(/NSURLError -1001 \(timedOut\) @ metravel\.by/);
  });

  it('reads NSURLError from cause and appends X-Request-ID when present', () => {
    const error = Object.assign(new TypeError('Network request failed https://metravel.by/api/user/login/'), {
      cause: { code: -1009, domain: 'NSURLErrorDomain' },
      headers: { 'X-Request-ID': 'req-123' },
    });
    expect(describeNativeNetworkFailure(error)).toBe(
      'NSURLError -1009 (notConnectedToInternet) @ metravel.by · X-Request-ID req-123',
    );
  });

  it('does not invent an NSURLError line when the native code is missing', () => {
    expect(describeNativeNetworkFailure(new TypeError('Network request failed'))).toBe('');
  });

  it('tags a localized TimeoutError so non-English locales keep the diagnostic', () => {
    const error = new Error('Перавышаны час чакання (10000ms). Паспрабуйце пазней.');
    error.name = 'TimeoutError';
    const text = getUserFriendlyNetworkError(error);
    expect(text).toMatch(/· timeout-10s ·/);
    expect(text).toMatch(/\[[^\]]+ · timeout-10s · \d{2}:\d{2}:\d{2}Z\]/);
  });
});
