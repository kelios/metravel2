// #5350: индикатор надёжности пароля красился цветом из
// `utils/registrationPasswordStrength.ts`, а тот читал `DESIGN_TOKENS.colors.*`.
// На native это литерал светлой палитры: в тёмной теме полоса и подпись
// оставались тёмно-розовыми/оливковыми на тёмной карточке. Теперь модуль
// отдаёт имя токена, а цвет форма берёт из своего `useThemedColors()`.

import { Platform, StyleSheet } from 'react-native';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import RegistrationForm from '@/components/auth/RegistrationForm';
import { useAuth } from '@/context/AuthContext';
import { DESIGN_TOKENS, getThemedColors } from '@/constants/designSystem';

const mockFocusGroup = jest.fn();
const mockScrollProps = { onLayout: jest.fn(), onScroll: jest.fn(), onContentSizeChange: jest.fn() };
jest.mock('@/hooks/useKeyboardFieldReveal', () => ({
  useKeyboardFieldReveal: () => ({
    contentRef: { current: null },
    keyboardOverlap: 240,
    scrollProps: mockScrollProps,
    focusGroup: mockFocusGroup,
  }),
}));
jest.mock('@/hooks/useTheme', () => {
  const React = require('react');
  const { getThemedColors: actualGetThemedColors } = jest.requireActual('@/constants/designSystem');
  const darkColors = actualGetThemedColors(true);
  const theme = {
    theme: 'dark',
    isDark: true,
    setTheme: jest.fn(),
    toggleTheme: jest.fn(),
    seasonalTheme: 'off',
    activeSeasonalTheme: null,
    setSeasonalTheme: jest.fn(),
  };
  return {
    ThemeContext: React.createContext(theme),
    useTheme: () => theme,
    useThemedColors: () => darkColors,
    getThemedColors: () => darkColors,
    ThemeProvider: ({ children }: { children: any }) => children,
  };
});
jest.mock('@/context/AuthContext');
jest.mock('@/api/auth', () => ({
  resetPasswordLinkApi: jest.fn(),
  registration: jest.fn().mockResolvedValue({ ok: true, message: 'ok' }),
}));
jest.mock('expo-router', () => ({
  Link: ({ children }: any) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, null, children);
  },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => '/registration',
  useIsFocused: () => true,
}));
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/components/auth/LoginForm', () => {
  throw new Error('RegistrationForm must not import LoginForm');
});
jest.mock('@/utils/toast', () => ({ showToastMessage: jest.fn(), showToast: jest.fn() }));
jest.mock('@/components/auth/AppleSignInButton', () => () => null);
jest.mock('@/components/auth/GoogleSignInButton', () => () => null);
jest.mock('@/components/auth/FacebookAuthFlow', () => () => null);

const dark = getThemedColors(true);

beforeEach(() => {
  (useAuth as jest.Mock).mockReturnValue({
    login: jest.fn(),
    loginWithGoogle: jest.fn(),
    loginWithApple: jest.fn(),
    sendPassword: jest.fn(),
    isAuthenticated: false,
  });
});

const strengthColors = async (password: string, label: string) => {
  const screen = await render(<RegistrationForm />);
  await fireEvent.changeText(screen.getAllByPlaceholderText(/Пароль|пароль/)[0], password);

  const labelColor = StyleSheet.flatten(screen.getByText(label).props.style).color;
  // Полоса заполнения — потомок индикатора с шириной в процентах.
  const [indicator] = screen.container.queryAll((node) => node.props.accessibilityRole === 'progressbar');
  const [fill] = indicator.queryAll((node) => {
    const width = StyleSheet.flatten(node.props.style)?.width;
    return typeof width === 'string' && width.endsWith('%');
  });

  return { labelColor, fillColor: StyleSheet.flatten(fill?.props.style)?.backgroundColor };
};

describe('RegistrationForm: индикатор пароля в тёмной теме на native (#5350)', () => {
  it('тест идёт на native — там статичный токен заморожен литералом светлой палитры', () => {
    expect(Platform.OS).not.toBe('web');
    expect(dark.danger).not.toBe(DESIGN_TOKENS.colors.danger);
    expect(dark.warning).not.toBe(DESIGN_TOKENS.colors.warning);
    expect(dark.success).not.toBe(DESIGN_TOKENS.colors.success);
  });

  it.each([
    ['слабый', '123', 'Слабый', 'danger'],
    ['средний', 'Password123', 'Средний', 'warning'],
    ['сильный', 'Password123!Test', 'Сильный', 'success'],
  ] as const)('%s пароль красит полосу и подпись тёмной палитрой', async (_name, password, label, token) => {
    const { labelColor, fillColor } = await strengthColors(password, label);

    expect(labelColor).toBe(dark[token]);
    expect(fillColor).toBe(dark[token]);
  });

});

// #5398: one owner of the keyboard — a second reserve next to the hook pushes the field above the screen.
describe('RegistrationForm keyboard on native', () => {
  const originalPlatform = Platform.OS;
  afterEach(() => { (Platform as { OS: string }).OS = originalPlatform; mockFocusGroup.mockClear(); });

  it.each(['ios', 'android'] as const)('reveals the focused group and reserves the keyboard once on %s', async (platform) => {
    (Platform as { OS: string }).OS = platform;
    const screen = await render(<RegistrationForm />);
    const scroll = screen.getByTestId('registration-scroll-view');
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(scroll.props.automaticallyAdjustKeyboardInsets).toBeUndefined();
    expect(scroll.props.onLayout).toBe(mockScrollProps.onLayout);
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBe(240);
    const inner = StyleSheet.flatten(screen.getByTestId('registration-scroll-content').props.style);
    expect(inner).toEqual(expect.objectContaining({ flexGrow: 1 }));
    expect(inner.flex).toBeUndefined();

    const password = screen.getByPlaceholderText('Пароль');
    // `fireEvent` stops at the nearest handler; on a device the event bubbles to the form's group.
    const groupOf = (input: typeof password) => {
      let node = input.parent;
      while (node && !(node.props.onFocus && node.props.onBlur)) node = node.parent;
      return node!;
    };
    await fireEvent(groupOf(password), 'focus');
    const passwordGroup = mockFocusGroup.mock.lastCall?.[0];
    await fireEvent.changeText(password, '123');
    expect(passwordGroup).toBeTruthy();
    expect(screen.getByLabelText('Надёжность пароля')).toBeTruthy();

    await fireEvent(groupOf(password), 'blur');
    expect(mockFocusGroup).toHaveBeenLastCalledWith(null);
    await fireEvent(groupOf(screen.getByPlaceholderText('Email')), 'focus');
    expect(mockFocusGroup.mock.lastCall?.[0]).toBeTruthy();
    expect(mockFocusGroup.mock.lastCall?.[0]).not.toBe(passwordGroup);
  });
});
