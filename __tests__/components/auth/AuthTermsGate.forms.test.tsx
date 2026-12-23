import { Platform, Text, StyleSheet } from 'react-native';
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import LoginForm from '@/components/auth/LoginForm';
import RegistrationForm from '@/components/auth/RegistrationForm';
import { useAuth } from '@/context/AuthContext';
import { i18n } from '@/i18n';

// #2132 (Apple 1.2): до согласия с условиями ни один способ входа или
// регистрации не работает, а версия условий уходит серверу только после галки.

const providerProps: Record<string, { disabled?: boolean; termsVersion?: string; onSuccess?: (v: unknown) => void }> = {};

jest.mock('@/context/AuthContext');
jest.mock('@/api/auth', () => ({
  resetPasswordLinkApi: jest.fn(),
  registration: jest.fn().mockResolvedValue({ ok: true, message: 'ok' }),
}));
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockFailed = jest.fn();
jest.mock('@/utils/growthFunnelAnalytics', () => ({
  ...jest.requireActual('@/utils/growthFunnelAnalytics'),
  trackRegistrationFailed: (...args: unknown[]) => mockFailed(...args),
}));
let mockSearchParams: Record<string, string> = {};
const mockPrepareQuestGuestHandoff = jest.fn();
jest.mock('@/utils/questGuestHandoff', () => ({
  ...jest.requireActual('@/utils/questGuestHandoff'),
  prepareQuestGuestHandoff: (...args: unknown[]) => mockPrepareQuestGuestHandoff(...args),
}));
const mockPrepareAdventGuestHandoff = jest.fn().mockResolvedValue(null);
jest.mock('@/utils/advent/adventGuestHandoff', () => ({
  prepareAdventGuestHandoff: (...args: unknown[]) => mockPrepareAdventGuestHandoff(...args),
}));
const mockPrepareGameGuestHandoff = jest.fn().mockResolvedValue(null);
jest.mock('@/utils/games/gameGuestHandoff', () => ({
  prepareGameGuestHandoff: (...args: unknown[]) => mockPrepareGameGuestHandoff(...args),
}));
jest.mock('expo-router', () => ({
  Link: ({ children }: any) => {
    const React = require('react')
    const { Text } = require('react-native')
    return React.createElement(Text, null, children)
  },
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: jest.fn() }),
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
      gamesHandoffSessionKey: null,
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
      gamesHandoffSessionKey: null,
    }),
  );
});

// #4404: гостевой снимок игр должен ЗАВЕРШИТЬСЯ до POST регистрации — иначе
// сервер не найдёт его по ключу и перенос в аккаунт молча не случится.
it('RegistrationForm: регистрация ждёт снимок игр и несёт его ключ', async () => {
  const steps: string[] = [];
  mockPrepareGameGuestHandoff.mockImplementationOnce(() => {
    steps.push('handoff:start');
    return new Promise<string>((resolve) => setTimeout(() => {
      steps.push('handoff:done');
      resolve('6a2955c0-0000-4000-8000-000000000003');
    }, 30));
  });
  (registration as jest.Mock).mockImplementationOnce(async () => {
    steps.push('registration');
    return { ok: true, message: 'ok' };
  });
  const screen = await render(<RegistrationForm />);
  await fireEvent.press(await screen.findByTestId('auth-terms-gate-checkbox'));
  await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'new@example.com');
  await fireEvent.changeText(screen.getAllByPlaceholderText(/Пароль|пароль/)[0], 'Str0ngPass!word');
  await fireEvent.press(screen.getByRole('button', { name: 'Зарегистрироваться' }));

  await waitFor(() => expect(steps).toEqual(['handoff:start', 'handoff:done', 'registration']));
  expect(registration).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@example.com' }), '1', {
    questHandoffSessionKey: null,
    adventHandoffSessionKey: null,
    gamesHandoffSessionKey: '6a2955c0-0000-4000-8000-000000000003',
  });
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
        {
          questHandoffSessionKey: '6a2955c0-0000-4000-8000-000000000001',
          adventHandoffSessionKey: null,
          gamesHandoffSessionKey: null,
        },
      ),
    );
    expect(mockPrepareQuestGuestHandoff).toHaveBeenCalledWith('/quests/grodno/grodno-royal');
  } finally {
    mockSearchParams = {};
  }
});

