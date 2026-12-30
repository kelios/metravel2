import { act } from '@testing-library/react';
import { Alert, Platform } from 'react-native';

jest.mock('expo-secure-store', () => require('../helpers/loginVault'));

jest.mock('@/utils/toast', () => ({
  ...jest.requireActual('@/utils/toast'),
  showToast: jest.fn(async () => undefined),
}));

jest.mock('@/api/appleAuth', () => ({
  appleAuthApi: jest.fn(),
}));

jest.mock('@/api/consent', () => ({
  acceptTerms: jest.fn().mockResolvedValue(undefined),
}));

import { clearLegacyCookie } from '@/api/loginProof';
jest.mock('@/api/loginProof', () => ({ clearLegacyCookie: jest.fn(), lookupCookieLogout: jest.fn().mockResolvedValue(null), revokeLogin: jest.fn().mockResolvedValue(false) }));

jest.mock('@/api/auth', () => ({
  loginApi: jest.fn(),
  facebookAuthApi: jest.fn(),
  startFacebookEmailCompletionApi: jest.fn(),
  confirmFacebookEmailCompletionApi: jest.fn(),
  logoutApi: jest.fn(),
  resetPasswordLinkApi: jest.fn(),
  setNewPasswordApi: jest.fn(),
  validateWebCookieSessionApi: jest.fn().mockResolvedValue(true),
  fetchAuthSessionIdentityApi: jest.fn(),
}));

jest.mock('@/utils/secureStorage', () => {
  const getSecureItem = jest.fn().mockResolvedValue(null);
  return {
    setSecureItem: jest.fn().mockResolvedValue(undefined),
    getSecureItem,
    // Прод `readSecureItem` не бросает: сбой Keychain — `unavailable` (#1936).
    readSecureItem: jest.fn(async (...args: unknown[]) => {
      try {
        return { value: await getSecureItem(...args), unavailable: false };
      } catch {
        return { value: null, unavailable: true };
      }
    }),
    removeSecureItems: jest.fn().mockResolvedValue(undefined),
  };
});

jest.mock('@/utils/storageBatch', () => ({
  getStorageBatch: jest.fn().mockResolvedValue({}),
  setStorageBatch: jest.fn().mockResolvedValue(undefined),
  removeStorageBatch: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/api/user', () => ({
  fetchUserProfile: jest.fn().mockResolvedValue(null),
  normalizeAvatar: (raw: unknown) => {
    const str = String(raw ?? '').trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (lower === 'null' || lower === 'undefined') return null;
    return str;
  },
}));

const mockUnregisterPushBeforeLogout = jest.fn().mockResolvedValue(true);
jest.mock('@/services/pushRegistration', () => ({
  unregisterPushBeforeLogout: (...args: unknown[]) => mockUnregisterPushBeforeLogout(...args),
}));

const { appleAuthApi } = require('@/api/appleAuth') as { appleAuthApi: jest.Mock };

const {
  loginApi,
  facebookAuthApi,
  startFacebookEmailCompletionApi,
  confirmFacebookEmailCompletionApi,
  logoutApi,
  resetPasswordLinkApi,
  setNewPasswordApi,
  validateWebCookieSessionApi,
  fetchAuthSessionIdentityApi,
} =
  require('@/api/auth') as {
    loginApi: jest.Mock;
    facebookAuthApi: jest.Mock;
    startFacebookEmailCompletionApi: jest.Mock;
    confirmFacebookEmailCompletionApi: jest.Mock;
    logoutApi: jest.Mock;
    resetPasswordLinkApi: jest.Mock;
    setNewPasswordApi: jest.Mock;
    validateWebCookieSessionApi: jest.Mock;
    fetchAuthSessionIdentityApi: jest.Mock;
  };

const { getSecureItem, readSecureItem, setSecureItem, removeSecureItems } = require('@/utils/secureStorage') as {
  getSecureItem: jest.Mock;
  readSecureItem: jest.Mock;
  setSecureItem: jest.Mock;
  removeSecureItems: jest.Mock;
};
const { getStorageBatch, removeStorageBatch, setStorageBatch } = require('@/utils/storageBatch') as {
  getStorageBatch: jest.Mock;
  removeStorageBatch: jest.Mock;
  setStorageBatch: jest.Mock;
};
const { fetchUserProfile } = require('@/api/user') as { fetchUserProfile: jest.Mock };
const { acceptTerms } = require('@/api/consent') as { acceptTerms: jest.Mock };

import { beginAccountConfirmationPublication, takeGuestSignInHint, useAuthStore } from '@/stores/authStore';
import { __resetSessionTokenWritesForTests, getSessionWriteMark, persistSessionTokens } from '@/utils/authTokenStore';
import { translate as i18nT } from '@/i18n';
import { showToast } from '@/utils/toast';
import { confirmAction } from '@/utils/confirmAction';
import * as vault from '../helpers/loginVault';
import { writeBinding, recoveryGeneration } from '@/utils/loginBinding';
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn().mockResolvedValue(false) }));

const flushPromises = () => new Promise((r) => setTimeout(r, 0));
const originalPlatformOS = Platform.OS;

beforeEach(() => {
  jest.clearAllMocks();
  vault.clearVault();
  // Очередь и метка записи токенов — модульные синглтоны: без сброса счётчик
  // смен сессии течёт между кейсами и следующий тест может внезапно получить
  // `superseded` от чужой записи (#1545).
  __resetSessionTokenWritesForTests();
  validateWebCookieSessionApi.mockResolvedValue(true);
  fetchAuthSessionIdentityApi.mockReset().mockRejectedValue(new Error('fixture identity unavailable'));
  getSecureItem.mockResolvedValue(null);
  getStorageBatch.mockResolvedValue({});
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  readSecureItem.mockImplementation(async (...args: unknown[]) => {
    try {
      return { value: await getSecureItem(...args), unavailable: false };
    } catch {
      return { value: null, unavailable: true };
    }
  });
  // Reset store to initial state
  useAuthStore.setState({
    isAuthenticated: false,
    username: '',
    isSuperuser: false,
    userId: null,
    userAvatar: null,
    authReady: false,
    profileRefreshToken: 0,
  });
});

afterAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatformOS });
});

