import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

import LoginForm from '@/components/auth/LoginForm';
import RegistrationForm from '@/components/auth/RegistrationForm';
import { useAuth } from '@/context/AuthContext';

// #2132 (Apple 1.2): до согласия с условиями ни один способ входа или
// регистрации не работает, а версия условий уходит серверу только после галки.

const providerProps: Record<string, { disabled?: boolean; termsVersion?: string; onSuccess?: (v: unknown) => void }> = {};

jest.mock('@/context/AuthContext');
jest.mock('@/api/auth', () => ({
  registration: jest.fn().mockResolvedValue({ ok: true, message: 'ok' }),
}));
let mockSearchParams: Record<string, string> = {};
const mockPrepareQuestGuestHandoff = jest.fn();
jest.mock('@/utils/questGuestHandoff', () => ({
  prepareQuestGuestHandoff: (...args: unknown[]) => mockPrepareQuestGuestHandoff(...args),
}));
const mockPrepareAdventGuestHandoff = jest.fn().mockResolvedValue(null);
jest.mock('@/utils/advent/adventGuestHandoff', () => ({
  prepareAdventGuestHandoff: (...args: unknown[]) => mockPrepareAdventGuestHandoff(...args),
}));
jest.mock('expo-router', () => ({
  Link: ({ children }: any) => {
    const React = require('react')
    const { Text } = require('react-native')
    return React.createElement(Text, null, children)
  },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockSearchParams,
  usePathname: () => '/login',
  useIsFocused: () => true,
}));
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/utils/toast', () => ({ showToastMessage: jest.fn(), showToast: jest.fn() }));
jest.mock('@/components/auth/AppleSignInButton', () => {
  const { Pressable } = require('react-native');
  return (props: any) => {
    providerProps.apple = props;
    return (
      <Pressable
        testID="mock-apple"
        disabled={props.disabled}
        onPress={() => props.onSuccess({ identityToken: 'apple-token' })}
      />
    );
  };
});
jest.mock('@/components/auth/GoogleSignInButton', () => {
  const { Pressable } = require('react-native');
  return (props: any) => {
    providerProps.google = props;
    return <Pressable testID="mock-google" disabled={props.disabled} onPress={() => props.onSuccess('google-id-token')} />;
  };
});
jest.mock('@/components/auth/FacebookAuthFlow', () => (props: any) => {
  providerProps.facebook = props;
  return null;
});

const { registration } = jest.requireMock('@/api/auth') as { registration: jest.Mock };

const authValue = {
  login: jest.fn().mockResolvedValue({ ok: false, reason: 'rejected', message: 'nope' }),
  loginWithGoogle: jest.fn().mockResolvedValue({ ok: false, reason: 'rejected', message: 'nope' }),
  loginWithApple: jest.fn().mockResolvedValue({ status: 'error', message: 'nope' }),
  sendPassword: jest.fn(),
  isAuthenticated: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  (useAuth as jest.Mock).mockReturnValue(authValue);
});

const forms = [
  { name: 'LoginForm', Component: LoginForm, submitLabel: 'Войти' },
  { name: 'RegistrationForm', Component: RegistrationForm, submitLabel: 'Зарегистрироваться' },
] as const;

describe.each(forms)('$name: согласие с условиями до входа (#2132)', ({ Component, submitLabel }) => {
  it('без галки все провайдеры и кнопка формы неактивны, Apple при этом показан', async () => {
    const screen = await render(<Component />);

    expect(await screen.findByTestId('auth-terms-gate-checkbox')).toBeTruthy();
    expect(screen.getByTestId('auth-terms-gate-hint')).toBeTruthy();
    expect(screen.getByTestId('mock-apple')).toBeTruthy();
    expect(providerProps.apple.disabled).toBe(true);
    expect(providerProps.google.disabled).toBe(true);
    expect(providerProps.facebook.disabled).toBe(true);
    expect(providerProps.facebook.termsVersion).toBeUndefined();
    expect(screen.getByRole('button', { name: submitLabel }).props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
  });

  it('после галки провайдеры активны и получают версию условий', async () => {
    const screen = await render(<Component />);
    await fireEvent.press(await screen.findByTestId('auth-terms-gate-checkbox'));

    expect(screen.queryByTestId('auth-terms-gate-hint')).toBeNull();
    expect(providerProps.apple.disabled).toBe(false);
    expect(providerProps.google.disabled).toBe(false);
    expect(providerProps.facebook.disabled).toBe(false);
    expect(providerProps.facebook.termsVersion).toBe('1');

    await fireEvent.press(screen.getByTestId('mock-google'));
    await waitFor(() => expect(authValue.loginWithGoogle).toHaveBeenCalledWith('google-id-token', '1'));
    await fireEvent.press(screen.getByTestId('mock-apple'));
    await waitFor(() =>
      expect(authValue.loginWithApple).toHaveBeenCalledWith({ identityToken: 'apple-token' }, '1'),
    );
  });
});

it('RegistrationForm: регистрация по email уходит с terms_version', async () => {
  const screen = await render(<RegistrationForm />);
  await fireEvent.press(await screen.findByTestId('auth-terms-gate-checkbox'));
  await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'new@example.com');
  await fireEvent.changeText(screen.getAllByPlaceholderText(/Пароль|пароль/)[0], 'Str0ngPass!word');
  await fireEvent.press(screen.getByRole('button', { name: 'Зарегистрироваться' }));

  await waitFor(() =>
    expect(registration).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@example.com' }), '1', {
      questHandoffSessionKey: null,
      adventHandoffSessionKey: null,
    }),
  );
  expect(mockPrepareQuestGuestHandoff).not.toHaveBeenCalled();
});

