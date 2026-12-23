// #5350: шеврон заголовка сворачиваемой секции статьи рисовался без `color` —
// значок брал чёрный по умолчанию и в тёмной теме сливался с фоном (контраст
// около 1,4 на web и на iPhone). Цвет обязан идти из темы.

import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';

import { CollapsibleSection } from '@/components/travel/details/sections/CollapsibleSection';
import { getThemedColors } from '@/constants/designSystem';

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

describe('CollapsibleSection chevron in the dark theme', () => {
  const dark = getThemedColors(true);
  const light = getThemedColors(false);

  it.each([
    ['chevron-down', false],
    ['chevron-up', true],
  ])('paints %s with the themed muted text colour', async (name, initiallyOpen) => {
    const { getByTestId } = await render(
      <CollapsibleSection title="Описание маршрута" initiallyOpen={initiallyOpen as boolean}>
        <Text>body</Text>
      </CollapsibleSection>,
    );

    const chevron = getByTestId(`feather-${name}`, { includeHiddenElements: true });

    expect(chevron.props.color).toBe(dark.textMuted);
    expect(dark.textMuted).not.toBe(light.textMuted);
  });
});