describe('authStore', () => {
  describe('initial state', () => {
    it('should have correct defaults', () => {
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.username).toBe('');
      expect(state.isSuperuser).toBe(false);
      expect(state.userId).toBeNull();
      expect(state.userAvatar).toBeNull();
      expect(state.authReady).toBe(false);
    });
  });

  describe('setters', () => {
    // Сырые сеттеры identity (setIsAuthenticated/setUsername/setIsSuperuser/setUserId)
    // убраны из стора — они позволяли завести «залогинен без userId» и повторить #1462.
    // Осталась только смена аватара (инвариант личности не трогает). (#1470)
    it('setUserAvatar updates state', () => {
      act(() => useAuthStore.getState().setUserAvatar('https://img/a.jpg'));
      expect(useAuthStore.getState().userAvatar).toBe('https://img/a.jpg');
    });

    it('triggerProfileRefresh increments token', () => {
      const before = useAuthStore.getState().profileRefreshToken;
      act(() => useAuthStore.getState().triggerProfileRefresh());
      expect(useAuthStore.getState().profileRefreshToken).toBe(before + 1);
    });
  });

  describe('invalidateAuthState', () => {
    it('resets auth fields and sets authReady', () => {
      useAuthStore.setState({ isAuthenticated: true, userId: '1', username: 'Bob' });
      act(() => useAuthStore.getState().invalidateAuthState());
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.userId).toBeNull();
      expect(s.username).toBe('');
      expect(s.authReady).toBe(true);
    });
  });

  // #1462: подтверждение почты входит в сессию мимо login/checkAuthentication.
  describe('applyConfirmedAccountSession', () => {
    it('заполняет userId и имя, а не только флаг авторизации', () => {
      act(() => useAuthStore.getState().applyConfirmedAccountSession({ userId: 77, userName: 'Ирина' }));
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.userId).toBe('77');
      expect(s.username).toBe('Ирина');
      expect(s.authReady).toBe(true);
    });

    it('не наследует личность предыдущего аккаунта на общем устройстве', () => {
      useAuthStore.setState({
        isAuthenticated: true,
        userId: '1',
        username: 'Bob',
        isSuperuser: true,
        userAvatar: 'https://img/bob.jpg',
        isPremium: true,
      });

      act(() => useAuthStore.getState().applyConfirmedAccountSession({ userId: '77' }));

      const s = useAuthStore.getState();
      expect(s.userId).toBe('77');
      expect(s.username).toBe('');
      expect(s.isSuperuser).toBe(false);
      expect(s.userAvatar).toBeNull();
      expect(s.isPremium).toBe(false);
    });

    it('serializes confirmation after the pending boot check and publishes only the confirmed session (#1462/#5357)', async () => {
      getSecureItem.mockResolvedValue(null);
      let releaseCheck: (() => void) | undefined;
      getStorageBatch.mockImplementationOnce(() => new Promise(resolve => {
        releaseCheck = () => resolve({});
      }));
      let checking: Promise<void> | undefined;
      await act(async () => {
        checking = useAuthStore.getState().checkAuthentication();
        await flushPromises();
      });
      expect(releaseCheck).toBeDefined();
      // Actual confirmation route takes this lease BEFORE issuing any request.
      // A boot check already holds it; no session-issuing overlap is admitted.
      expect(beginAccountConfirmationPublication()).toBeNull();
      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, authReady: false, userId: null });
      expect(setSecureItem).not.toHaveBeenCalled();
      await act(async () => {
        releaseCheck?.();
        await checking;
      });
      const publication = beginAccountConfirmationPublication();
      expect(publication).not.toBeNull();
      if (!publication) throw new Error('fixture confirmation lease unavailable');
      await act(async () => {
        await publication.prepare();
        const markBefore = getSessionWriteMark();
        await expect(persistSessionTokens('fixture-confirm-token', 'fixture-confirm-refresh', {
          expectedMark: markBefore, isCurrent: publication.isCurrent,
        })).resolves.toBe('written');
        expect(setSecureItem.mock.calls).toEqual([
          ['userToken', 'fixture-confirm-token'], ['refreshToken', 'fixture-confirm-refresh'],
        ]);
        expect(getSessionWriteMark()).toBe(markBefore + 1);
        expect(publication.isCurrent()).toBe(true);
        useAuthStore.getState().applyConfirmedAccountSession({ userId: '77', userName: 'Ирина' });
        // Metadata and credentials are present but external observers are still masked.
        expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null });
        expect(await publication.finish(true)).toBe(true);
      });
      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, authReady: true, userId: '77' });
      expect(takeGuestSignInHint('77')).toBe(true);
      expect(takeGuestSignInHint('77')).toBe(false);
    });
  });

  describe('checkAuthentication', () => {
    it('sets authenticated when token exists and private principal matches', async () => {
      getSecureItem.mockResolvedValue('tok123');
      fetchAuthSessionIdentityApi.mockResolvedValue('7');
      getStorageBatch.mockResolvedValue({
        userId: '7',
        userName: 'Julia',
        isSuperuser: 'false',
        userAvatar: 'https://img/avatar.jpg',
      });
      fetchUserProfile.mockResolvedValue({ avatar: 'https://img/avatar.jpg' });

      await act(async () => {
        await useAuthStore.getState().checkAuthentication();
        await flushPromises();
      });

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.userId).toBe('7');
      expect(s.username).toBe('Julia');
      expect(s.isSuperuser).toBe(false);
      expect(s.userAvatar).toBe('https://img/avatar.jpg');
      expect(s.authReady).toBe(true);
    });

    it('sets unauthenticated when no token', async () => {
      getSecureItem.mockResolvedValue(null);

      await act(() => useAuthStore.getState().checkAuthentication());

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.authReady).toBe(true);
    });

    it('validates a web HttpOnly-cookie session without reading a JS token', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      fetchAuthSessionIdentityApi.mockResolvedValue('7');
      getStorageBatch.mockResolvedValue({
        userId: '7',
        userName: 'Julia',
        isSuperuser: 'false',
        userAvatar: null,
      });
      fetchUserProfile.mockResolvedValue({
        first_name: 'Julia',
        avatar: null,
        is_premium: true,
      });

      await act(async () => {
        await useAuthStore.getState().checkAuthentication();
      });

      expect(getSecureItem).not.toHaveBeenCalled();
      expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
      expect(validateWebCookieSessionApi).not.toHaveBeenCalled();
      expect(fetchUserProfile).toHaveBeenCalledWith('7', expect.objectContaining({kind:'owner-publication', owner:'7'}));
      expect(useAuthStore.getState()).toEqual(
        expect.objectContaining({
          isAuthenticated: true,
          userId: '7',
          isPremium: true,
        }),
      );
    });

    it('fails closed when stale web metadata has no active cookie session', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      getStorageBatch.mockResolvedValue({
        userId: '7',
        userName: 'Julia',
        isSuperuser: 'false',
        userAvatar: null,
      });
      fetchAuthSessionIdentityApi.mockResolvedValue(null);

      await act(async () => {
        await useAuthStore.getState().checkAuthentication();
      });

      expect(fetchUserProfile).not.toHaveBeenCalled();
      expect(removeStorageBatch).toHaveBeenCalledWith([
        'userName',
        'isSuperuser',
        'userId',
        'userAvatar',
      ]);
      expect(useAuthStore.getState()).toEqual(
        expect.objectContaining({
          isAuthenticated: false,
          userId: null,
        }),
      );
    });

    it('normalizes avatar "null" string to null', async () => {
      getSecureItem.mockResolvedValue('tok');
      fetchAuthSessionIdentityApi.mockResolvedValue('1');
      getStorageBatch.mockResolvedValue({
        userId: '1',
        userName: 'X',
        isSuperuser: 'false',
        userAvatar: 'null',
      });
      fetchUserProfile.mockResolvedValue(null);

      await act(async () => {
        await useAuthStore.getState().checkAuthentication();
        await flushPromises();
      });
      expect(useAuthStore.getState().userAvatar).toBeNull();
    });

    it.each([null, undefined, ' Null ', 'Undefined', ' https://img/avatar.jpg ', '/uploads/avatar.jpg', 'uploads/avatar.jpg'])('normalizes the same raw avatar at boot and profile verification: %s', async (avatar) => {
      getSecureItem.mockResolvedValue('tok');
      fetchAuthSessionIdentityApi.mockResolvedValue('1');
      getStorageBatch.mockResolvedValue({ userId: '1', userName: 'X', isSuperuser: 'false', userAvatar: avatar });
      fetchUserProfile.mockResolvedValue({ avatar });
      await act(async () => {
        await useAuthStore.getState().checkAuthentication();
        await flushPromises();
      });
      const { normalizeAvatarUrl } = jest.requireActual<typeof import('@/utils/mediaUrl')>('@/utils/mediaUrl');
      const expected = normalizeAvatarUrl(avatar) || null;
      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, userId: '1', userAvatar: expected });
    });

    it('handles storage errors gracefully', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      (showToast as jest.Mock).mockClear();
      getSecureItem.mockRejectedValue(new Error('storage fail'));

      await act(() => useAuthStore.getState().checkAuthentication());

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.authReady).toBe(true);
      expect(alertSpy).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('guests when profile storage throws', async () => {
      getSecureItem.mockResolvedValue('tok');
      getStorageBatch.mockRejectedValue(new Error('batch fail'));

      await act(() => useAuthStore.getState().checkAuthentication());

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.authReady).toBe(true);
    });

    it('keeps credential metadata for recovery without pretending Keychain outage is a verified owner', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      useAuthStore.setState({
        isAuthenticated: true,
        userId: '7',
        username: 'Julia',
        isSuperuser: false,
        userAvatar: 'https://img/avatar.jpg',
      });
      readSecureItem.mockResolvedValue({ value: null, unavailable: true });
      getStorageBatch.mockResolvedValue({
        userId: '7',
        userName: 'Julia',
        isSuperuser: 'false',
        userAvatar: 'https://img/avatar.jpg',
      });

      await act(() => useAuthStore.getState().checkAuthentication());

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.userId).toBeNull();
      expect(s.username).toBe('');
      expect(s.authReady).toBe(true);
      // #2127: сообщение — тостом, не Alert (на web Alert.alert пуст).
      expect(alertSpy).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          text1: i18nT('errorsStatic:api.auth.signInErrorTitle'),
          text2: i18nT('errorsStatic:api.client.sessionExpired'),
        }),
      );
      alertSpy.mockRestore();
    });
  });

  describe('login', () => {
    it('returns true and sets state on success', async () => {
      loginApi.mockResolvedValue({
        ok: true,
        user: {
            token: 'abc',
            id: 5,
            name: 'Julia',
            email: 'j@test.com',
            is_superuser: false,
        },
      });
      fetchUserProfile.mockResolvedValue({ first_name: 'Юлия', avatar: 'https://img/a.jpg' });

      const result = await act(() => useAuthStore.getState().login('j@test.com', 'pass'));

      expect(result).toEqual({ ok: true });
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.userId).toBe('5');
      expect(s.username).toBe('Юлия');
      expect(s.userAvatar).toBe('https://img/a.jpg');
    });

    it('#2132: записывает отмеченное на форме согласие до публикации сессии', async () => {
      loginApi.mockResolvedValue({
        ok: true,
        user: { token: 'abc', id: 5, name: 'Julia', email: 'j@test.com', is_superuser: false },
      });
      fetchUserProfile.mockResolvedValue({ first_name: 'Юлия', avatar: null });
      let authenticatedAtAccept: boolean | null = null;
      acceptTerms.mockImplementationOnce(async () => {
        authenticatedAtAccept = useAuthStore.getState().isAuthenticated;
      });

      const result = await act(() => useAuthStore.getState().login('j@test.com', 'pass', '1'));

      expect(result).toEqual({ ok: true });
      expect(acceptTerms).toHaveBeenCalledWith('1', expect.objectContaining({kind:'owner-publication'}));
      expect(authenticatedAtAccept).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });

    it('#2132: сессия, сброшенная во время записи согласия, не публикуется', async () => {
      loginApi.mockResolvedValue({
        ok: true,
        user: { token: 'abc', id: 5, name: 'Julia', email: 'j@test.com', is_superuser: false },
      });
      fetchUserProfile.mockResolvedValue({ first_name: 'Юлия', avatar: null });
      acceptTerms.mockImplementationOnce(async () => {
        await useAuthStore.getState().invalidateAuthState();
      });

      const result = await act(() => useAuthStore.getState().login('j@test.com', 'pass', '1'));

      expect(result).toEqual(expect.objectContaining({ ok: false }));
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('#2132: сбой записи согласия не валит вход, а без версии согласие не пишется', async () => {
      loginApi.mockResolvedValue({
        ok: true,
        user: { token: 'abc', id: 5, name: 'Julia', email: 'j@test.com', is_superuser: false },
      });
      fetchUserProfile.mockResolvedValue({ first_name: 'Юлия', avatar: null });
      acceptTerms.mockRejectedValueOnce(new Error('offline'));

      const result = await act(() => useAuthStore.getState().login('j@test.com', 'pass', '1'));

      expect(result).toEqual({ ok: true });
      expect(useAuthStore.getState().isAuthenticated).toBe(true);

      acceptTerms.mockClear();
      await act(() => useAuthStore.getState().login('j@test.com', 'pass'));
      expect(acceptTerms).not.toHaveBeenCalled();
    });

    it('sanitizes profile URL values before persisting the display name', async () => {
      loginApi.mockResolvedValue({
        ok: true,
        user: {
            token: 'abc',
            id: 5,
            name: 'https://metravel.by/profile',
            email: 'j@test.com',
            is_superuser: false,
        },
      });
      fetchUserProfile.mockResolvedValue({
        first_name: 'https://metravel.by/Julia',
        last_name: 'https://metravel.by/Sauran',
        avatar: null,
      });

      const result = await act(() => useAuthStore.getState().login('j@test.com', 'pass'));

      expect(result).toEqual({ ok: true });
      expect(useAuthStore.getState().username).toBe('Julia Sauran');
      expect(setStorageBatch).toHaveBeenCalledWith([
        ['userId', '5'],
        ['userName', 'Julia Sauran'],
        ['isSuperuser', 'false'],
      ]);
    });

    it('does not persist access or refresh tokens on web login', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      fetchAuthSessionIdentityApi.mockResolvedValue('5');
      loginApi.mockResolvedValue({
        ok: true,
        user: {
            token: 'must-not-be-stored',
            refresh: 'must-not-be-stored-either',
            id: 5,
            name: 'Julia',
            email: 'j@test.com',
            is_superuser: false,
        },
      });
      fetchUserProfile.mockResolvedValue({ first_name: 'Julia', avatar: null });

      await expect(useAuthStore.getState().login('j@test.com', 'pass')).resolves.toEqual({ ok: true });

      expect(setSecureItem).not.toHaveBeenCalled();
    });

    // #1944: отказ сервера и обрыв связи различимы для формы — она больше не
    // пишет «Неверный email или пароль» на любую неудачу.
    it('пробрасывает форме причину отказа сервера как есть', async () => {
      loginApi.mockResolvedValue({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });

      const result = await act(() => useAuthStore.getState().login('x@x.com', 'wrong'));
      expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('исключение с транспортной ошибкой даёт reason network, а не отказ по паролю', async () => {
      loginApi.mockRejectedValue(new Error('Network request failed'));

      const result = await act(() => useAuthStore.getState().login('x@x.com', 'p'));
      expect(result).toMatchObject({ ok: false, reason: 'network' });
      expect((result as { message: string }).message).not.toMatch(/парол/i);
    });

    it('falls back to email when profile has no first_name', async () => {
      loginApi.mockResolvedValue({
        ok: true,
        user: {
            token: 'abc',
            id: 1,
            name: '',
            email: 'test@test.com',
            is_superuser: false,
        },
      });
      fetchUserProfile.mockResolvedValue({ first_name: '', avatar: null });

      await act(() => useAuthStore.getState().login('test@test.com', 'p'));
      expect(useAuthStore.getState().username).toBe('test@test.com');
    });

    it('подтверждение почты во время in-flight логина не стирает свежую сессию (#1469)', async () => {
      // Подтверждение почты в той же вкладке уже записало свои креды под теми же
      // storage-ключами и сдвинуло epoch, пока логин ждал профиль. Проигравший гонку
      // логин не должен их откатить, иначе после reload пользователь окажется гостем.
      loginApi.mockResolvedValue({
        ok: true,
        user: {
            token: 'login-token',
            id: 5,
            name: 'Логин',
            email: 'login@example.com',
            is_superuser: false,
        },
      });
      fetchUserProfile.mockImplementationOnce(async () => {
        // An ordinary confirmation cannot race this publication. Retain the
        // adversarial out-of-band metadata update to exercise the old rollback
        // regression, but model the actual private principal independently.
        expect(beginAccountConfirmationPublication()).toBeNull();
        useAuthStore.getState().applyConfirmedAccountSession({ userId: '77', userName: 'Ирина' });
        fetchAuthSessionIdentityApi.mockResolvedValueOnce('77');
        return null;
      });

      await expect(useAuthStore.getState().login('login@example.com', 'pass')).resolves.toMatchObject({ ok: false });

      // Стереть креды подтверждённой сессии мог бы только откат — а он единственный
      // путь к удалению ПАРЫ токенов. Он пропущен: ни пара secure-токенов, ни
      // identity-ключи storage не удалялись, поэтому записанная подтверждением сессия
      // на диске цела. (Парный тест ниже доказывает, что при реальном logout эти же
      // удаления срабатывают.) Удаление одного `refreshToken` — не откат: так слой
      // записи не оставляет рядом со своим access чужой refresh (#1545).
      expect(removeSecureItems).not.toHaveBeenCalledWith(['userToken', 'refreshToken']);
      expect(removeStorageBatch).not.toHaveBeenCalled();
      expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.userId).toBe('77');
      expect(s.username).toBe('Ирина');
    });

    it('вход, проигравший гонку подтверждению почты, не переписывает его токены (#1545)', async () => {
      // Подтверждение почты пишет ту же пару ключей своим путём (`confirmAccount`),
      // пока логин ждёт ответ сети. Раньше запись логина ложилась поверх — на диске
      // оставалась пара из двух сессий. Теперь опоздавшая запись отбрасывается целиком.
      const { persistSessionTokens } = require('@/utils/authTokenStore');
      // Именно `Once`: `jest.clearAllMocks()` не снимает implementation, и запись
      // в общий чокпоинт протекла бы в следующие кейсы.
      loginApi.mockImplementationOnce(async () => {
        await persistSessionTokens('confirm-token', 'confirm-refresh');
        return {
          ok: true,
          user: {
            token: 'login-token',
            refresh: 'login-refresh',
            id: 5,
            name: 'Логин',
            email: 'login@example.com',
            is_superuser: false,
          },
        };
      });

      await expect(useAuthStore.getState().login('login@example.com', 'pass')).resolves.toMatchObject({ ok: false });

      expect(setSecureItem).toHaveBeenCalledWith('userToken', 'confirm-token');
      expect(setSecureItem).toHaveBeenCalledWith('refreshToken', 'confirm-refresh');
      expect(setSecureItem).not.toHaveBeenCalledWith('userToken', 'login-token');
      expect(setSecureItem).not.toHaveBeenCalledWith('refreshToken', 'login-refresh');
      // Свою сессию логин не поднимает: креды на диске принадлежат не ему.
      expect(setStorageBatch).not.toHaveBeenCalled();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('logout во время in-flight логина по-прежнему полностью откатывает креды', async () => {
      // Регресс #1462/#1469: при реальной разлогинке epoch тоже меняется, и откат
      // обязан очистить и secure-токены, и storage-ключи наполовину записанной сессии.
      loginApi.mockResolvedValue({
        ok: true,
        user: {
            token: 'login-token',
            id: 5,
            name: 'Логин',
            email: 'login@example.com',
            is_superuser: false,
        },
      });
      fetchUserProfile.mockImplementationOnce(async () => {
        useAuthStore.getState().invalidateAuthState();
        return null;
      });

      await expect(useAuthStore.getState().login('login@example.com', 'pass')).resolves.toMatchObject({ ok: false });

      expect(removeSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
      expect(removeStorageBatch).toHaveBeenCalledWith(['userName', 'isSuperuser', 'userId', 'userAvatar']);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe('loginWithApple', () => {
    const appleCredential = {
      identityToken: 'apple-identity-token',
      authorizationCode: 'one-time-code',
      givenName: 'Apple',
      familyName: 'User',
    };

    it('кладёт сессию в Keychain и поднимает состояние', async () => {
      appleAuthApi.mockResolvedValue({
        status: 'authenticated',
        user: {
          token: 'apple-session-token',
          refresh: 'apple-refresh',
          id: 77,
          name: 'Apple User',
          email: 'apple@example.com',
          is_superuser: false,
        },
      });
      fetchUserProfile.mockResolvedValue({ first_name: 'Apple', last_name: 'User', avatar: null });

      await expect(useAuthStore.getState().loginWithApple(appleCredential, '1')).resolves.toMatchObject({
        status: 'authenticated',
      });

      expect(appleAuthApi).toHaveBeenCalledWith(appleCredential, '1');
      expect(setSecureItem).toHaveBeenCalledWith('userToken', 'apple-session-token');
      expect(setSecureItem).toHaveBeenCalledWith('refreshToken', 'apple-refresh');
      expect(useAuthStore.getState()).toEqual(expect.objectContaining({
        isAuthenticated: true,
        userId: '77',
        username: 'Apple User',
      }));
    });

    it('на ошибке сервера не оставляет частичную сессию', async () => {
      appleAuthApi.mockResolvedValue({
        status: 'error',
        errorCode: 'apple_account_disabled',
        message: 'disabled',
      });

      await expect(useAuthStore.getState().loginWithApple(appleCredential, '1')).resolves.toMatchObject({
        status: 'error',
        errorCode: 'apple_account_disabled',
      });

      expect(setSecureItem).not.toHaveBeenCalled();
      expect(setStorageBatch).not.toHaveBeenCalled();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('logout во время входа откатывает записанные креды', async () => {
      appleAuthApi.mockResolvedValue({
        status: 'authenticated',
        user: {
          token: 'apple-session-token',
          id: 77,
          name: 'Apple User',
          email: 'apple@example.com',
          is_superuser: false,
        },
      });
      // Профиль резолвится уже после того, как параллельный logout сдвинул epoch.
      fetchUserProfile.mockImplementationOnce(async () => {
        useAuthStore.getState().invalidateAuthState();
        return null;
      });

      await expect(useAuthStore.getState().loginWithApple(appleCredential, '1')).resolves.toMatchObject({
        status: 'error',
      });

      expect(removeSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('подтверждение почты во время соц-входа не стирает свежую сессию (#1469)', async () => {
      // Тот же гард на общем пути applySocialSession (Google/Facebook/Apple):
      // проигравший гонку соц-вход не откатывает креды подтверждённой сессии.
      appleAuthApi.mockResolvedValue({
        status: 'authenticated',
        user: {
          token: 'apple-session-token',
          id: 77,
          name: 'Apple User',
          email: 'apple@example.com',
          is_superuser: false,
        },
      });
      fetchUserProfile.mockImplementationOnce(async () => {
        // An ordinary confirmation cannot race this publication. Retain the
        // adversarial out-of-band metadata update to exercise the old rollback
        // regression, but model the actual private principal independently.
        expect(beginAccountConfirmationPublication()).toBeNull();
        useAuthStore.getState().applyConfirmedAccountSession({ userId: '99', userName: 'Ирина' });
        fetchAuthSessionIdentityApi.mockResolvedValueOnce('99');
        return null;
      });

      await expect(useAuthStore.getState().loginWithApple(appleCredential, '1')).resolves.toMatchObject({
        status: 'error',
      });

      expect(removeSecureItems).not.toHaveBeenCalledWith(['userToken', 'refreshToken']);
      expect(removeStorageBatch).not.toHaveBeenCalled();
      expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.userId).toBe('99');
    });

    it('исключение внутри адаптера не роняет вход', async () => {
      appleAuthApi.mockRejectedValue(new Error('boom'));

      await expect(useAuthStore.getState().loginWithApple(appleCredential, '1')).resolves.toMatchObject({
        status: 'error',
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe('loginWithFacebook', () => {
    it('uses the server session payload and never persists a Facebook credential on web', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      facebookAuthApi.mockResolvedValue({
        status: 'authenticated',
        user: {
          token: 'server-cookie-mirror',
          id: 91,
          name: 'Facebook User',
          email: 'facebook@example.com',
          is_superuser: false,
        },
      });
      fetchAuthSessionIdentityApi.mockResolvedValueOnce('91');
      fetchUserProfile.mockResolvedValue({ first_name: 'Facebook', last_name: 'User', avatar: null });

      await expect(useAuthStore.getState().loginWithFacebook({ kind: 'access_token', accessToken: 'short-lived-facebook-token' })).resolves.toMatchObject({
        status: 'authenticated',
      });

      expect(facebookAuthApi).toHaveBeenCalledWith({ kind: 'access_token', accessToken: 'short-lived-facebook-token' }, undefined);
      expect(setSecureItem).not.toHaveBeenCalled();
      expect(useAuthStore.getState()).toEqual(expect.objectContaining({
        isAuthenticated: true,
        userId: '91',
        username: 'Facebook User',
      }));
      expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
    });

    it('keeps completion state unauthenticated and does not persist it', async () => {
      facebookAuthApi.mockResolvedValue({
        status: 'email_completion_required',
        completionHandle: 'opaque-handle',
        reasonCode: 'facebook_primary_email_unavailable',
        expiresIn: 900,
      });

      await expect(useAuthStore.getState().loginWithFacebook({ kind: 'access_token', accessToken: 'valid-no-email' })).resolves.toMatchObject({
        status: 'email_completion_required',
        completionHandle: 'opaque-handle',
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(setStorageBatch).not.toHaveBeenCalled();
    });

    it('starts completion and finalizes the confirmed session through the shared path', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      startFacebookEmailCompletionApi.mockResolvedValue({ status: 'verification_sent' });
      confirmFacebookEmailCompletionApi.mockResolvedValue({
        status: 'authenticated',
        user: {
          token: 'server-cookie-mirror',
          id: 92,
          name: 'Completed Facebook User',
          email: 'completed@example.com',
          is_superuser: false,
        },
      });
      // resolveAuthDisplayName предпочитает имя профиля серверному user.name —
      // мок профиля должен складываться в ожидаемый username
      fetchAuthSessionIdentityApi.mockResolvedValueOnce('92');
      fetchUserProfile.mockResolvedValue({ first_name: 'Completed', last_name: 'Facebook User', avatar: null });

      await expect(
        useAuthStore.getState().startFacebookEmailCompletion('opaque-handle', 'completed@example.com'),
      ).resolves.toEqual({ status: 'verification_sent' });
      await expect(
        useAuthStore.getState().confirmFacebookEmailCompletion('opaque-handle', '123456'),
      ).resolves.toMatchObject({ status: 'authenticated' });

      expect(useAuthStore.getState()).toEqual(expect.objectContaining({
        isAuthenticated: true,
        userId: '92',
        username: 'Completed Facebook User',
      }));
      expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
      expect(setSecureItem).not.toHaveBeenCalled();
    });

    // Задача: Facebook-ветки не проходили через authFailureFromError в отличие
    // от Apple/Google — исключение адаптера возвращалось с голым текстом и без
    // `reason`, поэтому форма не могла отличить обрыв связи от отказа сервера.
    it('исключение внутри адаптера возвращает reason из общей таксономии, как у Apple', async () => {
      facebookAuthApi.mockRejectedValue(new Error('boom'));

      await expect(useAuthStore.getState().loginWithFacebook({ kind: 'access_token', accessToken: 'short-lived-facebook-token' })).resolves.toMatchObject({
        status: 'error',
        reason: 'unknown',
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('startFacebookEmailCompletion: исключение адаптера тоже несёт reason', async () => {
      startFacebookEmailCompletionApi.mockRejectedValue(new Error('boom'));

      await expect(
        useAuthStore.getState().startFacebookEmailCompletion('opaque-handle', 'completed@example.com'),
      ).resolves.toMatchObject({ status: 'error', reason: 'unknown' });
    });
  });

  describe('logout', () => {
    it('unregisters the device with native credentials intact while ordinary owner scope is closed', async () => {
      useAuthStore.setState({ isAuthenticated: true, userId: '1', username: 'X', authReady: true });
      const credentialPair = new Map([
        ['userToken', 'fixture-old-access'], ['refreshToken', 'fixture-old-refresh'],
      ]);
      // A stateful synthetic secure store proves this is a real pre-existing pair,
      // not merely a raw Zustand owner with no credential to unregister.
      getSecureItem.mockImplementation(async (key: string) => credentialPair.get(key) ?? null);
      removeSecureItems.mockImplementation(async (keys: string[]) => {
        keys.forEach(key => credentialPair.delete(key));
      });
      const mark = getSessionWriteMark();
      const order: string[] = [];
      try {
        expect(await getSecureItem('userToken')).toBe('fixture-old-access');
        expect(await getSecureItem('refreshToken')).toBe('fixture-old-refresh');
        mockUnregisterPushBeforeLogout.mockImplementationOnce(async () => {
          // The facade deliberately hides the owner during logout, but the
          // dedicated cleanup transport still has the old native credential.
          expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null });
          expect(getSessionWriteMark()).toBe(mark);
          expect(removeSecureItems).not.toHaveBeenCalled();
          expect(await getSecureItem('userToken')).toBe('fixture-old-access');
          expect(await getSecureItem('refreshToken')).toBe('fixture-old-refresh');
          order.push('push-unregister');
          return true;
        });
        logoutApi.mockImplementationOnce(async () => {
          expect(useAuthStore.getState().isAuthenticated).toBe(false);
          order.push('session-logout');
        });
        await act(() => useAuthStore.getState().logout());
        expect(order).toEqual(['push-unregister', 'session-logout']);
        expect(mockUnregisterPushBeforeLogout).toHaveBeenCalledTimes(1);
        expect(removeSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
        expect(await getSecureItem('userToken')).toBeNull();
        expect(await getSecureItem('refreshToken')).toBeNull();
        expect(getSessionWriteMark()).toBeGreaterThan(mark);
      } finally {
        getSecureItem.mockResolvedValue(null);
        removeSecureItems.mockResolvedValue(undefined);
      }
    });

    it('clears auth state', async () => {
      useAuthStore.setState({ isAuthenticated: true, userId: '1', username: 'X' });

      logoutApi.mockResolvedValue(undefined);

      await act(() => useAuthStore.getState().logout());

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.userId).toBeNull();
    });

    it('still clears state even if logoutApi fails', async () => {
      useAuthStore.setState({ isAuthenticated: true, userId: '1' });
      logoutApi.mockRejectedValue(new Error('server down'));

      await act(() => useAuthStore.getState().logout());
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('reports incomplete native logout if token revocation cannot be persisted', async () => {
      useAuthStore.setState({ isAuthenticated: true, userId: '1' });
      logoutApi.mockResolvedValueOnce(undefined);
      removeSecureItems.mockRejectedValueOnce(new Error('storage unavailable'));

      await act(async () => {
        expect(await useAuthStore.getState().logout()).toBe(false);
      });

      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null });
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    });

    it('keeps the web session visible until the cookie logout succeeds', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      useAuthStore.setState({ isAuthenticated: true, userId: '1' });
      jest.mocked(clearLegacyCookie).mockRejectedValueOnce(new Error('server down')).mockResolvedValueOnce(true);
      fetchAuthSessionIdentityApi.mockResolvedValueOnce('1');

      await act(async () => {
        expect(await useAuthStore.getState().logout()).toBe(false);
      });
      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, userId: '1' });
      expect(removeStorageBatch).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
        type: 'error', text1: i18nT('errorsStatic:api.auth.cleanupIncomplete'),
        action: expect.objectContaining({ onPress: expect.any(Function) }), until: expect.any(AbortSignal),
      }));

      await act(async () => {
        expect(await useAuthStore.getState().logout()).toBe(true);
      });
      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null });
    });

    it('keeps recovery closed after a double failure and retries only after logout settles', async () => {
      useAuthStore.setState({ isAuthenticated: true, userId: '1', authReady: true });
      await writeBinding({ owner: '1', loginId: 'ea5053f7-ee54-4561-a175-b7a5cfa7dc92', proof: 'fixture' });
      vault.deleteItemAsync.mockRejectedValueOnce(new Error('locked'));
      let repeat!: (value: boolean) => void;
      jest.mocked(confirmAction).mockImplementationOnce(() => new Promise(resolve => { repeat = resolve; }));
      await act(async () => { expect(await useAuthStore.getState().logout()).toBe(false); });
      expect(recoveryGeneration()).toBeNull();
      expect(removeSecureItems).not.toHaveBeenCalled();
      expect(logoutApi).not.toHaveBeenCalled();
      await act(async () => { repeat(true); await flushPromises(); });
      expect(removeSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, authReady: true });
    });

    it('does not open a second dialog over a locked biometric prompt', async () => {
      useAuthStore.setState({ isAuthenticated: true, userId: '1', authReady: true });
      vault.deleteItemAsync.mockRejectedValueOnce(new Error('locked'));
      logoutApi.mockRejectedValueOnce(new Error('offline'));
      await act(async () => { expect(await useAuthStore.getState().logout({ inlineFailure: true })).toBe(false); });
      expect(confirmAction).not.toHaveBeenCalled();
      expect(removeSecureItems).not.toHaveBeenCalled();
    });

    it('clears web state after confirmed account deletion without another logout request', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      useAuthStore.setState({ isAuthenticated: true, userId: '1' });

      await act(async () => {
        expect(await useAuthStore.getState().logout({ serverAlreadyRevoked: true })).toBe(true);
      });
      expect(logoutApi).not.toHaveBeenCalled();
      expect(mockUnregisterPushBeforeLogout).not.toHaveBeenCalled();
      expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null });
    });

    it('shares a single web logout request across overlapping actions', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      useAuthStore.setState({ isAuthenticated: true, userId: '1' });
      jest.mocked(clearLegacyCookie).mockResolvedValueOnce(true);

      await act(async () => {
        const first = useAuthStore.getState().logout();
        const second = useAuthStore.getState().logout();
        expect(second).toBe(first);
        await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
      });
      expect(clearLegacyCookie).toHaveBeenCalledTimes(1);
      expect(clearLegacyCookie).toHaveBeenCalledWith('1');
      expect(logoutApi).not.toHaveBeenCalled();
      expect(mockUnregisterPushBeforeLogout).not.toHaveBeenCalled();
    });
  });

  // #2042: стор отдаёт форме результат слоя api как есть — успех/отказ решает
  // статус ответа, а не текст, по которому форма раньше угадывала ошибку.
  describe('sendPassword', () => {
    it('passes the neutral success outcome through', async () => {
      const success = { ok: true, message: 'Если аккаунт с такой почтой существует, мы отправили письмо.' };
      resetPasswordLinkApi.mockResolvedValue(success);

      const result = await useAuthStore.getState().sendPassword('a@b.com');
      expect(result).toEqual(success);
    });

    it('passes the rejection outcome through', async () => {
      const failure = { ok: false, reason: 'rejected', message: 'Введите корректный email' };
      resetPasswordLinkApi.mockResolvedValue(failure);

      const result = await useAuthStore.getState().sendPassword('a@b.com');
      expect(result).toEqual(failure);
    });

    it('returns an unknown failure when the api throws', async () => {
      resetPasswordLinkApi.mockRejectedValue(new Error('fail'));

      const result = await useAuthStore.getState().sendPassword('a@b.com');
      expect(result).toEqual({ ok: false, reason: 'unknown', message: 'Произошла ошибка. Попробуйте ещё раз.' });
    });
  });

  describe('setNewPassword', () => {
    it('delegates to setNewPasswordApi', async () => {
      setNewPasswordApi.mockResolvedValue(true);

      const result = await useAuthStore.getState().setNewPassword('tok', 'newpass');
      expect(result).toBe(true);
      expect(setNewPasswordApi).toHaveBeenCalledWith('tok', 'newpass');
    });
  });
});


describe('#5357 credential publication scope', () => {
  const { captureSettingsOwnerScope } = require('@/utils/settingsOwnerScope') as typeof import('@/utils/settingsOwnerScope');
  const { isAuthTransitionBlocked } = require('@/utils/authTransition') as typeof import('@/utils/authTransition');
  const sessionB = { token: 'fixture-B', refresh: 'fixture-B-refresh', id: 2, name: 'B', email: 'b@example.invalid', is_superuser: false };
  const loginAsB = () => useAuthStore.getState().login('b@example.invalid', 'fixture-password');
  const setOwnerA = () => useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '1' });

  it('blocks existing and newly captured scopes through partial native token pair and owner publication', async () => {
    setOwnerA();
    const old = captureSettingsOwnerScope('1');
    expect(old?.isCurrent()).toBe(true);
    let releaseRefresh: () => void = () => undefined;
    let releaseProfile: (value: null) => void = () => undefined;
    loginApi.mockResolvedValueOnce({ ok: true, user: sessionB });
    setSecureItem.mockResolvedValueOnce(undefined).mockImplementationOnce(() => new Promise<void>(resolve => { releaseRefresh = resolve; }));
    fetchUserProfile.mockImplementationOnce(() => new Promise<null>(resolve => { releaseProfile = resolve; }));
    const identities: Array<string | null> = [];
    const unsubscribe = useAuthStore.subscribe(state => identities.push(state.userId));
    const login = loginAsB();
    expect(isAuthTransitionBlocked()).toBe(true);
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null, authReady: false });
    expect(identities).toEqual([null]);
    await flushPromises();
    expect(setSecureItem).toHaveBeenCalledWith('userToken', sessionB.token);
    expect(setSecureItem).toHaveBeenCalledWith('refreshToken', sessionB.refresh);
    expect(old?.isCurrent()).toBe(false);
    expect(captureSettingsOwnerScope('1')).toBeNull();
    expect(captureSettingsOwnerScope('2')).toBeNull();
    // The second issuing action cannot race cookie/credential publication.
    await expect(loginAsB()).resolves.toMatchObject({ ok: false });
    expect(loginApi).toHaveBeenCalledTimes(1);
    releaseRefresh(); await flushPromises();
    expect(fetchUserProfile).toHaveBeenCalledWith('2', expect.objectContaining({kind:'owner-publication', owner:'2'}));
    expect(useAuthStore.getState().userId).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(captureSettingsOwnerScope('1')).toBeNull();
    releaseProfile(null);
    await expect(login).resolves.toEqual({ ok: true });
    expect(captureSettingsOwnerScope('2')?.isCurrent()).toBe(true);
    expect(identities).not.toContain('1');
    expect(identities.at(-1)).toBe('2');
    unsubscribe();
    expect(old?.isCurrent()).toBe(false);
    setSecureItem.mockResolvedValue(undefined);
  });

  it('blocks web old owner from before response body through profile; an ambiguous failure must prove actual owner', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    setOwnerA();
    const old = captureSettingsOwnerScope('1');
    let finishLogin: (outcome: unknown) => void = () => undefined;
    loginApi.mockReturnValueOnce(new Promise(resolve => { finishLogin = resolve; }));
    const login = loginAsB(); await flushPromises();
    expect(old?.isCurrent()).toBe(false);
    expect(captureSettingsOwnerScope('1')).toBeNull();
    // Cookie may already be B, although body failed and UI still says A.
    fetchAuthSessionIdentityApi.mockResolvedValueOnce('2');
    finishLogin({ ok: false, reason: 'network', message: 'fixture' });
    await expect(login).resolves.toMatchObject({ ok: false });
    expect(useAuthStore.getState().userId).toBeNull();
    expect(isAuthTransitionBlocked()).toBe(true);
    expect(captureSettingsOwnerScope('1')).toBeNull();
    expect(captureSettingsOwnerScope('2')).toBeNull();
    // A new explicitly authenticated session can prove and clear uncertainty.
    loginApi.mockResolvedValueOnce({ ok: true, user: sessionB });
    fetchUserProfile.mockResolvedValueOnce(null);
    fetchAuthSessionIdentityApi.mockResolvedValue('2');
    await expect(loginAsB()).resolves.toEqual({ ok: true });
    expect(captureSettingsOwnerScope('2')?.isCurrent()).toBe(true);
  });

  it.each(['background', 'explicit'])('#5477 guards an in-memory selection on %s sign-in', async entry => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    const { editGuestTravels, transferGuestTravels } = require('@/hooks/guestTravelTransfer') as typeof import('@/hooks/guestTravelTransfer');
    const { readGuestTravels } = require('@/utils/guestTravelFavorites') as typeof import('@/utils/guestTravelFavorites');
    const identity = jest.spyOn(require('@/api/authIdentity'), 'fetchAuthSessionIdentityApi').mockResolvedValue('2');
    const mark = jest.spyOn(require('@/api/travelsFavorites'), 'markTravelAsFavorite').mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, 'locks');
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {
      request: (_key: string, run: () => void) => Promise.resolve().then(run),
    } });
    try {
      await editGuestTravels(7, { type: 'travel', id: 7, title: 'Гродно', addedAt: 12, url: '/travels/grodno' });
      fetchAuthSessionIdentityApi.mockResolvedValue('2');
      fetchUserProfile.mockResolvedValue({ first_name: 'B' });
      if (entry === 'background') {
        // AuthContext receives storage:userId from a different browser tab.
        getStorageBatch.mockResolvedValue({ userId: '2', userName: 'B' });
        await useAuthStore.getState().checkAuthentication();
      } else {
        loginApi.mockResolvedValueOnce({ ok: true, user: sessionB });
        await expect(loginAsB()).resolves.toEqual({ ok: true });
      }
      expect(useAuthStore.getState().userId).toBe('2');
      const offer = jest.fn();
      const error = jest.fn();
      await transferGuestTravels('2', error, offer);
      expect(identity).toHaveBeenCalledTimes(entry === 'background' ? 0 : 1);
      expect(mark).toHaveBeenCalledTimes(entry === 'background' ? 0 : 1);
      expect(readGuestTravels()).toHaveLength(entry === 'background' ? 1 : 0);
      expect(offer).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally {
      identity.mockRestore();
      mark.mockRestore();
      if (original) Object.defineProperty(navigator, 'locks', original);
      else Reflect.deleteProperty(navigator, 'locks');
      window.localStorage.clear();
    }
  });

  it.each(['header', 'registration', 'restore'])('#5477 offers a saved list after reload only on explicit entry via %s', async entry => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    const { transferGuestTravels } = require('@/hooks/guestTravelTransfer') as typeof import('@/hooks/guestTravelTransfer');
    const { readGuestTravels } = require('@/utils/guestTravelFavorites') as typeof import('@/utils/guestTravelFavorites');
    // Simulate the previous search page's runtime. Its in-memory grant is lost.
    await jest.isolateModulesAsync(async () => {
      const { editTravelList } = require('@/utils/guestTravelFavorites') as typeof import('@/utils/guestTravelFavorites');
      await editTravelList(7, { type: 'travel', id: 7, title: 'Гродно', addedAt: 12, url: '/travels/grodno' }, () => true);
    });
    try {
      expect(readGuestTravels()).toHaveLength(1);
      fetchAuthSessionIdentityApi.mockResolvedValue('2');
      fetchUserProfile.mockResolvedValue({ first_name: 'B' });
      if (entry === 'header') {
        loginApi.mockResolvedValueOnce({ ok: true, user: sessionB });
        await expect(loginAsB()).resolves.toEqual({ ok: true });
      } else if (entry === 'registration') {
        const publication = beginAccountConfirmationPublication()!;
        await publication.prepare();
        useAuthStore.getState().applyConfirmedAccountSession({ userId: '2', userName: 'B' });
        expect(await publication.finish(true)).toBe(true);
      } else {
        getStorageBatch.mockResolvedValue({ userId: '2', userName: 'B' });
        await useAuthStore.getState().checkAuthentication();
      }
      expect(useAuthStore.getState().userId).toBe('2');
      const offer = jest.fn();
      const error = jest.fn();
      await transferGuestTravels('2', error, offer);
      await transferGuestTravels('2', error, offer);
      expect(offer).toHaveBeenCalledTimes(entry === 'restore' ? 0 : 1);
      expect(readGuestTravels()).toHaveLength(1);
      expect(error).not.toHaveBeenCalled();
    } finally { window.localStorage.clear(); }
  });

  it('web restore rejects different private principal instead of consulting cached old public profile', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    setOwnerA();
    getStorageBatch.mockResolvedValue({ userId: '1', userName: 'Old A' });
    fetchAuthSessionIdentityApi.mockResolvedValue('2');
    await useAuthStore.getState().checkAuthentication();
    expect(fetchUserProfile).not.toHaveBeenCalled();
    expect(useAuthStore.getState().userId).toBeNull();
    expect(isAuthTransitionBlocked()).toBe(true);
  });
});