// #2939: гостевой прогресс адвента уходит снимком до регистрации при любом
// намерении; его ключ едет в теле регистрации рядом с квестовым.
it('RegistrationForm: регистрация гостя с прогрессом адвента несёт ключ снимка адвента', async () => {
  mockPrepareAdventGuestHandoff.mockResolvedValueOnce('6a2955c0-0000-4000-8000-000000000002');
  const screen = await render(<RegistrationForm />);
  await fireEvent.press(await screen.findByTestId('auth-terms-gate-checkbox'));
  await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'new@example.com');
  await fireEvent.changeText(screen.getAllByPlaceholderText(/Пароль|пароль/)[0], 'Str0ngPass!word');
  await fireEvent.press(screen.getByRole('button', { name: 'Зарегистрироваться' }));

  await waitFor(() =>
    expect(registration).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@example.com' }), '1', {
      questHandoffSessionKey: null,
      adventHandoffSessionKey: '6a2955c0-0000-4000-8000-000000000002',
    }),
  );
});

// #2739: регистрация из гейта квеста несёт ключ серверного снимка гостевых
// ответов — подтверждение в другом браузере перенесёт их в аккаунт.
it('RegistrationForm: из гейта квеста регистрация уходит с ключом снимка гостевого прогресса', async () => {
  mockSearchParams = { intent: 'quest', redirect: '/quests/grodno/grodno-royal' };
  mockPrepareQuestGuestHandoff.mockResolvedValue('6a2955c0-0000-4000-8000-000000000001');
  try {
    const screen = await render(<RegistrationForm />);
    await fireEvent.press(await screen.findByTestId('auth-terms-gate-checkbox'));
    await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'new@example.com');
    await fireEvent.changeText(screen.getAllByPlaceholderText(/Пароль|пароль/)[0], 'Str0ngPass!word');
    await fireEvent.press(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    await waitFor(() =>
      expect(registration).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@example.com' }),
        '1',
        { questHandoffSessionKey: '6a2955c0-0000-4000-8000-000000000001', adventHandoffSessionKey: null },
      ),
    );
    expect(mockPrepareQuestGuestHandoff).toHaveBeenCalledWith('/quests/grodno/grodno-royal');
  } finally {
    mockSearchParams = {};
  }
});

it('#2898: заголовок и выгода экрана — по намерению и названию маршрута', async () => {
  mockSearchParams = { intent: 'calendar', subject: 'Гродно за 1 день', redirect: '/travels/grodno' };
  const screen = await render(<RegistrationForm />);
  expect(await screen.findByText('Сохраните «Гродно за 1 день» в план')).toBeTruthy();
  expect(screen.getByTestId('registration-subtitle').props.children).toBe(
    'Аккаунт бесплатный: маршрут попадёт в ваш план и будет доступен на телефоне.',
  );
  mockSearchParams = {};
});

// #4237: сервер #4232 отвечает на регистрацию одинаково для новой и занятой
// почты и сессию не выдаёт. Экран показывает текст слоя api («проверьте почту»),
// а не «аккаунт создан», и дублирует его тостом, который переживает переход.
describe('RegistrationForm: ответ регистрации (#4237)', () => {
  const { showToastMessage } = jest.requireMock('@/utils/toast') as { showToastMessage: jest.Mock };

  const submit = async () => {
    const screen = await render(<RegistrationForm />);
    await fireEvent.press(await screen.findByTestId('auth-terms-gate-checkbox'));
    await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'new@example.com');
    await fireEvent.changeText(screen.getAllByPlaceholderText(/Пароль|пароль/)[0], 'Str0ngPass!word');
    await fireEvent.press(screen.getByRole('button', { name: 'Зарегистрироваться' }));
    return screen;
  };

  it('успех — «проверьте почту» на экране и тостом', async () => {
    const checkEmail = 'Если адрес можно использовать, мы отправили на него письмо. Проверьте почту.';
    registration.mockResolvedValueOnce({ ok: true, message: checkEmail });

    const screen = await submit();

    expect(await screen.findByText(checkEmail)).toBeTruthy();
    expect(showToastMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', text1: checkEmail }));
  });

  it('отказ — причины от сервера видны, тоста успеха нет', async () => {
    const reasons = 'Этот пароль слишком распространён — придумайте другой.';
    registration.mockResolvedValueOnce({ ok: false, message: reasons });

    const screen = await submit();

    expect(await screen.findByText(reasons)).toBeTruthy();
    expect(showToastMessage).not.toHaveBeenCalled();
  });
});
