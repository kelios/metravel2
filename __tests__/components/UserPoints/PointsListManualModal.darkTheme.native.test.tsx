// #5350: плейсхолдеры формы «Добавить точку вручную» читали
// `DESIGN_TOKENS.colors.textMuted` — на native литерал светлой палитры (#636363),
// в тёмной теме почти не видный на тёмном поле. Цвет обязан идти из темы.

import { Platform } from 'react-native';
import React from 'react';
import { render } from '@testing-library/react-native';

import { PointsListManualModal } from '@/components/UserPoints/PointsListManualModal';
import { DESIGN_TOKENS, getThemedColors } from '@/constants/designSystem';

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

const noop = () => {};

const renderModal = () =>
  render(
    <PointsListManualModal
      styles={{} as any}
      visible
      editingPointId={null}
      onClose={noop}
      manualName=""
      onChangeName={noop}
      manualError={null}
      manualCoords=""
      manualLat=""
      onChangeLat={noop}
      manualLng=""
      onChangeLng={noop}
      categoryOptions={[]}
      manualCategoryIds={[]}
      onChangeCategoryIds={noop}
      manualColorOptions={[]}
      manualColor=""
      onChangeColor={noop}
      isSavingManual={false}
      onSave={noop}
    />,
  );

describe('PointsListManualModal: плейсхолдеры в тёмной теме на native (#5350)', () => {
  it('берут textMuted тёмной палитры, а не замороженный светлый литерал', async () => {
    const dark = getThemedColors(true);
    expect(Platform.OS).not.toBe('web');
    expect(dark.textMuted).not.toBe(DESIGN_TOKENS.colors.textMuted);

    const screen = await renderModal();
    const inputs = [
      screen.getByPlaceholderText('Например: Любимое кафе'),
      screen.getByPlaceholderText('50.000000'),
      screen.getByPlaceholderText('20.000000'),
    ];

    for (const input of inputs) expect(input.props.placeholderTextColor).toBe(dark.textMuted);
  });
});
