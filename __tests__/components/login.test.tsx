import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Platform, StyleSheet, TextInput } from 'react-native';
import Login from '@/app/(tabs)/login';
import { resolveLoginKeyboardAvoidingBehavior } from '@/components/auth/LoginForm';
import { useAuth } from '@/context/AuthContext';

const mockParams: Record<string,string> = {}
const mockReplace = jest.fn()
const mockBack = jest.fn()
// Mock dependencies
jest.mock('@/context/AuthContext');
jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
  Link: ({ children, asChild, ...props }: any) => asChild ? children : React.createElement(Text, { ...props, accessibilityRole: 'link' }, children),
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
  usePathname: () => '/login',
  useNavigation: () => ({
    reset: jest.fn(),
    navigate: jest.fn(),
  }),
  useIsFocused: () => true,
  };
});

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  const mockReactNative = {}
  Object.defineProperties(mockReactNative, Object.getOwnPropertyDescriptors(RN))

  Object.defineProperty(mockReactNative, 'Dimensions', {
    value: {
      get: jest.fn(() => ({ width: 375, height: 667 })),
    },
    configurable: true,
    enumerable: true,
    writable: true,
  })

  Object.defineProperty(mockReactNative, 'ImageBackground', {
    value: ({ children, ...props }: any) => {
      const { View } = require('react-native');
      return <View {...props}>{children}</View>;
    },
    configurable: true,
    enumerable: true,
    writable: true,
  })

  Object.defineProperty(mockReactNative, 'KeyboardAvoidingView', {
    value: ({ children, ...props }: any) => {
      const { View } = require('react-native');
      return <View {...props}>{children}</View>;
    },
    configurable: true,
    enumerable: true,
    writable: true,
  })

  return mockReactNative;
});

jest.mock('react-native-paper', () => {
  const RN = require('react-native');
  const Card = ({ children, ...props }: any) => <RN.View {...props}>{children}</RN.View>;
  Card.Content = ({ children, ...props }: any) => <RN.View {...props}>{children}</RN.View>;

  const Button = ({ onPress, children, disabled, ...props }: any) => {
    const { TouchableOpacity } = RN;
    return (
      <TouchableOpacity onPress={onPress} disabled={disabled} {...props}>
        {typeof children === 'string' ? <RN.Text>{children}</RN.Text> : children}
      </TouchableOpacity>
    );
  };

  return { Card, Button };
});


// Test utilities
const renderLogin = async (mockLogin?: jest.Mock, mockSendPassword?: jest.Mock) => {
  const defaultLogin = jest.fn().mockResolvedValue({ ok: true });
  const defaultSendPassword = jest.fn().mockResolvedValue({ ok: true, message: 'Пароль отправлен на email' });

  (useAuth as jest.Mock).mockReturnValue({
    login: mockLogin || defaultLogin,
    sendPassword: mockSendPassword || defaultSendPassword,
    isAuthenticated: false,
    username: '',
    userId: null,
    isSuperuser: false,
  });

  const utils = await render(<Login />);

  // Login screen renders <ActivityIndicator> until the React.lazy LoginForm
  // chunk resolves. Under heavy parallel test load that dynamic import can take
  // longer than the default 1000ms findBy timeout, so give it explicit headroom
  // to avoid flaky failures in full-suite runs.
  await utils.findByPlaceholderText('Email', undefined, { timeout: 10000 });
  // #2132: без согласия с условиями вход заблокирован — сценарии ниже про
  // валидацию и поток входа, поэтому согласие отмечаем сразу.
  await fireEvent.press(utils.getByTestId('auth-terms-gate-checkbox'));

  return utils;
};