it.each([
  ['registration', RegistrationForm],
  ['login', LoginForm],
] as const)('#4157: %s explains the undated article save', async (form, Form) => {
  mockSearchParams = { intent: 'calendar', subject: 'Гродно за 1 день', redirect: '/travels/grodno' };
  try {
    const screen = await render(<Form />);
    expect(await screen.findByText('Сохраните «Гродно за 1 день» в план')).toBeTruthy();
    expect(screen.getByTestId(`${form}-subtitle`).props.children).toBe(
      'После входа маршрут добавится в «Хочу поехать» без даты, если его ещё нет в вашем плане. Дату можно выбрать позже в календаре.',
    );
  } finally {
    mockSearchParams = {};
  }
});

it.each(['favorite', 'calendar'])('#4156: article %s shows only explicit auth choices and carries its return context', async (intent) => {
  const descriptor = Object.getOwnPropertyDescriptor(Platform, 'OS')!;
  const previousUrl = window.location.href;
  const redirect = '/pl/travels/wieliczka?from=search#map';
  const query = new URLSearchParams({ redirect, intent, subject: 'Wieliczka' }).toString();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' });
  window.history.replaceState(null, '', `/login?${query}&choose=1`);
  mockSearchParams = { redirect, intent, subject: 'Wieliczka', choose: '1' };
  const createElement = React.createElement;
  const nativeHeading = jest.spyOn(React, 'createElement').mockImplementation((type: any, props: any, ...children: any[]) =>
    createElement(type === 'h1' ? Text : type, props, ...children));
  try {
    const screen = await render(<LoginForm />);
    expect(await screen.findByTestId('article-auth-choice')).toBeTruthy();
    expect(screen.queryByTestId('mock-google')).toBeNull();
    expect(screen.queryByPlaceholderText('Email')).toBeNull();
    await fireEvent.press(screen.getByTestId('article-auth-choice-login'));
    expect(mockReplace).toHaveBeenLastCalledWith(`/login?${query}`);
    await fireEvent.press(screen.getByTestId('article-auth-choice-register'));
    expect(mockReplace).toHaveBeenLastCalledWith(`/registration?${query}`);
    expect(authValue.login).not.toHaveBeenCalled();
    expect(registration).not.toHaveBeenCalled();
  } finally {
    nativeHeading.mockRestore();
    mockSearchParams = {};
    window.history.replaceState(null, '', previousUrl);
    Object.defineProperty(Platform, 'OS', descriptor);
  }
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


describe('RegistrationForm: guest quest receipt (#4224)', () => {
  const redirect = '/quests/21/wroclaw-sinner-bell';
  const email = 'guest@example.com';
  const { resetPasswordLinkApi } = jest.requireMock('@/api/auth') as { resetPasswordLinkApi: jest.Mock };
  const prepare = async () => {
    const screen = await render(<RegistrationForm />);
    await fireEvent.press(await screen.findByTestId('auth-terms-gate-checkbox'));
    await fireEvent.changeText(screen.getByPlaceholderText('Email'), email);
    await fireEvent.changeText(screen.getByPlaceholderText('Пароль'), 'Str0ngPass!word');
    const submit = screen.getByRole('button', { name: 'Зарегистрироваться' });
    return { screen, submit };
  };

  beforeEach(() => {
    mockSearchParams = { intent: 'quest', redirect };
  });
  afterEach(() => {
    mockSearchParams = {};
  });

  it('clears credentials, stays on the receipt and signs in with the quest return path', async () => {
    const { screen, submit } = await prepare();
    await fireEvent.press(submit);
    expect(await screen.findByText('Проверьте почту')).toBeTruthy();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1100)); });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockFailed).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText('Пароль')).toBeNull();
    expect(screen.queryByText(email)).toBeNull();
    await fireEvent.press(screen.getByText('Войти'));
    expect(mockReplace).toHaveBeenCalledWith('/login?redirect=%2Fquests%2F21%2Fwroclaw-sinner-bell&intent=quest');
  });

  it('sends a password setup link once without registering again and lets the guest correct the address', async () => {
    mockSearchParams = { redirect };
    const { screen, submit } = await prepare();
    await fireEvent.press(submit);
    resetPasswordLinkApi.mockResolvedValueOnce({ ok: true, message: 'Запрос принят' });
    const resend = await screen.findByTestId('registration-inbox-resend');
    await fireEvent.press(resend);
    await fireEvent.press(resend);
    expect(resetPasswordLinkApi).toHaveBeenCalledTimes(1);
    expect(resetPasswordLinkApi).toHaveBeenCalledWith(email);
    expect(registration).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Если аккаунт с такой почтой существует/)).toBeTruthy();
    expect(screen.queryByText('Запрос принят')).toBeNull();
    try {
      await act(async () => { await i18n.changeLanguage('en'); });
      await screen.rerender(<RegistrationForm />);
      expect(screen.getByText(/If an account with this email exists/)).toBeTruthy();
    } finally {
      await act(async () => { await i18n.changeLanguage('ru'); });
      await screen.rerender(<RegistrationForm />);
    }
    await fireEvent.press(screen.getByText('Изменить адрес'));
    expect(screen.getByPlaceholderText('Пароль').props.value).toBe('');
    expect(screen.getByPlaceholderText('Email').props.value).toBe('');
  });

  it.each(['email_exists', 'validation', 'throttled', 'network', 'server'])(
    'reports %s without forwarding the email or raw response', async reason => {
      registration.mockResolvedValueOnce({ ok: false, reason, message: 'test rejection' });
      const { screen, submit } = await prepare();
      await fireEvent.press(submit);
      await waitFor(() => expect(mockFailed).toHaveBeenCalledWith({
        method: 'email', source: 'registration', intent: 'quest', redirect, reason: 'api', code: reason,
      }));
      if (reason === 'email_exists') {
        expect(screen.getByText('Войти')).toBeTruthy();
        expect(screen.getByText('Отправить письмо ещё раз')).toBeTruthy();
        expect(screen.queryByText('test rejection')).toBeNull();
      } else {
        expect(screen.getByText('test rejection')).toBeTruthy();
      }
    },
  );

  it('blocks taps and Enter while pending and for two seconds after a refusal', async () => {
    let finish!: (value: unknown) => void;
    registration.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { screen, submit } = await prepare();
    const password = screen.getByPlaceholderText('Пароль');
    await fireEvent(password, 'submitEditing');
    await waitFor(() => expect(registration).toHaveBeenCalledTimes(1));
    await fireEvent(password, 'submitEditing');
    await fireEvent.press(submit);
    await act(async () => finish({ ok: false, reason: 'validation', message: 'Ошибка' }));
    expect(submit).toBeDisabled();
    await fireEvent.press(submit);
    await fireEvent(password, 'submitEditing');
    expect(registration).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(submit).toBeEnabled(), { timeout: 3500 });
    await fireEvent.press(submit);
    await waitFor(() => expect(registration).toHaveBeenCalledTimes(2));
  });
});

