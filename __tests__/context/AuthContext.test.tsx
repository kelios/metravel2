import React from 'react';
import { render, waitFor, act } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { AUTH_PROVIDER_PRESENT, AuthContext } from '@/context/authContextBase';
import { resetAuthStoreForTests } from '@/stores/authStore';
import { __resetSessionTokenWritesForTests } from '@/utils/authTokenStore';
import { isAuthTransitionBlocked, needsAuthIdentityProof, isAuthPublicationInProgress } from '@/utils/authTransition';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loginApi, logoutApi, resetPasswordLinkApi, setNewPasswordApi, fetchAuthSessionIdentityApi } from '@/api/auth';
import { Alert, Platform } from 'react-native';
import { getSecureItem, readSecureItem, setSecureItem, removeSecureItems } from '@/utils/secureStorage';
import { translate as i18nT } from '@/i18n';
import { showToast } from '@/utils/toast';
import { getStorageBatch, setStorageBatch, removeStorageBatch } from '@/utils/storageBatch';
import { fetchUserProfile } from '@/api/user';

jest.mock('expo-secure-store', () => require('../helpers/loginVault'));

jest.mock('@/utils/toast', () => ({
  ...jest.requireActual('@/utils/toast'),
  showToast: jest.fn(async () => undefined),
}));

jest.mock('@react-native-async-storage/async-storage');
jest.mock('@/api/auth', () => ({
  loginApi: jest.fn(),
  logoutApi: jest.fn(),
  resetPasswordLinkApi: jest.fn(),
  setNewPasswordApi: jest.fn(),
  fetchAuthSessionIdentityApi: jest.fn(),
}));

jest.mock('@/services/nativeLogoutPush', () => ({
  unregisterNativePushBeforeLogout: jest.fn(async () => undefined),
  cancelNativeQuestReminders: jest.fn(async () => undefined),
  cancelNativeQuestReturnReminder: jest.fn(async () => undefined),
}));

jest.mock('@/utils/secureStorage', () => {
  const getSecureItem = jest.fn();
  return {
    getSecureItem,
    setSecureItem: jest.fn(),
    removeSecureItems: jest.fn(),
    readSecureItem: jest.fn(async (...args: unknown[]) => {
      try {
        return { value: await getSecureItem(...args), unavailable: false };
      } catch {
        return { value: null, unavailable: true };
      }
    }),
  };
});

jest.mock('@/utils/storageBatch', () => ({
  getStorageBatch: jest.fn(),
  setStorageBatch: jest.fn(),
  removeStorageBatch: jest.fn(),
}));

jest.mock('@/api/user', () => ({
  fetchUserProfile: jest.fn(),
  normalizeAvatar: (raw: unknown) => {
    const str = String(raw ?? '').trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (lower === 'null' || lower === 'undefined') return null;
    return str;
  },
}));

const TestComponent: React.FC<{ onContext?: (ctx: any) => void }> = ({ onContext }) => {
  const ctx = useAuth();
  React.useEffect(() => {
    onContext?.(ctx);
  }, [ctx, onContext]);
  return null;
};