test('#5357 cold native B token with A metadata never authorizes or loads A public profile', async () => {
  const { captureSettingsOwnerScope } = require('@/utils/settingsOwnerScope') as typeof import('@/utils/settingsOwnerScope');
  const { isAuthTransitionBlocked } = require('@/utils/authTransition') as typeof import('@/utils/authTransition');
  getSecureItem.mockResolvedValue('fixture-token-B');
  getStorageBatch.mockResolvedValue({ userId: '1', userName: 'Old A', isSuperuser: 'true' });
  fetchAuthSessionIdentityApi.mockResolvedValue('2');
  await useAuthStore.getState().checkAuthentication();
  expect(fetchUserProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null, isSuperuser: false });
  expect(captureSettingsOwnerScope('1')).toBeNull();
  expect(captureSettingsOwnerScope('2')).toBeNull();
  expect(isAuthTransitionBlocked()).toBe(true);
});

test('#5357 offline native cached identity is display-only until private owner proof succeeds', async () => {
  const { captureSettingsOwnerScope } = require('@/utils/settingsOwnerScope') as typeof import('@/utils/settingsOwnerScope');
  getSecureItem.mockResolvedValue('fixture-token-A');
  getStorageBatch.mockResolvedValue({ userId: '1', userName: 'Cached A', isSuperuser: 'true' });
  fetchAuthSessionIdentityApi.mockRejectedValueOnce(new Error('offline fixture'));
  await useAuthStore.getState().checkAuthentication();
  expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null, username: '', isSuperuser: false });
  expect(removeStorageBatch).not.toHaveBeenCalled();
  expect(captureSettingsOwnerScope('1')).toBeNull();
  expect(fetchUserProfile).not.toHaveBeenCalled();
  fetchAuthSessionIdentityApi.mockResolvedValue('1');
  fetchUserProfile.mockResolvedValueOnce(null);
  await useAuthStore.getState().checkAuthentication();
  expect(captureSettingsOwnerScope('1')?.isCurrent()).toBe(true);
});