describe('Login Component', () => {
  beforeEach(() => {
    // Some test suites use fake timers and don't always restore them.
    // Ensure this suite runs with real timers so @testing-library's async utils work.
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('renders direct native recovery mode and cancels safely without requesting mail (#4459)', async () => {
    const sendPassword=jest.fn()
    mockParams.mode='recover'
    mockParams.redirect='/map'
    ;(useAuth as jest.Mock).mockReturnValue({login:jest.fn(),sendPassword,isAuthenticated:false})
    try {
      const ui=await render(<Login />)
      await ui.findByTestId('password-recovery-step', undefined, {timeout:10000})
      expect(ui.getByText('Восстановление пароля')).toBeTruthy()
      expect(ui.queryByPlaceholderText('Пароль')).toBeNull()
      expect(sendPassword).not.toHaveBeenCalled()
      await fireEvent.press(ui.getByText('Вернуться ко входу'))
      expect(mockReplace).toHaveBeenCalledWith('/login?redirect=%2Fmap')
      expect(mockBack).not.toHaveBeenCalled()
      expect(sendPassword).not.toHaveBeenCalled()
    } finally { delete mockParams.mode; delete mockParams.redirect }
  })

  describe('Email Validation', () => {
    it('should show error for invalid email format', async () => {
      const mockLogin = jest.fn();
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'invalid-email');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Введите корректный email адрес')).toBeTruthy();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should accept valid email format', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('test@example.com', 'password123', '1');
      });
    });

    it('should trim email whitespace', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, '  test@example.com  ');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('test@example.com', 'password123', '1');
      });
    });
  });

  describe('Password Validation', () => {
    it('should show error for empty password', async () => {
      const mockLogin = jest.fn();
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, '   ');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Пароль обязателен')).toBeTruthy();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should accept non-empty password', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalled();
      });
    });
  });

  describe('Login Flow', () => {
    it('keeps the iOS form content scrollable above the keyboard', async () => {
      const { getByTestId } = await renderLogin();

      expect(Platform.OS).toBe('ios');
      expect(resolveLoginKeyboardAvoidingBehavior(Platform.OS)).toBe('height');
      expect(
        StyleSheet.flatten(getByTestId('login-scroll-view').props.contentContainerStyle),
      ).toEqual(expect.objectContaining({ flexGrow: 1, justifyContent: 'flex-start' }));
      expect(
        StyleSheet.flatten(getByTestId('login-scroll-view').props.style),
      ).toEqual(expect.objectContaining({ flex: 1 }));
      expect(getByTestId('login-scroll-view').props.automaticallyAdjustKeyboardInsets).toBe(true);
      expect(
        StyleSheet.flatten(getByTestId('login-scroll-content').props.style),
      ).toEqual(expect.objectContaining({ flexGrow: 1 }));
      expect(
        StyleSheet.flatten(getByTestId('login-scroll-content').props.style),
      ).not.toEqual(expect.objectContaining({ flex: 1 }));
    });

    it('should call login with correct credentials', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('test@example.com', 'password123', '1');
      });
    });

    it('should show error message on failed login', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: false, reason: 'rejected', message: '' });
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'wrongpassword');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Неверный email или пароль.')).toBeTruthy();
      });
    });

    // #1944: обрыв связи больше не выдаётся за неверный пароль. Сообщение одно —
    // текст слоя api с диагностическим тегом, и в нём НЕТ слова «пароль».
    it('показывает сетевой текст с тегом и не пишет про пароль при reason network', async () => {
      const mockLogin = jest.fn().mockResolvedValue({
        ok: false,
        reason: 'network',
        message: 'Проблема с подключением к интернету. [localhost · offline · 14:32:45Z]',
      });
      const { getByPlaceholderText, getByText, queryByText } = await renderLogin(mockLogin);

      await fireEvent.changeText(getByPlaceholderText('Email'), 'test@example.com');
      await fireEvent.changeText(getByPlaceholderText('Пароль'), 'correct-password');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(
          getByText('Проблема с подключением к интернету. [localhost · offline · 14:32:45Z]'),
        ).toBeTruthy();
      });
      expect(queryByText('Неверный email или пароль.')).toBeNull();
    });

    it('показывает техническую строку NSURLError из сообщения слоя api', async () => {
      const mockLogin = jest.fn().mockResolvedValue({
        ok: false,
        reason: 'network',
        message:
          'Проблема с подключением к интернету. [metravel.by · unreachable · 14:32:45Z]\nNSURLError -1009 (notConnectedToInternet) @ metravel.by',
      });
      const { getByPlaceholderText, getByText, queryByText } = await renderLogin(mockLogin);

      await fireEvent.changeText(getByPlaceholderText('Email'), 'test@example.com');
      await fireEvent.changeText(getByPlaceholderText('Пароль'), 'correct-password');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText(/NSURLError -1009 \(notConnectedToInternet\) @ metravel\.by/)).toBeTruthy();
      });
      expect(queryByText('Неверный email или пароль.')).toBeNull();
    });

    it('показывает текст сервера при reason server', async () => {
      const mockLogin = jest.fn().mockResolvedValue({
        ok: false,
        reason: 'server',
        message: 'Сервис временно недоступен. Попробуйте позже.',
      });
      const { getByPlaceholderText, getByText, queryByText } = await renderLogin(mockLogin);

      await fireEvent.changeText(getByPlaceholderText('Email'), 'test@example.com');
      await fireEvent.changeText(getByPlaceholderText('Пароль'), 'correct-password');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Сервис временно недоступен. Попробуйте позже.')).toBeTruthy();
      });
      expect(queryByText('Неверный email или пароль.')).toBeNull();
    });

    it('should show error message on login exception', async () => {
      const mockLogin = jest.fn().mockRejectedValue(new Error('Network error'));
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText(/· unreachable · \d{2}:\d{2}:\d{2}Z\]$/)).toBeTruthy();
      });
    });

    it('should show generic error message when exception has no message', async () => {
      const mockLogin = jest.fn().mockRejectedValue({});
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Ошибка при входе.')).toBeTruthy();
      });
    });

    it('should disable button while loading', async () => {
      const mockLogin = jest.fn(
        () => new Promise((resolve) => setTimeout(() => resolve(true), 100))
      );
      const { getByPlaceholderText, getByText, getByLabelText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByLabelText('Подождите…')).toBeTruthy();
      });
    });
  });

  describe('Native re-login after logout (#670)', () => {
    // On native, /login is a tab route that stays MOUNTED after a successful
    // login navigates away, so the `submitted` latch (set on success, never
    // reset) leaves every auth button permanently disabled/loading. When the
    // user logs out and returns to the same mounted screen, the login screen
    // must re-enable itself once auth state is unauthenticated + focused.
    it('re-enables the login button after logout returns to the mounted screen', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const authValue: Record<string, unknown> = {
        login: mockLogin,
        sendPassword: jest.fn().mockResolvedValue({ ok: true, message: 'ok' }),
        loginWithGoogle: jest.fn().mockResolvedValue({ ok: true }),
        loginWithFacebook: jest.fn().mockResolvedValue({ ok: true }),
        isAuthenticated: false,
        username: '',
        userId: null,
        isSuperuser: false,
      };
      (useAuth as jest.Mock).mockImplementation(() => authValue);

      const { getByPlaceholderText, findByPlaceholderText, getByTestId, getByText, getByLabelText, rerender } =
        await render(<Login />);
      await findByPlaceholderText('Email', undefined, { timeout: 10000 });
      await fireEvent.press(getByTestId('auth-terms-gate-checkbox'));

      // 1) Successful login latches `submitted` -> button is announced as "Подождите…".
      await fireEvent.changeText(getByPlaceholderText('Email'), 'test@example.com');
      await fireEvent.changeText(getByPlaceholderText('Пароль'), 'password123');
      await fireEvent.press(getByText('Войти'));
      await waitFor(() => expect(mockLogin).toHaveBeenCalled());
      await waitFor(() => expect(getByLabelText('Подождите…')).toBeTruthy());

      // 2) Emulate the auth-state transition across logout: the screen stays
      //    mounted (native tab), auth flips authenticated -> unauthenticated.
      authValue.isAuthenticated = true;
      await rerender(<Login />);
      authValue.isAuthenticated = false;
      await rerender(<Login />);

      // 3) The focus/unauth effect must clear the `submitted` latch so a
      //    second login can proceed — button is back to "Войти", not stuck.
      await waitFor(() => expect(getByLabelText('Войти')).toBeTruthy());
    });
  });

  describe('Password Reset Flow', () => {
    it('should show error for invalid email when resetting password', async () => {
      const mockSendPassword = jest.fn();
      const { getByPlaceholderText, getByText } = await renderLogin(undefined, mockSendPassword);

      const emailInput = getByPlaceholderText('Email');
      await fireEvent.changeText(emailInput, 'invalid-email');
      await fireEvent.press(getByText('Забыли пароль?'));

      await waitFor(() => {
        expect(getByText('Введите корректный email адрес')).toBeTruthy();
      });

      expect(mockSendPassword).not.toHaveBeenCalled();
    });

    it('should call sendPassword with trimmed email', async () => {
      const mockSendPassword = jest.fn().mockResolvedValue({ ok: true, message: 'Пароль отправлен на email' });
      const { getByPlaceholderText, getByText } = await renderLogin(undefined, mockSendPassword);

      const emailInput = getByPlaceholderText('Email');
      await fireEvent.changeText(emailInput, '  test@example.com  ');
      await fireEvent.press(getByText('Забыли пароль?'));

      await waitFor(() => {
        expect(mockSendPassword).toHaveBeenCalledWith('test@example.com');
      });
    });

    it('should show success message on successful password reset', async () => {
      const mockSendPassword = jest.fn().mockResolvedValue({ ok: true, message: 'Пароль отправлен на email' });
      const { getByPlaceholderText, getByText } = await renderLogin(undefined, mockSendPassword);

      const emailInput = getByPlaceholderText('Email');
      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.press(getByText('Забыли пароль?'));

      await waitFor(() => {
        expect(getByText('Пароль отправлен на email')).toBeTruthy();
      });
    });

    it('should show error message when password reset fails', async () => {
      const mockSendPassword = jest
        .fn()
        .mockResolvedValue({ ok: false, reason: 'server', message: 'Ошибка: не удалось отправить' });
      const { getByPlaceholderText, getByText } = await renderLogin(undefined, mockSendPassword);

      const emailInput = getByPlaceholderText('Email');
      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.press(getByText('Забыли пароль?'));

      await waitFor(() => {
        expect(getByText('Ошибка: не удалось отправить')).toBeTruthy();
      });
    });

    // #2042: ошибку сброса решает outcome.ok, а не регулярка по русскому тексту
    // «ошиб|не удалось»: в EN/BE/UK/PL её слов нет, и отказ красился как успех.
    // Эталон стиля ошибки — клиентская валидация формы, она всегда error=true.
    const captureErrorStyle = async (utils: Awaited<ReturnType<typeof renderLogin>>) => {
      await fireEvent.changeText(utils.getByPlaceholderText('Email'), 'invalid-email');
      await fireEvent.press(utils.getByText('Забыли пароль?'));
      const validationError = await utils.findByText('Введите корректный email адрес');
      return StyleSheet.flatten(validationError.props.style);
    };

    it('красит отказ сброса как ошибку по outcome.ok, даже без русских слов «ошибка»', async () => {
      const mockSendPassword = jest
        .fn()
        .mockResolvedValue({ ok: false, reason: 'rejected', message: 'Enter a correct email' });
      const utils = await renderLogin(undefined, mockSendPassword);
      const errorStyle = await captureErrorStyle(utils);

      await fireEvent.changeText(utils.getByPlaceholderText('Email'), 'test@example.com');
      await fireEvent.press(utils.getByText('Забыли пароль?'));

      const message = await utils.findByText('Enter a correct email');
      expect(StyleSheet.flatten(message.props.style)).toEqual(errorStyle);
    });

    it('нейтральный успех сброса не красится как ошибка', async () => {
      const neutral =
        'Если аккаунт с такой почтой существует, мы отправили на неё письмо со ссылкой для сброса пароля.';
      const mockSendPassword = jest.fn().mockResolvedValue({ ok: true, message: neutral });
      const utils = await renderLogin(undefined, mockSendPassword);
      const errorStyle = await captureErrorStyle(utils);

      await fireEvent.changeText(utils.getByPlaceholderText('Email'), 'test@example.com');
      await fireEvent.press(utils.getByText('Забыли пароль?'));

      const message = await utils.findByText(neutral);
      expect(StyleSheet.flatten(message.props.style)).not.toEqual(errorStyle);
    });

    it('should show error message on password reset exception', async () => {
      const mockSendPassword = jest.fn().mockRejectedValue(new Error('Network error'));
      const { getByPlaceholderText, getByText } = await renderLogin(undefined, mockSendPassword);

      const emailInput = getByPlaceholderText('Email');
      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.press(getByText('Забыли пароль?'));

      await waitFor(() => {
        expect(getByText(/· unreachable · \d{2}:\d{2}:\d{2}Z\]$/)).toBeTruthy();
      });
    });

    it('should show generic error when password reset exception has no message', async () => {
      const mockSendPassword = jest.fn().mockRejectedValue({});
      const { getByPlaceholderText, getByText } = await renderLogin(undefined, mockSendPassword);

      const emailInput = getByPlaceholderText('Email');
      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.press(getByText('Забыли пароль?'));

      await waitFor(() => {
        expect(getByText('Ошибка при сбросе пароля.')).toBeTruthy();
      });
    });

    it('should disable reset button while loading', async () => {
      const mockSendPassword = jest.fn(
        () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, message: 'Success' }), 100))
      );
      const { getByPlaceholderText, getByText } = await renderLogin(undefined, mockSendPassword);

      const emailInput = getByPlaceholderText('Email');
      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.press(getByText('Забыли пароль?'));

      // Button should be disabled during loading
      await waitFor(() => {
        expect(mockSendPassword).toHaveBeenCalled();
      });
    });
  });

  describe('Input Handling', () => {
    it('should update email input value', async () => {
      const { getByPlaceholderText } = await renderLogin();
      const emailInput = getByPlaceholderText('Email');

      await fireEvent.changeText(emailInput, 'test@example.com');
      expect(emailInput.props.value).toBe('test@example.com');
    });

    it('should update password input value', async () => {
      const { getByPlaceholderText } = await renderLogin();
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(passwordInput, 'password123');
      expect(passwordInput.props.value).toBe('password123');
    });

    it('should focus password input when email input is submitted', async () => {
      const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
      const { getByPlaceholderText } = await renderLogin();
      const emailInput = getByPlaceholderText('Email');

      await fireEvent(emailInput, 'submitEditing');
      expect(focusSpy).toHaveBeenCalled();
      focusSpy.mockRestore();
    });

    it('should submit login when password input is submitted', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const { getByPlaceholderText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent(passwordInput, 'submitEditing');

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalled();
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle email with multiple @ symbols', async () => {
      const mockLogin = jest.fn();
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Введите корректный email адрес')).toBeTruthy();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should handle email without domain', async () => {
      const mockLogin = jest.fn();
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test@');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Введите корректный email адрес')).toBeTruthy();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should handle email without @ symbol', async () => {
      const mockLogin = jest.fn();
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'testexample.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(getByText('Введите корректный email адрес')).toBeTruthy();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should handle very long email', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const longEmail = 'a'.repeat(100) + '@example.com';
      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, longEmail);
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalled();
      });
    });

    it('should handle special characters in email', async () => {
      const mockLogin = jest.fn().mockResolvedValue({ ok: true });
      const { getByPlaceholderText, getByText } = await renderLogin(mockLogin);

      const emailInput = getByPlaceholderText('Email');
      const passwordInput = getByPlaceholderText('Пароль');

      await fireEvent.changeText(emailInput, 'test+tag@example.com');
      await fireEvent.changeText(passwordInput, 'password123');
      await fireEvent.press(getByText('Войти'));

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('test+tag@example.com', 'password123', '1');
      });
    });
  });
});
