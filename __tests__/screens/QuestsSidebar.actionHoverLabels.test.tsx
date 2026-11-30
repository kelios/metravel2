// Подписи-чипы кнопок шапки сайдбара каталога — web-аффорданс наведения. Скрыты
// они только веб-стилем `opacity: 0`, поэтому на native iPad (не-overlay ширина,
// не-мобильная ветка SidebarActionButton) абсолютные чипы всех пяти кнопок
// рисовались всегда и налезали друг на друга: «Показ… Рядом Д… Развернуть все»
// (QA iOS 1.0.6 (17), F-02). На native подпись живёт только в accessibilityLabel.

import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import type { ComponentProps } from 'react';

import QuestsSidebar from '@/screens/tabs/QuestsSidebar';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { translate as i18nT } from '@/i18n';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const colors = {
  primary: '#f5842c',
  brand: '#f5842c',
  brandDark: '#c25e10',
  brandText: '#a95000',
  textOnPrimary: '#fff',
  textMuted: '#888',
  text: '#111',
  textSubtle: '#555',
  background: '#fff',
  backgroundSecondary: '#eee',
  backgroundTertiary: '#ddd',
  border: '#ccc',
  borderLight: '#ddd',
  textOnDark: '#fff',
} as never;

const baseProps = (screenWidth: number): ComponentProps<typeof QuestsSidebar> => ({
  screenWidth,
  colors,
  viewMode: 'list',
  selectedCityId: null,
  activeCountryCode: null,
  nearbyRequesting: false,
  nearbyId: 'nearby',
  kidsFilterId: 'kids',
  bikeFilterId: 'bike',
  areAllCountryGroupsCollapsed: true,
  collapsedCountryCodes: { BY: true },
  citiesByCountry: [{ code: 'BY', name: 'Беларусь', cities: [{ id: 'minsk', name: 'Минск' }] }],
  cityQuestCountById: { minsk: 7, nearby: 3 },
  spacingMd: DESIGN_TOKENS.spacing.md,
  onSelectCity: jest.fn(),
  onSetViewMode: jest.fn(),
  onToggleCountryGroup: jest.fn(),
  onToggleAllCountryGroups: jest.fn(),
});

const hoverLabels = () => [
  i18nT('quests:screens.tabs.QuestsSidebar.pokazat_na_karte_6180ef1d'),
  i18nT('quests:screens.tabs.QuestsSidebar.dlya_detey_1655148c'),
  i18nT('quests:screens.tabs.QuestsSidebar.razvernut_vse_d7cac57a'),
];

describe('подписи кнопок шапки сайдбара квестов', () => {
  const originalOS = Platform.OS;
  const setOS = (os: typeof Platform.OS) =>
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

  afterEach(() => setOS(originalOS));

  it.each([
    ['iPad portrait', 820],
    ['iPad landscape', 1180],
    ['iPad Pro landscape', 1366],
  ])('native %s: чипы-подсказки не рендерятся, подпись остаётся в accessibilityLabel', async (_name, width) => {
    setOS('ios');
    const { queryByText, getByTestId } = await render(<QuestsSidebar {...baseProps(width)} />);

    for (const label of hoverLabels()) {
      expect(queryByText(label)).toBeNull();
    }
    expect(getByTestId('quests-sidebar-toggle-view-mode').props.accessibilityLabel).toBe(
      i18nT('quests:screens.tabs.QuestsSidebar.pokazat_kvesty_na_karte_d06a6df4'),
    );
    expect(getByTestId('quests-sidebar-toggle-all-countries').props.accessibilityLabel).toBe(
      i18nT('quests:screens.tabs.QuestsSidebar.razvernut_vse_strany_58a7fc2c'),
    );
  });

  it('web desktop: чипы-подсказки остаются (раскрываются наведением)', async () => {
    setOS('web');
    const { getByText } = await render(<QuestsSidebar {...baseProps(1440)} />);

    for (const label of hoverLabels()) {
      expect(getByText(label)).toBeTruthy();
    }
  });
});