it('registration existing-account CTA has a 44dp target and retains return context', async () => {
  mockSearchParams = { intent: 'comment', redirect: '/travels/synthetic' };
  try {
    const screen = await render(<RegistrationForm />);
    const action = screen.getByTestId('registration-existing-account');
    expect(StyleSheet.flatten(action.props.style)).toMatchObject({ minWidth: 44, minHeight: 44 });
    await fireEvent.press(action);
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/login?'));
    expect(mockPush.mock.calls.at(-1)?.[0]).toContain('intent=comment');
    expect(mockPush.mock.calls.at(-1)?.[0]).toContain(encodeURIComponent('/travels/synthetic'));
  } finally { mockSearchParams = {}; }
});

it('keeps every registration method and the value proposition after the email form', async () => {
  const view = await render(<RegistrationForm />);
  expect(view.getByTestId('mock-google')).toBeTruthy();
  expect(view.getByTestId('mock-apple')).toBeTruthy();
  expect(view.getByTestId('registration-benefits-after-form')).toBeTruthy();
  const tree = JSON.stringify(view.toJSON());
  expect(tree.indexOf('registration-existing-account')).toBeLessThan(tree.indexOf('mock-google'));
  expect(tree.indexOf('registration-benefits-after-form')).toBeGreaterThan(tree.indexOf('mock-google'));
});
