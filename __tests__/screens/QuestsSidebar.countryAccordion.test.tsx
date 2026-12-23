// Строка страны в сайдбаре каталога — только тумблер раскрытия её городов, а обзор всей страны —
// первым пунктом раскрытого списка (`openspec/specs/quest-catalog-sidebar/spec.md`). До этого
// (#1989) имя страны вело на отдельный экран `/quests/country/<slug>`, а счётчик с шевроном
// сворачивал список — одна строка делала два разных действия.

import { render, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';

import QuestsSidebar from '@/screens/tabs/QuestsSidebar';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { i18n } from '@/i18n';

// Сайдбар больше не ведёт на другой экран: если навигация вернётся, эти проверки её увидят.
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
  textOnDark: '#fff',
} as never;

const city = (id: string, name: string) => ({ id, name });

const baseProps = (overrides: Partial<ComponentProps<typeof QuestsSidebar>> = {}) => ({
  screenWidth: 1440,
  colors,
  viewMode: 'list' as const,
  selectedCityId: null,
  activeCountryCode: null,
  nearbyRequesting: false,
  nearbyId: 'nearby',
  kidsFilterId: 'kids',
  bikeFilterId: 'bike',
  areAllCountryGroupsCollapsed: false,
  collapsedCountryCodes: { BY: false, EE: false, OTHER: false },
  citiesByCountry: [
    { code: 'BY', name: 'Беларусь', cities: [city('brest', 'Брест'), city('minsk', 'Минск')] },
    { code: 'EE', name: 'Эстония', cities: [city('tallinn', 'Таллин')] },
    { code: 'OTHER', name: '', cities: [city('x1', 'Без страны 1'), city('x2', 'Без страны 2')] },
  ],
  cityQuestCountById: { minsk: 7, brest: 5, tallinn: 3, x1: 1, x2: 1 },
  spacingMd: DESIGN_TOKENS.spacing.md,
  onSelectCity: jest.fn(),
  onSetViewMode: jest.fn(),
  onToggleCountryGroup: jest.fn(),
  onToggleAllCountryGroups: jest.fn(),
  ...overrides,
});

