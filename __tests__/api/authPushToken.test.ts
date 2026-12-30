import { Platform } from 'react-native';
import { createPushTokenRegistration } from '@/api/pushTokenRegistration';
import { beginAuthPublication } from '@/utils/authTransition';

const mockFetchWithTimeout = jest.fn();
const mockGetSecureItem = jest.fn();
const mockDevWarn = jest.fn();

jest.mock('@/utils/fetchWithTimeout', () => ({
  fetchWithTimeout: (...args: unknown[]) => mockFetchWithTimeout(...args),
}));

jest.mock('@/utils/secureStorage', () => ({
  getSecureItem: (...args: unknown[]) => mockGetSecureItem(...args),
}));

jest.mock('@/utils/authPlatform', () => ({
  ACCESS_TOKEN_STORAGE_KEY: 'userToken',
  getApiRequestCredentials: () => ({}),
  hasUsableAuthCredential: (value: unknown) => typeof value === 'string' && value.length > 0,
  shouldUseStoredAuthToken: () => true,
}));

jest.mock('@/utils/csrf', () => ({ getCsrfHeader: () => ({}) }));
jest.mock('@/utils/logger', () => ({
  devError: jest.fn(),
  devWarn: (...args: unknown[]) => mockDevWarn(...args),
}));

import { deletePushTokenApi } from '@/api/auth';

describe('push-token API adapter', () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    mockGetSecureItem.mockResolvedValue('session-secret');
    mockFetchWithTimeout.mockResolvedValue({ ok: true });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatformOS });
  });

  it('sends POST with the authenticated iOS registration payload', async () => {
    await expect(createPushTokenRegistration(() => true)('ExponentPushToken[device]')).resolves.toBe('registered');

    expect(mockFetchWithTimeout).toHaveBeenCalledWith(
      expect.stringMatching(/\/user\/push-token\/$/),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Token session-secret',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          push_token: 'ExponentPushToken[device]',
          platform: 'ios',
        }),
      }),
      expect.any(Number),
      { retry: false },
    );
  });

  it('sends DELETE with only push_token and treats 204 as success', async () => {
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 204 });

    await expect(deletePushTokenApi('ExponentPushToken[device]')).resolves.toBe(true);

    expect(mockFetchWithTimeout).toHaveBeenCalledWith(
      expect.stringMatching(/\/user\/push-token\/$/),
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          Authorization: 'Token session-secret',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          push_token: 'ExponentPushToken[device]',
        }),
      }),
      expect.any(Number),
      { retry: false, authPurpose: 'logout-cleanup' },
    );
    const [, init] = mockFetchWithTimeout.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(init.body)).toEqual({ push_token: 'ExponentPushToken[device]' });
    expect(JSON.parse(init.body)).not.toHaveProperty('platform');
  });

  it.each([
    ['register', createPushTokenRegistration(() => true), { retryAfterMs: 0 }],
    ['unregister', deletePushTokenApi, false],
  ])('fails closed without logging the token when %s is unavailable', async (_label, operation, outcome) => {
    mockFetchWithTimeout.mockRejectedValue(new Error('offline'));

    await expect(operation('ExponentPushToken[sensitive]')).resolves.toEqual(outcome);

    expect(mockDevWarn).toHaveBeenCalledWith(expect.stringMatching(/Push token .* unavailable/));
    expect(mockDevWarn.mock.calls.flat().join(' ')).not.toContain('ExponentPushToken');
  });

  it.each([401, 403, 400, 408, 429, 503])('classifies POST %i without automatic transport retries', async status => {
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status, headers: { get: () => '75' } });
    const register = createPushTokenRegistration(() => true);
    expect(await register('device')).toEqual([408, 429, 503].includes(status) ? { retryAfterMs: 75000 } : 'stopped');
    expect(mockFetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  it('refuses a credential change across attempts even for the same apparent owner', async () => {
    const register = createPushTokenRegistration(() => true);
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 503 });
    expect(await register('device')).toEqual({ retryAfterMs: 0 });
    mockGetSecureItem.mockResolvedValue('different-login');
    expect(await register('device')).toBe('stopped');
    expect(mockFetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  it('never dispatches across credential lookup', async () => {
    mockGetSecureItem.mockImplementationOnce(async () => { beginAuthPublication()?.finish(true); return 'another-login'; });
    expect(await deletePushTokenApi('device')).toBe(false);
    expect(mockFetchWithTimeout).not.toHaveBeenCalled();
  });
});