test.each([null, '2'] as const)('#5357 web no metadata: actual private principal %s controls guest readiness without adopting cookie owner', async actual => {
  const { isAuthTransitionBlocked } = require('@/utils/authTransition') as typeof import('@/utils/authTransition');
  const { catalogMarkerViewerKey, PENDING_MARKER_VIEWER } = require('@/hooks/map/useCatalogMarkerViewer') as typeof import('@/hooks/map/useCatalogMarkerViewer');
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  document.cookie = 'csrftoken=fixture; path=/';
  getStorageBatch.mockResolvedValue({});
  fetchAuthSessionIdentityApi.mockResolvedValue(actual);
  await useAuthStore.getState().checkAuthentication();
  expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
  expect(fetchUserProfile).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({ authReady:true, isAuthenticated:false, userId:null });
  expect(isAuthTransitionBlocked()).toBe(actual !== null);
  expect(catalogMarkerViewerKey()).toBe(actual === null ? 'guest' : PENDING_MARKER_VIEWER);
});

describe('#5435 web guest without any session evidence', () => {
  const { beginAuthPublication, getAuthTransitionRevision, holdAuthCredentialWrite, isAuthTransitionBlocked } =
    require('@/utils/authTransition') as typeof import('@/utils/authTransition');
  const dropCsrf = () => { document.cookie = 'csrftoken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'; };

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    dropCsrf();
    getStorageBatch.mockResolvedValue({});
    fetchAuthSessionIdentityApi.mockResolvedValue(null);
  });
  afterEach(dropCsrf);

  test('settles without a session probe and without invalidating reads already in flight', async () => {
    const revision = getAuthTransitionRevision();
    await useAuthStore.getState().checkAuthentication();
    expect(fetchAuthSessionIdentityApi).not.toHaveBeenCalled();
    expect(getAuthTransitionRevision()).toBe(revision);
    expect(useAuthStore.getState()).toMatchObject({ authReady: true, isAuthenticated: false, userId: null });
  });

  // Соседняя вкладка сменила вход: проверка находит другого владельца, и чтение прежнего ему не отдаётся.
  test.each([
    ['another owner', '1', false, '2', 1],
    ['another owner after a sign-out', '1', true, '2', 1],
    ['the same owner', '1', false, '1', 2],
    ['the first owner after a cold start', null, false, '1', 2],
  ])('a dropped read after a check that found %s', async (_name, before, signsOut, after, calls) => {
    document.cookie = 'csrftoken=fixture; path=/';
    const { authTransitionAbort, readThroughAuthVerification } =
      require('@/utils/authTransition') as typeof import('@/utils/authTransition');
    useAuthStore.setState({ isAuthenticated: Boolean(before), userId: before });
    getStorageBatch.mockResolvedValue({ userId: after });
    fetchAuthSessionIdentityApi.mockResolvedValue(after);
    fetchUserProfile.mockResolvedValue({ id: Number(after) });
    let drop = () => undefined as void;
    const read = jest.fn().mockResolvedValue('answer').mockImplementationOnce(
      () => new Promise((_resolve, reject) => { drop = () => reject(authTransitionAbort()); }));
    const outcome = readThroughAuthVerification(read).catch(() => 'canceled');
    if (signsOut) useAuthStore.getState().invalidateAuthState();
    const check = useAuthStore.getState().checkAuthentication();
    drop();
    await check;
    expect(useAuthStore.getState().userId).toBe(after);
    expect(await outcome).toBe(calls === 1 ? 'canceled' : 'answer');
    expect(read).toHaveBeenCalledTimes(calls);
  });

  test('stored owner metadata still requires the private proof', async () => {
    getStorageBatch.mockResolvedValue({ userId: '1' });
    await useAuthStore.getState().checkAuthentication();
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
  });

  test('a session that appears while storage is read is verified, never published as a guest', async () => {
    getStorageBatch.mockImplementationOnce(async () => {
      document.cookie = 'csrftoken=fixture; path=/';
      return {};
    });
    fetchAuthSessionIdentityApi.mockResolvedValue('2');
    await useAuthStore.getState().checkAuthentication();
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
    expect(isAuthTransitionBlocked()).toBe(true);
  });

  test('a sign-in started while storage is read is neither refused nor overwritten', async () => {
    let releaseStorage: (value: Record<string, never>) => void = () => undefined;
    getStorageBatch.mockImplementationOnce(() => new Promise((resolve) => { releaseStorage = resolve; }));
    const check = useAuthStore.getState().checkAuthentication();
    const lease = beginAuthPublication();
    expect(lease).not.toBeNull();
    useAuthStore.setState({ isAuthenticated: true, userId: '7', authReady: true });
    document.cookie = 'csrftoken=fixture; path=/';
    fetchAuthSessionIdentityApi.mockResolvedValue('7');
    getStorageBatch.mockResolvedValue({ userId: '7' });
    releaseStorage({});
    lease?.finish(true);
    await check;
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, userId: '7' });
  });

  test('an uncertain credential write cannot be reopened by the shortcut', async () => {
    holdAuthCredentialWrite()(false);
    await useAuthStore.getState().checkAuthentication();
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
  });

  test('a failed storage read falls back to the full check', async () => {
    getStorageBatch.mockRejectedValueOnce(new Error('storage fixture'));
    await useAuthStore.getState().checkAuthentication();
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
  });
});
describe('#5436 background identity recovery', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    document.cookie = 'csrftoken=fixture; path=/';
    getStorageBatch.mockResolvedValue({ userId: '5', userName: 'Fixture' });
    const { resetAuthTransitionForTests } = require('@/utils/authTransition');
    resetAuthTransitionForTests();
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    document.cookie = 'csrftoken=; Max-Age=0; path=/';
  });

  it('keeps metadata and commands closed after unavailable proof, then restores without reload on the scheduled retry', async () => {
    const { canReadPublicAsGuest, isAuthTransitionBlocked } = require('@/utils/authTransition');
    fetchAuthSessionIdentityApi.mockRejectedValueOnce(new Error('503 fixture')).mockResolvedValue('5');
    fetchUserProfile.mockResolvedValue({ id: 5, first_name: 'Fixture' });
    await useAuthStore.getState().checkAuthentication();
    expect(useAuthStore.getState()).toMatchObject({ authReady: true, isAuthenticated: false, userId: null });
    expect(isAuthTransitionBlocked()).toBe(true);
    expect(canReadPublicAsGuest()).toBe(true);
    expect(removeStorageBatch).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(2);
    expect(useAuthStore.getState()).toMatchObject({ authReady: true, isAuthenticated: true, userId: '5' });
    expect(isAuthTransitionBlocked()).toBe(false);
    expect(canReadPublicAsGuest()).toBe(false);
  });

  it('removes shared guest catalogues and projections before publishing the verified owner', async () => {
    const { QueryClient, QueryObserver } = require('@tanstack/react-query');
    const { setActiveQueryClient } = require('@/api/activeQueryClient');
    const { queryKeys } = require('@/api/queryKeys');
    const { resetAuthStoreForTests } = require('@/stores/authStore');
    resetAuthStoreForTests();
    useAuthStore.setState({ isAuthenticated: false, userId: null, authReady: false });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    setActiveQueryClient(client);
    const key = queryKeys.publicTrips({});
    const scope = queryKeys.placesCatalogScope({ lang: 'ru' });
    const blockedGuest = [{ id: 'guest-blocked-organizer' }];
    fetchAuthSessionIdentityApi.mockRejectedValueOnce(new Error('503 fixture')).mockResolvedValue('5');
    fetchUserProfile.mockResolvedValue({ id: 5, first_name: 'Fixture' });
    await useAuthStore.getState().checkAuthentication();
    client.setQueryData(key, blockedGuest);
    client.setQueryData(scope, { count: 99 });
    const read = jest.fn().mockResolvedValue([{ id: 'authenticated-allowed-only' }]);
    const observer = new QueryObserver(client, { queryKey: key, queryFn: read, staleTime: Infinity });
    const unsubscribe = observer.subscribe(() => undefined);
    const firstVerifiedData: unknown[] = [];
    const stopObservation = useAuthStore.subscribe((next: any) => {
      if (next.isAuthenticated) firstVerifiedData.push([client.getQueryData(key), client.getQueryData(scope)]);
    });
    try {
      await useAuthStore.getState().checkAuthentication();
      await jest.advanceTimersByTimeAsync(0);
      expect(firstVerifiedData[0]).toEqual([undefined, undefined]);
      expect(read).toHaveBeenCalledTimes(1);
      expect(client.getQueryData(key)).toEqual([{ id: 'authenticated-allowed-only' }]);
    } finally { stopObservation(); unsubscribe(); client.clear(); setActiveQueryClient(null); }
  });

  it('reports persistent native credential storage outage once across background retries', async () => {
    const { isAuthTransitionBlocked } = require('@/utils/authTransition');
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    getSecureItem.mockRejectedValue(new Error('native credential storage unavailable'));
    await useAuthStore.getState().checkAuthentication();
    await jest.advanceTimersByTimeAsync(6_000);
    expect(readSecureItem).toHaveBeenCalledTimes(3);
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(isAuthTransitionBlocked()).toBe(true);
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, userId: null });
  });

  it('does not let a scheduled retry resurrect an owner after another auth epoch', async () => {
    fetchAuthSessionIdentityApi.mockRejectedValueOnce(new Error('503 fixture')).mockResolvedValue('5');
    await useAuthStore.getState().checkAuthentication();
    useAuthStore.getState().invalidateAuthState();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(fetchAuthSessionIdentityApi).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