describe('страна в сайдбаре каталога', () => {
  beforeEach(() => jest.clearAllMocks());

  it('нажатие по имени страны раскрывает её и никуда не ведёт', async () => {
    const props = baseProps({ collapsedCountryCodes: { BY: true, EE: true, OTHER: true } });
    const { getByText, queryByTestId } = await render(<QuestsSidebar {...props} />);

    await fireEvent.press(getByText('Беларусь'));

    expect(props.onToggleCountryGroup).toHaveBeenCalledWith('BY');
    expect(props.onSelectCity).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(queryByTestId('quests-country-link-BY')).toBeNull();
  });

  it('состояние раскрытия объявлено скринридеру и в ARIA', async () => {
    const props = baseProps({ collapsedCountryCodes: { BY: true, EE: false, OTHER: false } });
    const { getByTestId } = await render(<QuestsSidebar {...props} />);

    const collapsed = getByTestId('quests-country-toggle-BY');
    expect(collapsed.props['aria-expanded']).toBe(false);
    expect(collapsed.props.accessibilityState).toEqual({ expanded: false });
    const expanded = getByTestId('quests-country-toggle-EE');
    expect(expanded.props['aria-expanded']).toBe(true);
    expect(expanded.props.accessibilityRole).toBe('button');
  });

  it('#3607: тумблер страны объявляется целой фразой «Показать/Скрыть квесты: <страна>»', async () => {
    const props = baseProps({ collapsedCountryCodes: { BY: true, EE: false, OTHER: false } });
    const { getByTestId } = await render(<QuestsSidebar {...props} />);

    expect(getByTestId('quests-country-toggle-BY').props.accessibilityLabel).toBe('Показать квесты: Беларусь, 12 квестов');
    expect(getByTestId('quests-country-toggle-EE').props.accessibilityLabel).toBe('Скрыть квесты: Эстония, 3 квеста');
  });

  it('у страны с несколькими городами первым пунктом идёт «Все квесты страны»', async () => {
    const props = baseProps();
    const { getByTestId, getAllByRole } = await render(<QuestsSidebar {...props} />);

    const allCountry = getByTestId('quests-country-all-BY');
    expect(allCountry.props.accessibilityLabel).toBe('Все квесты страны Беларусь — 12 квестов');
    expect(allCountry.props['aria-pressed']).toBe(false);

    const byButtons = getAllByRole('button').map((button) => button.props.testID ?? button.props.accessibilityLabel);
    const allIndex = byButtons.indexOf('quests-country-all-BY');
    expect(byButtons[allIndex + 1]).toBe('Брест, 5 квестов');

    await fireEvent.press(allCountry);
    expect(props.onSelectCity).toHaveBeenCalledWith('__country__:BY');
    expect(props.onToggleCountryGroup).not.toHaveBeenCalled();
  });

  it('#4148: names Poland and another country without requiring a locative form', async () => {
    await i18n.changeLanguage('pl');
    try {
      const props = baseProps({
        collapsedCountryCodes: { PL: false, EE: false },
        citiesByCountry: [
          { code: 'PL', name: 'Polska', cities: [city('krakow', 'Kraków'), city('gdansk', 'Gdańsk')] },
          { code: 'EE', name: 'Estonia', cities: [city('tallinn', 'Tallinn'), city('tartu', 'Tartu')] },
        ],
        cityQuestCountById: { krakow: 3, gdansk: 2, tallinn: 3, tartu: 1 },
      });
      const { getByRole } = await render(<QuestsSidebar {...props} />);
      const poland = getByRole('button', { name: /^Polska: wszystkie questy — / });
      expect(getByRole('button', { name: /^Estonia: wszystkie questy — / })).toBeTruthy();
      await fireEvent.press(poland);
      expect(props.onSelectCity).toHaveBeenCalledWith('__country__:PL');
    } finally {
      await i18n.changeLanguage('ru');
    }
  });

  it('у страны с одним городом и у группы без страны пункта «вся страна» нет', async () => {
    const { queryByTestId } = await render(<QuestsSidebar {...baseProps()} />);
    expect(queryByTestId('quests-country-all-EE')).toBeNull();
    expect(queryByTestId('quests-country-all-OTHER')).toBeNull();
  });

  it('свёрнутая страна прячет свои пункты', async () => {
    const props = baseProps({ collapsedCountryCodes: { BY: true, EE: false, OTHER: false } });
    const { queryByTestId, queryByText } = await render(<QuestsSidebar {...props} />);
    expect(queryByTestId('quests-country-all-BY')).toBeNull();
    expect(queryByText('Минск')).toBeNull();
  });

  it('выбранная страна отмечена как нажатая', async () => {
    const { getByTestId } = await render(<QuestsSidebar {...baseProps({ selectedCityId: '__country__:BY' })} />);
    expect(getByTestId('quests-country-all-BY').props['aria-pressed']).toBe(true);
  });

  // Маркер идёт от `activeCountryCode` экрана — того же вывода, что раскрывает страну выбора.
  it.each([
    ['город', 'minsk'],
    ['вся страна', '__country__:BY'],
  ])('свёрнутая страна с выбором внутри (%s) показывает маркер', async (_label, selectedCityId) => {
    const props = baseProps({
      selectedCityId,
      activeCountryCode: 'BY',
      collapsedCountryCodes: { BY: true, EE: true, OTHER: true },
    });
    const { getByTestId, getByText, queryByTestId } = await render(<QuestsSidebar {...props} />);

    expect(getByTestId('quests-country-active-BY')).toBeTruthy();
    expect(getByTestId('quests-country-toggle-BY').props.accessibilityLabel).toMatch(/, выбрано$/);
    expect(queryByTestId('quests-country-active-EE')).toBeNull();
    // Оранжевый текст на светлой поверхности — `brandText` (`docs/DESIGN_SYSTEM.md`), не `brandDark`.
    expect(StyleSheet.flatten(getByText('Беларусь').props.style).color).toBe('#a95000');
  });

  it('у раскрытой страны маркера нет — выбор виден в самом списке', async () => {
    const { queryByTestId } = await render(<QuestsSidebar {...baseProps({ selectedCityId: 'minsk', activeCountryCode: 'BY' })} />);
    expect(queryByTestId('quests-country-active-BY')).toBeNull();
  });

  it('раскрытие страны не закрывает мобильный drawer', async () => {
    const onCloseDrawer = jest.fn();
    const { getByTestId } = await render(<QuestsSidebar {...baseProps({ onCloseDrawer })} />);
    await fireEvent.press(getByTestId('quests-country-toggle-BY'));
    expect(onCloseDrawer).not.toHaveBeenCalled();
  });

  it.each([390, 1440])('строка страны — зона нажатия не меньше 44 px при ширине %s', async (width) => {
    const { getByTestId } = await render(<QuestsSidebar {...baseProps({ screenWidth: width })} />);
    const style = StyleSheet.flatten(getByTestId('quests-country-toggle-BY').props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });
});

describe('подборки в сайдбаре каталога', () => {
  const themes = [
    { id: 'first-visit', selectionId: '__theme__:first-visit', label: 'Впервые в городе', icon: 'camera' as const },
    { id: 'legends', selectionId: '__theme__:legends', label: 'Легенды и призраки', icon: 'feather' as const },
  ];
  const cityQuestCountById = { '__theme__:first-visit': 5, '__theme__:legends': 2 };

  it('«для кого» видно сразу, жанры — в свёрнутой группе', async () => {
    const view = await render(<QuestsSidebar {...baseProps({ themes, cityQuestCountById })} />);
    expect(view.getByTestId('quests-sidebar-theme-first-visit')).toBeTruthy();
    expect(view.queryByTestId('quests-sidebar-theme-legends')).toBeNull();
    const toggle = view.getByTestId('quests-sidebar-secondary-themes');
    expect(toggle.props.accessibilityState.expanded).toBe(false);
    await fireEvent.press(toggle);
    expect(view.getByTestId('quests-sidebar-theme-legends')).toBeTruthy();
  });

  it('выбранный жанр держит группу раскрытой', async () => {
    const view = await render(<QuestsSidebar {...baseProps({ themes, cityQuestCountById, selectedSliceId: '__theme__:legends' })} />);
    expect(view.getByTestId('quests-sidebar-theme-legends')).toBeTruthy();
  });

  it('без жанровых подборок группы нет', async () => {
    const view = await render(<QuestsSidebar {...baseProps({ themes: themes.slice(0, 1), cityQuestCountById })} />);
    expect(view.queryByTestId('quests-sidebar-secondary-themes')).toBeNull();
  });
});