describe('AuthContext', () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    jest.clearAllMocks();
    for (const mock of [fetchAuthSessionIdentityApi, getSecureItem, readSecureItem, getStorageBatch,
      setSecureItem, removeSecureItems, setStorageBatch, removeStorageBatch,
      fetchUserProfile, loginApi, logoutApi, resetPasswordLinkApi, setNewPasswordApi]) {
      (mock as jest.Mock).mockReset();
    }
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    __resetSessionTokenWritesForTests();
    resetAuthStoreForTests();
    // Require explicit authoritative identity proof in every positive case.
    (fetchAuthSessionIdentityApi as jest.Mock).mockRejectedValue(new Error('fixture identity unavailable'));
    (getSecureItem as jest.Mock).mockResolvedValue(null);
    (getStorageBatch as jest.Mock).mockResolvedValue({});
    (setSecureItem as jest.Mock).mockResolvedValue(undefined);
    (removeSecureItems as jest.Mock).mockResolvedValue(undefined);
    (setStorageBatch as jest.Mock).mockResolvedValue(undefined);
    (removeStorageBatch as jest.Mock).mockResolvedValue(undefined);
    (fetchUserProfile as jest.Mock).mockResolvedValue(null);
    (showToast as jest.Mock).mockResolvedValue(undefined);
    (AsyncStorage as any).__reset?.();
    (readSecureItem as jest.Mock).mockImplementation(async (...args: unknown[]) => {
      try {
        return { value: await (getSecureItem as jest.Mock)(...args), unavailable: false };
      } catch {
        return { value: null, unavailable: true };
      }
    });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  const createDeferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (reason?: any) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  it('throws error when useAuth is used outside provider', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(render(<TestComponent />)).rejects.toThrow('useAuth must be used within an AuthProvider');
    consoleSpy.mockRestore();
  });

  it('publishes presence only while selectors still read the auth store', async () => {
    let presence: unknown;
    let selected: unknown;
    function Probe() {
      presence = React.useContext(AuthContext);
      selected = useAuth(state => state.isAuthenticated);
      return null;
    }
    await render(<AuthProvider><Probe /></AuthProvider>);
    expect(presence).toBe(AUTH_PROVIDER_PRESENT);
    expect(presence).toBe(true);
    expect(selected).toBe(false);
  });

  it('initially unauthenticated when no token', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce(null);
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({
      userId: null,
      userName: null,
      isSuperuser: null,
    });

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.isAuthenticated).toBe(false);
      expect(contextValue.userId).toBeNull();
      expect(contextValue.username).toBe('');
      expect(contextValue.isSuperuser).toBe(false);
    });
  });

  it('on web waits for idle no longer than the 1000 ms «Timeout policy» cap before the auth check (#2020)', async () => {
    const originalOS = Platform.OS;
    const requestIdleCallback = jest.fn((_callback: () => void, _options?: { timeout: number }) => 1);
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    Object.defineProperty(window, 'requestIdleCallback', { value: requestIdleCallback, writable: true, configurable: true });
    Object.defineProperty(window, 'cancelIdleCallback', { value: jest.fn(), writable: true, configurable: true });

    try {
      const { unmount } = await render(
        <AuthProvider>
          <TestComponent />
        </AuthProvider>
      );

      // The header's sign-in state waits for this check.
      expect(requestIdleCallback).toHaveBeenCalledTimes(1);
      expect(requestIdleCallback.mock.calls[0][1]?.timeout).toBeLessThanOrEqual(1000);
      await unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
      delete (window as { cancelIdleCallback?: unknown }).cancelIdleCallback;
    }
  });

  it('sets authenticated state when token and storage data exist', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce('token-123');
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({
      userId: '42',
      userName: 'John',
      isSuperuser: 'true',
    });

    (fetchAuthSessionIdentityApi as jest.Mock).mockResolvedValueOnce('42');
    // Avatar missing from storage → background fetch will be triggered
    (fetchUserProfile as jest.Mock).mockResolvedValueOnce({
      id: 1,
      first_name: 'John',
      last_name: '',
      avatar: 'https://example.com/avatar.webp',
      user: 42,
    });

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.isAuthenticated).toBe(true);
      expect(contextValue.userId).toBe('42');
      expect(contextValue.username).toBe('John');
      expect(contextValue.isSuperuser).toBe(true);
      expect(contextValue.authReady).toBe(true);
      expect(isAuthTransitionBlocked()).toBe(false);
    });
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);

    // Avatar missing from storage → fetchUserProfile called in background
    await waitFor(() => {
      expect(fetchUserProfile).toHaveBeenCalledWith('42');
    });
  });

  it('resets auth state on checkAuthentication error', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce('token-123');
    (getStorageBatch as jest.Mock).mockRejectedValueOnce(new Error('boom'));

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.isAuthenticated).toBe(false);
      expect(contextValue.userId).toBeNull();
      expect(contextValue.username).toBe('');
      expect(contextValue.isSuperuser).toBe(false);
    });
  });

  it('does not collapse a Keychain outage into a silent guest session', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    (showToast as jest.Mock).mockClear();
    (readSecureItem as jest.Mock).mockResolvedValueOnce({ value: null, unavailable: true });
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({
      userId: '7',
      userName: 'Julia',
      isSuperuser: 'false',
      userAvatar: 'https://img/avatar.jpg',
    });

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.authReady).toBe(true);
      expect(isAuthPublicationInProgress()).toBe(false);
      expect(needsAuthIdentityProof()).toBe(true);
      expect(isAuthTransitionBlocked()).toBe(true);
      expect(contextValue.isAuthenticated).toBe(false);
      expect(contextValue.userId).toBeNull();
      expect(contextValue.username).toBe('');
      expect(contextValue.userAvatar).toBeNull();
    });
    expect(fetchAuthSessionIdentityApi).not.toHaveBeenCalled();
    expect(fetchUserProfile).not.toHaveBeenCalled();
    expect(removeStorageBatch).not.toHaveBeenCalled();
    expect(removeSecureItems).not.toHaveBeenCalled();
    // #2127: сообщение — тостом, не Alert (на web Alert.alert пуст).
    expect(alertSpy).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        text1: i18nT('errorsStatic:api.auth.signInErrorTitle'),
        text2: i18nT('errorsStatic:api.client.sessionExpired'),
      }),
    );
    // Recovery proves the actual owner before exposing the retained metadata.
    (getSecureItem as jest.Mock).mockResolvedValueOnce('token-recovered');
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({
      userId: '7', userName: 'Julia', isSuperuser: 'false', userAvatar: 'https://img/avatar.jpg',
    });
    (fetchAuthSessionIdentityApi as jest.Mock).mockResolvedValueOnce('7');
    (fetchUserProfile as jest.Mock).mockResolvedValueOnce({ first_name: 'Julia', avatar: 'https://img/avatar.jpg' });
    await act(async () => { await contextValue.checkAuthentication(); });
    await waitFor(() => {
      expect(isAuthTransitionBlocked()).toBe(false);
      expect(contextValue.isAuthenticated).toBe(true);
      expect(contextValue.userId).toBe('7');
      expect(contextValue.username).toBe('Julia');
    });
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
    alertSpy.mockRestore();
  });

  it('login success updates state and storage', async () => {
    (loginApi as jest.Mock).mockResolvedValueOnce({
      ok: true,
      user: {
        token: 'token-123',
        id: 7,
        name: 'User Name',
        email: 'user@example.com',
        is_superuser: true,
      },
    });

    // Begin from a settled native guest; login fetches the profile using its publication permit.
    (fetchUserProfile as jest.Mock).mockResolvedValueOnce({
      id: 78,
      first_name: 'Юлия',
      last_name: '',
      youtube: '',
      instagram: '',
      twitter: '',
      vk: '',
      avatar: 'https://example.com/avatar.webp?X-Amz-Expires=3600',
      user: 7,
    });

    (getSecureItem as jest.Mock).mockResolvedValueOnce(null);
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({});

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.authReady).toBe(true);
      expect(contextValue.isAuthenticated).toBe(false);
      expect(isAuthTransitionBlocked()).toBe(false);
    });

    await act(async () => {
      const result = await contextValue.login('user@example.com', 'password');
      expect(result).toEqual({ ok: true });
    });

    expect(setSecureItem).toHaveBeenCalledWith('userToken', 'token-123');

    expect(fetchUserProfile).toHaveBeenCalledTimes(1);
    expect(fetchUserProfile).toHaveBeenCalledWith('7', expect.objectContaining({ kind: 'owner-publication', owner: '7' }));
    expect(isAuthTransitionBlocked()).toBe(false);
    expect(setStorageBatch).toHaveBeenLastCalledWith([
      ['userId', '7'],
      ['userName', 'Юлия'],
      ['isSuperuser', 'true'],
      ['userAvatar', 'https://example.com/avatar.webp?X-Amz-Expires=3600'],
    ]);

    expect(contextValue.isAuthenticated).toBe(true);
    expect(contextValue.userId).toBe('7');
    expect(contextValue.username).toBe('Юлия');
    expect(contextValue.isSuperuser).toBe(true);
    expect(contextValue.userAvatar).toBe('https://example.com/avatar.webp?X-Amz-Expires=3600');
  });

  it('fetches profile on provider mount to keep avatar fresh', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce('token-123');
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({
      userId: '7',
      userName: 'Юлия',
      isSuperuser: 'false',
      userAvatar: 'https://example.com/avatar.webp?X-Amz-Expires=3600',
    });
    (fetchAuthSessionIdentityApi as jest.Mock).mockResolvedValueOnce('7');
    (fetchUserProfile as jest.Mock).mockResolvedValueOnce({
      avatar: 'https://example.com/avatar.webp?X-Amz-Expires=3600',
    });

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.isAuthenticated).toBe(true);
      expect(contextValue.username).toBe('Юлия');
    });

    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(fetchUserProfile).toHaveBeenCalledWith('7'));
  });

  it('login failure keeps unauthenticated', async () => {
    // #1944: слой api отдаёт причину отказа, а не `null`.
    (loginApi as jest.Mock).mockResolvedValueOnce({
      ok: false,
      reason: 'rejected',
      message: 'Неверный email или пароль',
    });
    (fetchAuthSessionIdentityApi as jest.Mock).mockResolvedValueOnce(null);
    (getSecureItem as jest.Mock).mockResolvedValueOnce(null);
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({});

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.authReady).toBe(true);
      expect(isAuthTransitionBlocked()).toBe(false);
    });

    await act(async () => {
      const result = await contextValue.login('user@example.com', 'password');
      expect(result).toMatchObject({ ok: false, reason: 'rejected' });
    });

    expect(setSecureItem).not.toHaveBeenCalled();
    expect(setStorageBatch).not.toHaveBeenCalled();
    expect(contextValue.isAuthenticated).toBe(false);
  });

  it('logout clears storage and state even if api fails', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce('token-123');
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({
      userId: '7',
      userName: 'User Name',
      isSuperuser: 'true',
    });

    (fetchAuthSessionIdentityApi as jest.Mock).mockResolvedValueOnce('7');
    (logoutApi as jest.Mock).mockRejectedValueOnce(new Error('network error'));

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.authReady).toBe(true);
      expect(contextValue.isAuthenticated).toBe(true);
      expect(contextValue.userId).toBe('7');
      expect(isAuthTransitionBlocked()).toBe(false);
    });

    await act(async () => {
      await contextValue.logout();
    });

    expect(removeSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
    expect(removeStorageBatch).toHaveBeenCalledWith(['userName', 'isSuperuser', 'userId', 'userAvatar']);
    expect(contextValue.isAuthenticated).toBe(false);
    expect(contextValue.userId).toBeNull();
    expect(contextValue.username).toBe('');
    expect(contextValue.isSuperuser).toBe(false);
  });

  it('does not restore stale authenticated state if logout happens during initial auth check', async () => {
    const tokenDeferred = createDeferred<string | null>();
    const storageDeferred = createDeferred<any>();

    (getSecureItem as jest.Mock).mockReturnValueOnce(tokenDeferred.promise);
    (getStorageBatch as jest.Mock).mockReturnValueOnce(storageDeferred.promise);
    (logoutApi as jest.Mock).mockResolvedValueOnce(undefined);
    (fetchAuthSessionIdentityApi as jest.Mock).mockResolvedValueOnce(null);

    let contextValue: any;
    const publishedOwners: Array<string | null> = [];

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; publishedOwners.push(ctx.userId); }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue).toBeDefined();
      expect(readSecureItem).toHaveBeenCalledTimes(1);
      expect(getStorageBatch).toHaveBeenCalledTimes(1);
      expect(isAuthPublicationInProgress()).toBe(true);
    });

    // Logout retires this boot epoch immediately, then waits for the current
    // publication to settle. Don't await it before resolving the deferred read.
    let pendingLogout!: Promise<boolean>;
    await act(async () => {
      pendingLogout = contextValue.logout();
      await Promise.resolve();
    });
    expect(isAuthTransitionBlocked()).toBe(true);
    expect(logoutApi).not.toHaveBeenCalled();

    await act(async () => {
      tokenDeferred.resolve('token-123');
      storageDeferred.resolve({
        userId: '7',
        userName: 'User Name',
        isSuperuser: 'true',
        userAvatar: null,
      });
      expect(await pendingLogout).toBe(true);
    });

    await waitFor(() => {
      expect(contextValue.isAuthenticated).toBe(false);
      expect(contextValue.userId).toBeNull();
      expect(contextValue.username).toBe('');
      expect(contextValue.isSuperuser).toBe(false);
      expect(isAuthTransitionBlocked()).toBe(false);
    });
    expect(logoutApi).toHaveBeenCalledTimes(1);
    expect(fetchUserProfile).not.toHaveBeenCalled();
    expect(publishedOwners.every(owner => owner === null)).toBe(true);
  });

  it('sendPassword returns success outcome from api', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce(null);
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({});
    (resetPasswordLinkApi as jest.Mock).mockResolvedValueOnce({ ok: true, message: 'OK' });

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.authReady).toBe(true);
      expect(isAuthTransitionBlocked()).toBe(false);
    });

    const outcome = await contextValue.sendPassword('user@example.com');
    expect(outcome).toEqual({ ok: true, message: 'OK' });
    expect(resetPasswordLinkApi).toHaveBeenCalledWith('user@example.com');
  });

  it('sendPassword returns fallback failure on error', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce(null);
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({});
    (resetPasswordLinkApi as jest.Mock).mockRejectedValueOnce(new Error('fail'));

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.authReady).toBe(true);
      expect(isAuthTransitionBlocked()).toBe(false);
    });

    const outcome = await contextValue.sendPassword('user@example.com');
    expect(outcome).toEqual({ ok: false, reason: 'unknown', message: 'Произошла ошибка. Попробуйте ещё раз.' });
    expect(resetPasswordLinkApi).toHaveBeenCalledWith('user@example.com');
  });

  it('setNewPassword proxies to api', async () => {
    (getSecureItem as jest.Mock).mockResolvedValueOnce(null);
    (getStorageBatch as jest.Mock).mockResolvedValueOnce({});
    (setNewPasswordApi as jest.Mock).mockResolvedValueOnce(true);

    let contextValue: any;

    await render(
      <AuthProvider>
        <TestComponent onContext={(ctx) => { contextValue = ctx; }} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(contextValue.authReady).toBe(true);
      expect(isAuthTransitionBlocked()).toBe(false);
    });

    const result = await contextValue.setNewPassword('token', 'newpass');
    expect(result).toBe(true);
    expect(setNewPasswordApi).toHaveBeenCalledWith('token', 'newpass');
  });
});
