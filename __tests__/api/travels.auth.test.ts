import {
  confirmAccount,
  confirmFacebookEmailCompletionApi,
  facebookAuthApi,
  googleAuthApi,
  loginApi,
  registration,
  resetPasswordLinkApi,
  setNewPasswordApi,
  startFacebookEmailCompletionApi,
  validateWebCookieSessionApi,
  fetchAuthSessionIdentityApi,
} from '@/api/auth';
import { Alert, Platform } from 'react-native';
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition';
import { i18n } from '@/i18n';
import { fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { validatePassword } from '@/utils/aiValidation';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { devError } from '@/utils/logger';
import { setSecureItem } from '@/utils/secureStorage';
import { setStorageBatch, removeStorageBatch } from '@/utils/storageBatch';

jest.mock('expo-secure-store', () => require('../helpers/loginVault'));

jest.mock('react-native', () => ({
  Alert: {
    alert: jest.fn(),
  },
  Platform: { OS: 'ios' },
}));

jest.mock('@/utils/fetchWithTimeout', () => ({
  fetchWithTimeout: jest.fn(),
  fetchStatusWithTimeout: jest.fn(),
  fetchJsonWithTimeout: async (url: string, init: RequestInit, timeout: number, policy: unknown, validate: (r: Response) => void) => {
    if (url.endsWith('/login-installation/')) throw new Error('Legacy API fixture');
    const response = await mockedFetchWithTimeout(url, init, timeout, policy as Parameters<typeof fetchWithTimeout>[3]);
    validate(response);
    return mockedSafeJsonParse(response, {});
  },
}));

jest.mock('@/utils/aiValidation', () => ({
  validatePassword: jest.fn(() => ({ valid: true })),
}));

jest.mock('@/utils/safeJsonParse', () => ({
  safeJsonParse: jest.fn(),
}));

jest.mock('@/utils/logger', () => ({
  devError: jest.fn(),
}));

jest.mock('@/utils/secureStorage', () => ({
  setSecureItem: jest.fn(),
  readSecureItem: jest.fn(),
  removeSecureItems: jest.fn(),
}));

jest.mock('@/utils/storageBatch', () => ({
  setStorageBatch: jest.fn(),
  removeStorageBatch: jest.fn(),
}));

const mockedFetchStatusWithTimeout = fetchStatusWithTimeout as jest.MockedFunction<typeof fetchStatusWithTimeout>;
const mockedFetchWithTimeout = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;
const mockedSafeJsonParse = safeJsonParse as jest.MockedFunction<typeof safeJsonParse>;
const mockedValidatePassword = validatePassword as jest.MockedFunction<typeof validatePassword>;

async function confirmFixture(hash: string) {
  const publication = beginAuthPublication();
  if (!publication) throw new Error('test publication busy');
  try { return await confirmAccount(hash, publication.isCurrent); }
  finally { publication.finish(false); }
}

describe('src/api/auth.ts auth/password API', () => {
  // #1944: Alert следим спаем, а не фабрикой мока модуля: `Alert.alert` в
  // тестовом окружении — обычная функция, и `not.toHaveBeenCalled()` по ней
  // молча падал бы «received value must be a mock».
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    resetAuthTransitionForTests();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  describe('validateWebCookieSessionApi', () => {
    it('probes a private endpoint with cookie credentials on web', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      mockedFetchStatusWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 });

      await expect(validateWebCookieSessionApi()).resolves.toBe(true);

      expect(mockedFetchStatusWithTimeout).toHaveBeenCalledWith(
        expect.stringContaining('/user/me/verifications/'),
        expect.objectContaining({ method: 'GET', credentials: 'include' }),
        expect.any(Number),
      );
    });

    it.each([401, 403])('fails closed for HTTP %s', async (status) => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      mockedFetchStatusWithTimeout.mockResolvedValueOnce({ ok: false, status });

      await expect(validateWebCookieSessionApi()).resolves.toBe(false);
    });

    it('keeps transient probe failures visible', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      mockedFetchStatusWithTimeout.mockResolvedValueOnce({ ok: false, status: 503 });

      await expect(validateWebCookieSessionApi()).rejects.toThrow('Web session probe failed: 503');
    });

    it('body deadline failure stays visible and never reports valid cookie session', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      const timeout = new Error('fixture body deadline'); timeout.name = 'TimeoutError';
      mockedFetchStatusWithTimeout.mockRejectedValueOnce(timeout);
      await expect(validateWebCookieSessionApi()).rejects.toBe(timeout);
      expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    });

    it('native branch does not issue a web-cookie status probe', async () => {
      await expect(validateWebCookieSessionApi()).resolves.toBe(false);
      expect(mockedFetchStatusWithTimeout).not.toHaveBeenCalled();
      expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    });
  });

  describe('#5357 authoritative private principal', () => {
    it('does not infer identity merely from a valid cookie or public metadata', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      mockedFetchWithTimeout.mockResolvedValueOnce({ status: 200, ok: true } as Response);
      mockedSafeJsonParse.mockResolvedValueOnce({ id: 2 });
      await expect(fetchAuthSessionIdentityApi()).resolves.toBe('2');
      expect(mockedFetchWithTimeout).toHaveBeenCalledWith(expect.stringMatching(/\/user\/me\/$/), expect.objectContaining({ method: 'GET', credentials: 'include', cache: 'no-store' }), expect.any(Number), { retry: false, authPurpose: 'identity-proof' });
      expect(mockedFetchStatusWithTimeout).not.toHaveBeenCalled();
      mockedFetchWithTimeout.mockResolvedValueOnce({ status: 200, ok: true } as Response);
      mockedSafeJsonParse.mockResolvedValueOnce({ user: 'wrong field' });
      await expect(fetchAuthSessionIdentityApi()).rejects.toThrow('Session identity verification failed');
      mockedFetchWithTimeout.mockResolvedValueOnce({ status: 401, ok: false } as Response);
      await expect(fetchAuthSessionIdentityApi()).resolves.toBeNull();
    });
  });

  describe('loginApi', () => {
    // #1944: контракт результата — причина отказа вместо `null`, и НИ ОДНОГО Alert:
    // модальное окно поверх текста формы и давало два противоречивых сообщения.
    it('пустой пароль — отказ по сути запроса, без Alert и без запроса', async () => {
      const result = await loginApi('test@example.com', '   ');

      expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Пароль не может быть пустым' });
      expect(fetchWithTimeout).not.toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it('успешный логин возвращает сессию пользователя', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({ token: 't', name: 'User', email: 'e', id: 1, is_superuser: false } as any);

      const result = await loginApi('test@example.com', 'password');

      expect(result).toMatchObject({ ok: true, user: { token: 't', name: 'User' } });
    });

    it('обрыв связи — reason network, текст с диагностическим тегом и без Alert', async () => {
      mockedFetchWithTimeout.mockRejectedValue(new Error('Network request failed'));

      const result = await loginApi('test@example.com', 'password');

      expect(result).toMatchObject({ ok: false, reason: 'network' });
      // Текст про сеть, а не про пароль, и с тегом [host · вид · время] (#1943).
      expect((result as { message: string }).message).toMatch(/интернет/i);
      expect((result as { message: string }).message).toMatch(/\[.+ · .+ · \d{2}:\d{2}:\d{2}Z\]$/);
      expect((result as { message: string }).message).not.toMatch(/парол/i);
      expect(alertSpy).not.toHaveBeenCalled();
      expect(devError).toHaveBeenCalled();
    });

    it('401 от сервера — reason rejected и прежний текст про учётные данные', async () => {
      mockedFetchWithTimeout.mockRejectedValueOnce(new Error('Login failed: 401'));

      const result = await loginApi('test@example.com', 'password');

      expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
      expect(alertSpy).not.toHaveBeenCalled();
    });

    // Баг: тело ответа читалось ПОСЛЕ throw внутри retry, поэтому 401 с
    // `detail` («Аккаунт не активирован…») всегда показывался как «Неверный
    // email или пароль» — реальная причина отказа терялась.
    // #1946: причина по-прежнему доходит, но текстом ПРИЛОЖЕНИЯ (локализуемый
    // ключ), а не сырой русской строкой бэкенда.
    it('401 с detail «не активирован» — локализованный текст приложения про активацию', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        detail: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме',
      } as any);

      const result = await loginApi('test@example.com', 'password');

      expect(result).toEqual({
        ok: false,
        reason: 'rejected',
        message: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме.',
      });
      expect(alertSpy).not.toHaveBeenCalled();
    });

    // #1946: прод отдаёт обычный отказ по паролю в поле `error`, а не `detail`,
    // и ветка `detail ||` делала локализованный ключ недостижимым — EN/BE/UK/PL
    // получали русский текст сервера.
    it('401 с error «Данные входа не корректные» — локализованный ключ, а не строка бэкенда', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        error: 'Данные входа не корректные',
      } as any);

      const result = await loginApi('test@example.com', 'password');

      expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
      expect(alertSpy).not.toHaveBeenCalled();
    });

    // 400 от сериализатора DRF несёт технические тексты полей — их в форму
    // входа тоже не выводим.
    it('400 с произвольным message от бэкенда — локализованный текст про учётные данные', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 400 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        message: 'Enter a valid email address.',
      } as any);

      const result = await loginApi('test@example.com', 'password');

      expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
    });

    // #2042: бэкенд #1993 отдаёт причину отказа машиночитаемым `code`, а
    // активацию раскрывает только после проверки пароля. Текст выбирает `code`;
    // строка `error` рядом с ним — лишь fallback для старого бэкенда без `code`.
    describe('code причины отказа (#2042)', () => {
      const rejectWith = (body: Record<string, unknown>) => {
        mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
        mockedSafeJsonParse.mockResolvedValueOnce(body as any);
      };

      it('неактивный аккаунт с неверным паролем (invalid_credentials) — общий отказ', async () => {
        rejectWith({ code: 'invalid_credentials', error: 'Неверная почта или пароль' });

        const result = await loginApi('inactive@example.com', 'wrong-password');

        expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
      });

      it('неизвестный email (invalid_credentials) — тот же общий отказ', async () => {
        rejectWith({ code: 'invalid_credentials', error: 'Неверная почта или пароль' });

        const result = await loginApi('nobody@example.com', 'password');

        expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
      });

      it('неактивный аккаунт с верным паролем (account_not_activated) — подсказка активации', async () => {
        rejectWith({
          code: 'account_not_activated',
          error: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме',
        });

        const result = await loginApi('inactive@example.com', 'correct-password');

        expect(result).toEqual({
          ok: false,
          reason: 'rejected',
          message: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме.',
        });
      });

      it('code invalid_credentials сильнее противоречащего текста «не активирован»', async () => {
        rejectWith({
          code: 'invalid_credentials',
          error: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме',
        });

        const result = await loginApi('test@example.com', 'password');

        expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
      });

      it('code account_not_activated сильнее противоречащего текста обычного отказа', async () => {
        rejectWith({ code: 'account_not_activated', error: 'Неверная почта или пароль' });

        const result = await loginApi('test@example.com', 'password');

        expect(result).toEqual({
          ok: false,
          reason: 'rejected',
          message: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме.',
        });
      });

      it('незнакомый code — общий отказ, а не подсказка активации по тексту', async () => {
        rejectWith({ code: 'account_locked', detail: 'Аккаунт не активирован' });

        const result = await loginApi('test@example.com', 'password');

        expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
      });
    });

    // #1946: регрессия #1945 наблюдалась ТОЛЬКО вне русской локали, и на RU её
    // не видно: тексты приложения и сервера там почти совпадают (различие —
    // точка в конце), поэтому утечка сырого ответа русскую проверку проходит.
    // Английская локаль делает разницу «ключ приложения против строки бэкенда»
    // однозначной.
    describe('на английской локали', () => {
      beforeEach(async () => {
        await i18n.changeLanguage('en');
      });

      afterEach(async () => {
        await i18n.changeLanguage('ru');
      });

      it('401 «не активирован» — английский текст приложения, а не русская строка сервера', async () => {
        mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
        mockedSafeJsonParse.mockResolvedValueOnce({
          error: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме',
        } as any);

        const result = await loginApi('test@example.com', 'password');

        expect(result).toEqual({
          ok: false,
          reason: 'rejected',
          message: 'Your account is not activated yet. Use the activation link from the email we sent you.',
        });
        expect((result as { message: string }).message).not.toMatch(/[А-Яа-я]/);
      });

      it('401 account_not_activated — английская подсказка активации по code', async () => {
        mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
        mockedSafeJsonParse.mockResolvedValueOnce({
          code: 'account_not_activated',
          error: 'Аккаунт не активирован. Воспользуйтесь ссылкой активации в письме',
        } as any);

        const result = await loginApi('test@example.com', 'password');

        expect(result).toEqual({
          ok: false,
          reason: 'rejected',
          message: 'Your account is not activated yet. Use the activation link from the email we sent you.',
        });
      });

      it('401 invalid_credentials — английский общий отказ, а не русская строка сервера', async () => {
        mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
        mockedSafeJsonParse.mockResolvedValueOnce({
          code: 'invalid_credentials',
          error: 'Неверная почта или пароль',
        } as any);

        const result = await loginApi('test@example.com', 'password');

        expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Invalid email or password' });
      });

      it('401 обычного отказа — английский текст приложения, а не русская строка сервера', async () => {
        mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
        mockedSafeJsonParse.mockResolvedValueOnce({
          error: 'Данные входа не корректные',
        } as any);

        const result = await loginApi('test@example.com', 'password');

        expect(result).toEqual({
          ok: false,
          reason: 'rejected',
          message: 'Invalid email or password',
        });
        expect((result as { message: string }).message).not.toMatch(/[А-Яа-я]/);
      });
    });

    it('401 без тела — падает на прежний текст про учётные данные', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({} as any);

      const result = await loginApi('test@example.com', 'password');

      expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Неверный email или пароль' });
    });

    it('5xx — reason server и текст про недоступность сервиса', async () => {
      mockedFetchWithTimeout.mockRejectedValue(new Error('Login failed: 503'));

      const result = await loginApi('test@example.com', 'password');

      expect(result).toEqual({
        ok: false,
        reason: 'server',
        message: 'Сервис временно недоступен. Попробуйте позже.',
      });
      expect(alertSpy).not.toHaveBeenCalled();
    });

    // code-review-gate P2 (#1945): detail из тела ответа годится ТОЛЬКО для
    // 400/401/403 — это текст для конечного пользователя (активация,
    // блокировка). DRF throttle на 429 отдаёт английское `detail` на языке
    // сервера, для которого на клиенте нет локализатора — его подставлять
    // нельзя, иначе RU/BE/UK/PL пользователь увидит нелокализованный текст.
    it('429 с detail от DRF throttle — НЕ подставляет сырой текст, остаётся reason server', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 429 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        detail: 'Request was throttled. Expected available in 42 seconds.',
      } as any);

      const result = await loginApi('test@example.com', 'password');

      expect(result).toEqual({
        ok: false,
        reason: 'server',
        message: 'Сервис временно недоступен. Попробуйте позже.',
      });
    });
  });

  describe('confirmAccount', () => {
    // #4237: подтверждение ссылки ограничено 5 попытками в минуту.
    it('429 — ошибка лимита со временем повтора, сессия не пишется', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? '30' : null) },
      } as any);

      const attempt = confirmFixture('activation-hash');

      await expect(attempt).rejects.toMatchObject({
        status: 429,
        retryAfterSec: 30,
        message: 'Слишком много запросов. Повторите через 30 секунд.',
      });
      expect(mockedSafeJsonParse).not.toHaveBeenCalled();
      expect(setSecureItem).not.toHaveBeenCalled();
      expect(setStorageBatch).not.toHaveBeenCalled();
    });

    it.each([
      {code:'activation_token_expired',detail:'expired'},
      {non_field_errors:['Не корректное значение ключа активации или данный ключ отсутсвует в системе ']},
      {detail:'Не корректное значение ключа активации или данный ключ отсуттсвует в системе'},
    ])('classifies genuine 400 activation denial as invalidLink without writing auth', async body => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ok:false,status:400} as any);
      mockedSafeJsonParse.mockResolvedValueOnce(body);
      await expect(confirmFixture('activation-hash')).resolves.toEqual({invalidLink:true});
      expect(setSecureItem).not.toHaveBeenCalled();
      expect(setStorageBatch).not.toHaveBeenCalled();
    });

    it.each([
      [503, {}], [503,{code:'activation_token_expired'}], [500,{userToken:'synthetic-invalid',userId:1}],
      [403,{detail:'account disabled'}], [400,{}], [400,{detail:'unknown error'}],
      [200,{}], [202,{code:'password_setup_required'}],
    ])('HTTP %s unknown/malformed response never claims invalid link or installs credentials', async (status,body) => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ok:Number(status)<300,status} as any);
      mockedSafeJsonParse.mockResolvedValueOnce(body);
      await expect(confirmFixture('activation-hash')).rejects.toThrow();
      expect(setSecureItem).not.toHaveBeenCalled();
      expect(setStorageBatch).not.toHaveBeenCalled();
    });

    it('persists non-secret identity metadata for web cookie-session reload', async () => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        userToken: 'opaque-token',
        userName: 'Pending User',
        userId: 42,
      } as any);
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as Response);
      mockedSafeJsonParse.mockResolvedValueOnce({ id: 42 });

      await expect(confirmFixture('activation-hash')).resolves.toMatchObject({ userId: 42 });

      expect(mockedFetchWithTimeout).toHaveBeenCalledWith(
        expect.stringContaining('/user/confirm-registration/'),
        expect.objectContaining({
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify({ hash: 'activation-hash' }),
        }),
        expect.any(Number),
        { retry: false, authPurpose: 'issuance' },
      );
      // #1462: пишем ту же тройку ключей, что и обычный вход, и снимаем аватар
      // предыдущего аккаунта — иначе `checkAuthentication` восстановит чужой.
      expect(setStorageBatch).toHaveBeenCalledWith([
        ['userName', 'Pending User'],
        ['userId', '42'],
        ['isSuperuser', 'false'],
      ]);
      expect(removeStorageBatch).toHaveBeenCalledWith(['userAvatar']);
      expect(setSecureItem).not.toHaveBeenCalled();
    });

    it('preserves native token storage and also persists the confirmation user id', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        userToken: 'native-token',
        refreshToken: 'native-refresh',
        userName: 'Native User',
        userId: '73',
      } as any);

      await confirmFixture('activation-hash');

      expect(setSecureItem).toHaveBeenNthCalledWith(1, 'userToken', 'native-token');
      expect(setSecureItem).toHaveBeenNthCalledWith(2, 'refreshToken', 'native-refresh');
      expect(setStorageBatch).toHaveBeenCalledWith([
        ['userName', 'Native User'],
        ['userId', '73'],
        ['isSuperuser', 'false'],
      ]);
    });

    // #4242: ссылку открыли без куки регистранта — сессии нет, вместо неё токен
    // установки пароля. Ответ отдаётся экрану как есть, ничего не сохраняется.
    it('202 password_setup_required — пробрасывает code и token, сессию не пишет', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 202 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        code: 'password_setup_required',
        detail: 'Set a password',
        password_reset_token: 'reset-token-1',
      } as any);

      await expect(confirmFixture('activation-hash')).resolves.toEqual({
        code: 'password_setup_required',
        detail: 'Set a password',
        password_reset_token: 'reset-token-1',
      });

      expect(setSecureItem).not.toHaveBeenCalled();
      expect(setStorageBatch).not.toHaveBeenCalled();
      expect(removeStorageBatch).not.toHaveBeenCalled();
    });

    it('rejects a token response without the required non-secret user id', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        userToken: 'opaque-token',
        userName: 'Incomplete User',
      } as any);

      await expect(confirmFixture('activation-hash')).rejects.toThrow();

      expect(setSecureItem).not.toHaveBeenCalled();
      expect(setStorageBatch).not.toHaveBeenCalled();
      expect(removeStorageBatch).not.toHaveBeenCalled();
    });
  });

  describe('googleAuthApi', () => {
    it('отправляет trimmed id_token и возвращает данные пользователя', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        token: 'google-token',
        refresh: 'refresh-token',
        name: 'Google User',
        email: 'google@example.com',
        id: 7,
        is_superuser: false,
      } as any);

      const result = await googleAuthApi('  google-id-token  ');

      expect(result).toMatchObject({ ok: true, user: { token: 'google-token', id: 7 } });
      expect(fetchWithTimeout).toHaveBeenCalledWith(
        expect.stringContaining('/user/google-login/'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ id_token: 'google-id-token' }),
        }),
        expect.any(Number),
        { retry: false, authPurpose: 'issuance' },
      );
    });

    // #1946: причина отказа по-прежнему `rejected` (#1944), но текст берётся из
    // i18n. Раньше выигрывал `payload.detail`, а `google_login` отдаёт только
    // англоязычную технику («Google token is invalid», «id_token is required»),
    // и русскоязычный пользователь видел её как сообщение об ошибке входа.
    it('4xx от Google endpoint — отказ по сути запроса с текстом приложения (#1946)', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 400 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({ detail: 'Google token is invalid' } as any);

      const result = await googleAuthApi('expired-token');

      expect(result).toEqual({
        ok: false,
        reason: 'rejected',
        message: 'Не удалось войти через Google.',
      });
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it('401 с технической строкой бэкенда — локализованный текст про аккаунт', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({ error: 'Google email is not verified' } as any);

      const result = await googleAuthApi('unverified-token');

      expect(result).toEqual({
        ok: false,
        reason: 'rejected',
        message: 'Google не подтвердил аккаунт. Попробуйте выбрать аккаунт ещё раз.',
      });
    });

    it('использует понятный fallback для пустого 401 от Google endpoint', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({} as any);

      const result = await googleAuthApi('invalid-token');

      expect(result).toEqual({
        ok: false,
        reason: 'rejected',
        message: 'Google не подтвердил аккаунт. Попробуйте выбрать аккаунт ещё раз.',
      });
    });

    it('обрыв связи — reason network с тегом, без Alert (#1944)', async () => {
      mockedFetchWithTimeout.mockRejectedValue(new Error('Network request failed'));

      const result = await googleAuthApi('google-id-token');

      expect(result).toMatchObject({ ok: false, reason: 'network' });
      expect((result as { message: string }).message).toMatch(/\[.+ · .+ · \d{2}:\d{2}:\d{2}Z\]$/);
      expect(alertSpy).not.toHaveBeenCalled();
      expect(devError).toHaveBeenCalled();
    });

    it('5xx от Google endpoint — reason server', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 503 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({} as any);

      const result = await googleAuthApi('google-id-token');

      expect(result).toMatchObject({ ok: false, reason: 'server' });
    });
  });

  describe('facebookAuthApi', () => {
    it('sends only the trimmed user access token and returns the session payload', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        token: 'server-session-token',
        name: 'Facebook User',
        email: 'facebook@example.com',
        id: 19,
        is_superuser: false,
      } as any);

      await expect(facebookAuthApi({
        kind: 'access_token',
        accessToken: '  short-lived-user-token  ',
      })).resolves.toEqual({
        status: 'authenticated',
        user: expect.objectContaining({ id: 19 }),
      });
      expect(mockedFetchWithTimeout).toHaveBeenCalledWith(
        expect.stringContaining('/user/facebook-login/'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ access_token: 'short-lived-user-token' }),
        }),
        expect.any(Number),
        { retry: false, authPurpose: 'issuance' },
      );
    });

    it('sends the Limited Login OIDC token with the nonce of the attempt', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        token: 'server-session-token',
        name: 'Facebook User',
        email: 'facebook@example.com',
        id: 19,
        is_superuser: false,
      } as any);

      await expect(facebookAuthApi({
        kind: 'authentication_token',
        authenticationToken: '  limited-login-oidc-token  ',
        nonce: '  attempt-nonce  ',
      })).resolves.toEqual({
        status: 'authenticated',
        user: expect.objectContaining({ id: 19 }),
      });
      expect(mockedFetchWithTimeout).toHaveBeenCalledWith(
        expect.stringContaining('/user/facebook-login/'),
        expect.objectContaining({
          method: 'POST',
          // Ровно одна форма credential: access token в это тело не попадает.
          body: JSON.stringify({
            authentication_token: 'limited-login-oidc-token',
            nonce: 'attempt-nonce',
          }),
        }),
        expect.any(Number),
        { retry: false, authPurpose: 'issuance' },
      );
    });

    it('maps a stable backend conflict code to a localized error', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 409 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({ error_code: 'facebook_account_conflict' } as any);

      await expect(facebookAuthApi({ kind: 'access_token', accessToken: 'facebook-token' })).resolves.toEqual({
        status: 'error',
        errorCode: 'facebook_account_conflict',
        // #1944: сервер ответил — это отказ по сути запроса, а не обрыв связи.
        reason: 'rejected',
        message: 'Этот Facebook-аккаунт уже связан с другим пользователем.',
      });
    });

    it('does not call the backend without a Facebook credential', async () => {
      await expect(facebookAuthApi({ kind: 'access_token', accessToken: '   ' })).resolves.toMatchObject({
        status: 'error',
        errorCode: 'access_token_required',
      });
      // Limited Login без nonce — тот же отказ: сервер сверяет nonce с claim
      // токена, и запрос без него заведомо невалиден.
      await expect(facebookAuthApi({
        kind: 'authentication_token',
        authenticationToken: 'oidc-token',
        nonce: '   ',
      })).resolves.toMatchObject({
        status: 'error',
        errorCode: 'access_token_required',
      });
      await expect(facebookAuthApi({
        kind: 'authentication_token',
        authenticationToken: '  ',
        nonce: 'nonce-1',
      })).resolves.toMatchObject({
        status: 'error',
        errorCode: 'access_token_required',
      });
      expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    });

    it('returns the opaque email-completion contract without exposing the user token', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 409 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        error_code: 'facebook_email_completion_required',
        reason_code: 'facebook_primary_email_unavailable',
        completion_handle: 'opaque-completion-handle',
        expires_in: 900,
      } as any);

      await expect(facebookAuthApi({
        kind: 'access_token',
        accessToken: 'sensitive-facebook-token',
      })).resolves.toEqual({
        status: 'email_completion_required',
        reasonCode: 'facebook_primary_email_unavailable',
        completionHandle: 'opaque-completion-handle',
        expiresIn: 900,
        existingAccount: false,
      });
    });

    it('flags an email that already belongs to an unlinked account without a new reason code', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 409 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        error_code: 'facebook_email_completion_required',
        reason_code: 'facebook_primary_email_unavailable',
        completion_handle: 'opaque-completion-handle',
        expires_in: 900,
        existing_account: true,
      } as any);

      await expect(facebookAuthApi({
        kind: 'access_token',
        accessToken: 'sensitive-facebook-token',
      })).resolves.toMatchObject({
        status: 'email_completion_required',
        reasonCode: 'facebook_primary_email_unavailable',
        existingAccount: true,
      });
    });

    it('starts email verification with only the opaque handle and email', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({ verification_sent: true } as any);

      await expect(
        startFacebookEmailCompletionApi('opaque-handle', '  user@example.com  '),
      ).resolves.toEqual({ status: 'verification_sent' });
      expect(mockedFetchWithTimeout).toHaveBeenCalledWith(
        expect.stringContaining('/user/facebook-login/complete/start/'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            completion_handle: 'opaque-handle',
            email: 'user@example.com',
          }),
        }),
        expect.any(Number),
      );
    });

    it('confirms the email code and returns the normal session payload', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200 } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({
        token: 'server-session-token',
        name: 'Facebook User',
        email: 'facebook@example.com',
        id: 19,
        is_superuser: false,
      } as any);

      await expect(
        confirmFacebookEmailCompletionApi('opaque-handle', ' 123456 '),
      ).resolves.toEqual({
        status: 'authenticated',
        user: expect.objectContaining({ id: 19 }),
      });
      expect(mockedFetchWithTimeout).toHaveBeenCalledWith(
        expect.stringContaining('/user/facebook-login/complete/confirm/'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ completion_handle: 'opaque-handle', code: '123456' }),
        }),
        expect.any(Number),
        { retry: false, authPurpose: 'issuance' },
      );
    });

    // #4237: подтверждение кода из письма ограничено 5 попытками в минуту.
    it('429 — «подождите» со временем повтора, а не «код неверный»', async () => {
      mockedFetchWithTimeout.mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? '45' : null) },
      } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({ detail: 'Request was throttled.' } as any);

      await expect(confirmFacebookEmailCompletionApi('opaque-handle', '123456')).resolves.toMatchObject({
        status: 'error',
        message: 'Слишком много запросов. Повторите через 45 секунд.',
      });
    });
  });

  describe('registration', () => {
    it('валидация пароля вызывается и при невалидном пароле возвращает сообщение об ошибке', async () => {
      mockedValidatePassword.mockReturnValueOnce({ valid: false, error: 'bad' } as any);

      const result = await registration({ email: 'e', password: 'p' } as any);

      expect(result).toEqual({ ok: false, reason: 'validation', message: 'bad' });
    });

    // #4232/#4237: регистрация отвечает одинаково для новой и занятой почты и
    // сессию не выдаёт — клиент просит проверить почту и ничего не сохраняет.
    it.each([
      ['новый контракт 201 {code}', { code: 'registration_requested' }],
      ['ответ с токеном (старый бэкенд) тоже не логинит', { token: 't', refresh: 'r', name: 'User', id: 5 }],
    ])('успех (%s) — «проверьте почту», без сессии', async (_name, body) => {
      mockedValidatePassword.mockReturnValueOnce({ valid: true } as any);
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 201 } as any);
      mockedSafeJsonParse.mockResolvedValue(body as any);

      const result = await registration({ email: 'e', password: 'p' } as any);
      mockedSafeJsonParse.mockReset();

      expect(result).toEqual({
        ok: true,
        message: expect.stringContaining('Проверьте почту'),
      });
      expect(setSecureItem).not.toHaveBeenCalled();
      expect(setStorageBatch).not.toHaveBeenCalled();
    });

    describe('отказ (#4237)', () => {
      const reject = async (status: number, body: unknown, retryAfter: string | null = null) => {
        mockedValidatePassword.mockReturnValueOnce({ valid: true } as any);
        mockedFetchWithTimeout.mockResolvedValueOnce({
          ok: false,
          status,
          headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? retryAfter : null) },
        } as any);
        mockedSafeJsonParse.mockResolvedValueOnce(body as any);
        return registration({ email: 'e', password: 'p' } as any);
      };

      it('400 {password: [...]} — все причины Django на языке интерфейса, не общий текст', async () => {
        await expect(reject(400, {
          password: ['This password is too common.', 'The password is too similar to the email.'],
        })).resolves.toEqual({
          ok: false, reason: 'validation',
          message: 'Этот пароль слишком распространён — придумайте другой.\nПароль слишком похож на имя или email.',
        });
      });

      it('400 {password} на английской локали', async () => {
        await i18n.changeLanguage('en');
        try {
          await expect(reject(400, { password: ['This password is too short. It must contain at least 8 characters.'] }))
            .resolves.toEqual({ ok: false, reason: 'validation', message: 'The password is too short. Minimum length: 8.' });
        } finally {
          await i18n.changeLanguage('ru');
        }
      });

      it('старый формат {error: текст} показывается как раньше', async () => {
        await expect(reject(400, { error: 'Пользователь с таким email уже существует' }))
          .resolves.toEqual({ ok: false, reason: 'server', message: 'Пользователь с таким email уже существует' });
      });

      it('код {error: registration_failed} не показывается — общий текст', async () => {
        await expect(reject(400, { error: 'registration_failed' }))
          .resolves.toEqual({ ok: false, reason: 'server', message: 'Ошибка регистрации' });
      });

      it('ошибка поля DRF {email: [...]} локализуется', async () => {
        await expect(reject(400, { email: ['Enter a valid email address.'] }))
          .resolves.toEqual({ ok: false, reason: 'validation', message: 'Введите корректный email' });
      });

      it.each([
        [400, { code: 'email_exists' }, 'email_exists'],
        [409, { error: 'email_exists' }, 'email_exists'],
        [400, { email: ['wrong address'] }, 'validation'],
        [422, { password: ['invalid'] }, 'validation'],
        [400, { code: 'unexpected' }, 'server'],
        [500, { email: ['invalid'], code: 'email_exists' }, 'server'],
        [429, { email: ['invalid'] }, 'throttled'],
      ] as const)('maps %s %j to a safe code', async (status, body, reason) => {
        await expect(reject(status, body)).resolves.toMatchObject({ ok: false, reason });
      });

      it('opts out of 502 retries on the local API proxy', async () => {
        await expect(reject(502, {})).resolves.toMatchObject({ ok: false, reason: 'server' });
        expect(mockedFetchWithTimeout.mock.calls[0][3]).toEqual({ retry: false });
      });

      it('does not replay a registration when the acknowledgement is lost', async () => {
        mockedValidatePassword.mockReturnValueOnce({ valid: true } as any);
        mockedFetchWithTimeout.mockRejectedValueOnce(new TypeError('Network request failed'));
        await expect(registration({ email: 'e', password: 'p' } as any))
          .resolves.toMatchObject({ ok: false, reason: 'network' });
        expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
      });

      it('429 с Retry-After — лимит попыток и время повтора, без повторного запроса', async () => {
        await expect(reject(429, { detail: 'Request was throttled. Expected available in 42 seconds.' }, '42'))
          .resolves.toEqual({ ok: false, reason: 'throttled', message: 'Слишком много запросов. Повторите через 42 секунды.' });
        expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
      });
    });

    // #2739/#2939/#4404: ключи снимков гостевого прогресса едут в теле регистрации.
    it('кладёт ключи снимков квеста, адвента и игр в тело, только когда они есть', async () => {
      mockedValidatePassword.mockReturnValue({ valid: true } as any);
      mockedFetchWithTimeout.mockResolvedValue({ ok: true } as any);
      mockedSafeJsonParse.mockResolvedValue({} as any);
      const bodyOf = (call: number) => JSON.parse(mockedFetchWithTimeout.mock.calls[call][1]!.body as string);
      const before = mockedFetchWithTimeout.mock.calls.length;

      await registration({ email: 'e', password: 'p' } as any, undefined, {
        questHandoffSessionKey: 'q-key',
        adventHandoffSessionKey: 'a-key',
        gamesHandoffSessionKey: 'g-key',
      });
      await registration({ email: 'e', password: 'p' } as any, undefined, { adventHandoffSessionKey: null });

      expect(bodyOf(before)).toMatchObject({
        quest_handoff_session_key: 'q-key',
        advent_handoff_session_key: 'a-key',
        games_handoff_session_key: 'g-key',
      });
      expect(bodyOf(before + 1)).not.toHaveProperty('advent_handoff_session_key');
      expect(bodyOf(before + 1)).not.toHaveProperty('quest_handoff_session_key');
      expect(bodyOf(before + 1)).not.toHaveProperty('games_handoff_session_key');
    });
  });

  // #2042: бэкенд #1993 отвечает на любой корректный email одинаково — 200
  // `{code: "password_reset_requested", message: …}`, есть аккаунт или нет.
  // Успех и ошибку решает статус, а текст всегда свой, локализованный: сырая
  // строка сервера в форму не попадает (#1946).
  describe('resetPasswordLinkApi', () => {
    const NEUTRAL_RU =
      'Если аккаунт с такой почтой существует, мы отправили на неё письмо со ссылкой для сброса пароля.';
    const SERVER_ACK = {
      code: 'password_reset_requested',
      message: 'Если аккаунт с такой почтой существует, письмо отправлено.',
    };

    // Тело отдаём и через фабрику `safeJsonParse`: если реализация снова начнёт
    // читать и показывать `message`/`email[0]` сервера, тест это увидит.
    const respond = (status: number, body: unknown = {}) => {
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: status >= 200 && status < 300, status } as any);
      mockedSafeJsonParse.mockImplementation(async () => body as any);
    };

    afterEach(() => {
      mockedSafeJsonParse.mockReset();
    });

    it('пустой email — отказ rejected без запроса к серверу', async () => {
      await expect(resetPasswordLinkApi('   ')).resolves.toEqual({
        ok: false,
        reason: 'rejected',
        message: 'Email не может быть пустым',
      });
      expect(fetchWithTimeout).not.toHaveBeenCalled();
    });

    it('uses the exact registered mailbox and never repeats the reset request on a 502', async () => {
      respond(502);
      const email = 'oncall=alias@example.com';
      await resetPasswordLinkApi(' ' + email + ' ');
      const [, options, , policy] = mockedFetchWithTimeout.mock.calls[0];
      expect(JSON.parse(String(options?.body))).toEqual({ email });
      expect(policy).toEqual({ retry: false });
    });

    it('известный и неизвестный email — одинаковый нейтральный локализованный успех', async () => {
      respond(200, SERVER_ACK);
      const known = await resetPasswordLinkApi('known@example.com');
      respond(200, SERVER_ACK);
      const unknown = await resetPasswordLinkApi('unknown@example.com');

      expect(known).toEqual({ ok: true, message: NEUTRAL_RU });
      expect(unknown).toEqual(known);
      expect(known.message).not.toBe(SERVER_ACK.message);
    });

    it('успех старого бэкенда без code — та же нейтральная строка, а не его message', async () => {
      respond(200, { message: 'Ссылка для сброса пароля отправлена на почту' });

      await expect(resetPasswordLinkApi('user@example.com')).resolves.toEqual({ ok: true, message: NEUTRAL_RU });
    });

    it('400 некорректного email — локализованная ошибка, а не строка сервера', async () => {
      respond(400, { email: ['Введите правильный адрес электронной почты.'] });

      await expect(resetPasswordLinkApi('bad@')).resolves.toEqual({
        ok: false,
        reason: 'rejected',
        message: 'Введите корректный email',
      });
    });

    it('429 — reason server и текст про слишком частые попытки', async () => {
      respond(429, { detail: 'Request was throttled. Expected available in 42 seconds.' });

      await expect(resetPasswordLinkApi('user@example.com')).resolves.toEqual({
        ok: false,
        reason: 'server',
        message: 'Слишком много попыток. Попробуйте позже.',
      });
    });

    it('5xx — reason server и локализованный текст неудачной отправки', async () => {
      respond(502);

      await expect(resetPasswordLinkApi('user@example.com')).resolves.toEqual({
        ok: false,
        reason: 'server',
        message: 'Не удалось отправить инструкции по восстановлению пароля',
      });
    });

    it('обрыв связи — reason network с дружелюбным текстом', async () => {
      mockedFetchWithTimeout.mockRejectedValueOnce(new Error('Network request failed'));

      const result = await resetPasswordLinkApi('user@example.com');

      expect(result).toMatchObject({ ok: false, reason: 'network' });
      expect(result.message).toMatch(/интернет/i);
    });

    describe('на английской локали', () => {
      beforeEach(async () => {
        await i18n.changeLanguage('en');
      });

      afterEach(async () => {
        await i18n.changeLanguage('ru');
      });

      it('успех — английская нейтральная строка без русского текста сервера', async () => {
        respond(200, SERVER_ACK);

        const result = await resetPasswordLinkApi('user@example.com');

        expect(result).toEqual({
          ok: true,
          message: "If an account with this email exists, we've sent a password reset link to that address.",
        });
        expect(result.message).not.toMatch(/[А-Яа-я]/);
      });

      it('400 — английская ошибка некорректного email', async () => {
        respond(400, { email: ['Введите правильный адрес электронной почты.'] });

        const result = await resetPasswordLinkApi('bad@');

        expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Enter a correct email' });
      });
    });
  });

  // #2127: слой api интерфейс не показывает — причина отказа и текст успеха уходят экрану.
  describe('setNewPasswordApi', () => {
    afterEach(() => {
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it('невалидный пароль — rejected с причиной валидации, без запроса', async () => {
      mockedValidatePassword.mockReturnValueOnce({ valid: false, error: 'weak' } as any);

      const result = await setNewPasswordApi('token', 'p');

      expect(result).toEqual({ ok: false, reason: 'rejected', message: 'weak' });
      expect(fetchWithTimeout).not.toHaveBeenCalled();
    });

    it('успешная смена пароля — ok с текстом успеха', async () => {
      mockedValidatePassword.mockReturnValueOnce({ valid: true } as any);
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: true } as any);
      mockedSafeJsonParse.mockResolvedValueOnce({ success: true } as any);

      const result = await setNewPasswordApi('token', 'StrongPassword1!');

      expect(result).toEqual({ ok: true, message: 'Пароль успешно изменен' });
    });

    it('сервер отказал (400, просроченная ссылка) — rejected, причина не теряется', async () => {
      mockedValidatePassword.mockReturnValueOnce({ valid: true } as any);
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 400 } as any);

      const result = await setNewPasswordApi('expired', 'StrongPassword1!');

      expect(result).toMatchObject({ ok: false, reason: 'rejected' });
      expect((result as { message: string }).message).toBeTruthy();
    });

    it('сбой сервера (503) — server', async () => {
      mockedValidatePassword.mockReturnValueOnce({ valid: true } as any);
      mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 503 } as any);

      await expect(setNewPasswordApi('token', 'StrongPassword1!')).resolves.toMatchObject({ ok: false, reason: 'server' });
    });

    // #2177: тело отказа идёт через настоящий safeJsonParse — мокается только сеть.
    // Сервер отвечает уникальной строкой-маркером: в результат она не попадает ни
    // в одном случае, причину выбирают статус и форма тела.
    describe('причина отказа по статусу и форме тела (#2177)', () => {
      const SERVER_MARKER = 'server-detail-marker-2177';
      const LINK_INVALID_RU =
        'Ссылка недействительна или устарела. Запросите новую: на экране входа нажмите «Забыли пароль?»';
      const CHANGE_FAILED_RU = 'Не удалось изменить пароль';
      const { safeJsonParse: realSafeJsonParse } = jest.requireActual('@/utils/safeJsonParse');

      const rejectWith = async (status: number, bodyText: string) => {
        mockedValidatePassword.mockReturnValueOnce({ valid: true } as any);
        mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status, text: async () => bodyText } as any);
        const result = await setNewPasswordApi('invalid', 'StrongPassword1!');
        expect(JSON.stringify(result)).not.toContain(SERVER_MARKER);
        return result;
      };

      beforeEach(() => {
        mockedSafeJsonParse.mockImplementation(realSafeJsonParse);
      });

      afterEach(() => {
        mockedSafeJsonParse.mockReset();
      });

      it.each([
        ['400 {detail} — токен не найден', { detail: SERVER_MARKER }],
        ['400 {password_reset_token: […]} — ошибка поля ссылки', { password_reset_token: [SERVER_MARKER] }],
      ])('%s: link_invalid и свой текст про ссылку', async (_name, body) => {
        await expect(rejectWith(400, JSON.stringify(body))).resolves.toEqual({
          ok: false,
          reason: 'rejected',
          code: 'link_invalid',
          message: LINK_INVALID_RU,
        });
      });

      // #4237: незнакомая причина пароля — свой общий текст про требования к
      // паролю (ссылка при этом цела), строка сервера по-прежнему не утекает.
      it.each([
        ['400 {password: […]}', { password: [SERVER_MARKER] }],
        ['400 {detail, password: […]}', { detail: SERVER_MARKER, password: [SERVER_MARKER] }],
      ])('%s — «пароль не соответствует требованиям» без кода', async (_name, body) => {
        const result = await rejectWith(400, JSON.stringify(body));

        expect(result).toEqual({ ok: false, reason: 'rejected', message: 'Пароль не соответствует требованиям' });
      });

      it('400 {password: […]} от Django validate_password — все причины на языке интерфейса', async () => {
        const result = await rejectWith(400, JSON.stringify({
          password: [
            'This password is too short. It must contain at least 8 characters.',
            'This password is too common.',
            'This password is entirely numeric.',
          ],
        }));

        expect(result).toEqual({
          ok: false,
          reason: 'rejected',
          message: [
            'Пароль слишком короткий. Минимальная длина: 8.',
            'Этот пароль слишком распространён — придумайте другой.',
            'Пароль не может состоять только из цифр.',
          ].join('\n'),
        });
      });

      it.each([
        ['401 {detail}', 401, { detail: SERVER_MARKER }, 'rejected'],
        ['404 {detail}', 404, { detail: SERVER_MARKER }, 'rejected'],
        ['500 {detail}', 500, { detail: SERVER_MARKER }, 'server'],
      ])('%s — прежний общий текст без кода', async (_name, status, body, reason) => {
        const result = await rejectWith(status, JSON.stringify(body));

        expect(result).toEqual({ ok: false, reason, message: CHANGE_FAILED_RU });
        expect(result).not.toHaveProperty('code');
      });

      it('400 с телом не-JSON (страница прокси) — общий текст без кода', async () => {
        const result = await rejectWith(400, `<html><body>${SERVER_MARKER}</body></html>`);

        expect(result).toEqual({ ok: false, reason: 'rejected', message: CHANGE_FAILED_RU });
      });

      describe('на английской локали', () => {
        beforeEach(async () => {
          await i18n.changeLanguage('en');
        });

        afterEach(async () => {
          await i18n.changeLanguage('ru');
        });

        it('400 с русским detail прода — английский текст про ссылку, строки сервера нет', async () => {
          const result = await rejectWith(400, JSON.stringify({ detail: 'Комбинация email и токен не найдены' }));

          expect(result).toEqual({
            ok: false,
            reason: 'rejected',
            code: 'link_invalid',
            message: 'This link is invalid or has expired. Request a new one: on the sign-in screen tap “Forgot your password?”',
          });
          expect(result.message).not.toMatch(/[А-Яа-я]/);
        });
      });
    });
  });


});
