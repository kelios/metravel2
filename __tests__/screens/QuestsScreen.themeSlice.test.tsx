/**
 * #2377: тематическая подборка — тот же слот выбора `__theme__:<id>`, что
 * город и страна. Тест сторожит, что валидатор выбора после загрузки каталога
 * не сбрасывает тему в «Все квесты», что сохранённая тема (в том числе вне
 * сезона) восстанавливается со своими квестами, а неизвестная — сбрасывается.
 */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps } from 'react';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import type { QuestMeta } from '@/utils/questAdapters';
import { ALL_QUESTS_ID, STORAGE_SELECTED_CITY } from '@/screens/tabs/QuestsScreen.helpers';
import { toThemeSelectionId } from '@/utils/questCatalogSelection';
import QuestsScreen from '@/screens/tabs/QuestsScreen';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;
const mockRenderedConditionSlices = new Set<string | null | undefined>();
let mockQuests: QuestMeta[] = [];
let mockThemeQuery: string | string[] | undefined;

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ theme: mockThemeQuery }), useIsFocused: () => true }));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/components/MapPage/Map.web', () => () => null);
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
jest.mock('@/hooks/useQuestReviewPrompt', () => ({
    useQuestReviewPrompt: () => ({ prompt: null, dismiss: () => {} }),
}));
jest.mock('@/hooks/useQuestsApi', () => ({
    useQuestsList: () => ({ quests: mockQuests, loading: false, failed: false }),
}));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ isMobile: false }),
    useBreakpoints: () => ({ isMobile: false, width: 1280 }),
}));
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    mockContentProps = props;
    mockRenderedConditionSlices.add(props.conditions?.sliceId);
    return null;
});

const quest = (id: string, tags: string[]): QuestMeta => ({
    id,
    numericId: id.length,
    title: id,
    cityId: 'minsk',
    cityName: 'Минск',
    countryCode: 'BY',
    lat: 53.9,
    lng: 27.56,
    points: 3,
    durationMin: 60,
    difficulty: 'easy',
    ratingAvg: null,
    ratingCount: 0,
    completionsCount: 0,
    viewsCount: 0,
    isCompletedByMe: false,
    firstCompleter: null,
    tags,
});

const CATALOG = () => [
    quest('ghosts', ['halloween', 'mystic']),
    quest('myths', ['myth']),
    quest('plain', ['history']),
];

beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    mockQuests = CATALOG();
    mockThemeQuery = undefined;
    mockRenderedConditionSlices.clear();
    await AsyncStorage.clear();
    jest.clearAllMocks();
});

it('keeps a selected theme after the catalog validates the selection', async () => {
    const { getByTestId } = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    // Пустое хранилище само пишет «Все квесты» при восстановлении — считаем записи после.
    jest.clearAllMocks();

    await fireEvent.press(getByTestId('quests-sidebar-secondary-themes'));
    const legends = getByTestId('quests-sidebar-theme-legends');
    expect(legends.props.accessibilityLabel).toBe('Легенды и призраки: 2 квеста');
    await fireEvent.press(legends);

    const legendsId = toThemeSelectionId('legends');
    await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['ghosts', 'myths']));
    expect(mockContentProps.selectedCityId).toBe(legendsId);
    expect(mockContentProps.filtersActive).toBe(true);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(STORAGE_SELECTED_CITY, legendsId);
    expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(STORAGE_SELECTED_CITY, ALL_QUESTS_ID);
});

it('restores a stored seasonal theme with its quests regardless of the season window', async () => {
    const halloweenId = toThemeSelectionId('halloween');
    await AsyncStorage.setItem(STORAGE_SELECTED_CITY, halloweenId);
    jest.clearAllMocks();
    await render(<QuestsScreen />);

    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(halloweenId));
    expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['ghosts']);
    expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(STORAGE_SELECTED_CITY, ALL_QUESTS_ID);
});

it('discards an unknown stored theme before reserving chips and keeps a valid city', async () => {
    const removed = toThemeSelectionId('removed-theme');
    await AsyncStorage.setItem(STORAGE_SELECTED_CITY, `minsk&${removed}`);
    await render(<QuestsScreen />);

    await waitFor(() => {
        expect(mockContentProps.selectedCityId).toBe('minsk');
        expect(AsyncStorage.setItem).toHaveBeenCalledWith(STORAGE_SELECTED_CITY, 'minsk');
    });
    expect(mockRenderedConditionSlices.has(removed)).toBe(false);
    expect(mockContentProps.questsAll).toHaveLength(3);
});


it('URL entry filters real catalog tags, Reset stays All and a later URL applies once', async () => {
    mockThemeQuery = 'LEGENDS';
    await AsyncStorage.setItem(STORAGE_SELECTED_CITY, 'minsk');
    const view = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['ghosts', 'myths']));
    expect(mockContentProps.selectedCityId).toBe('__theme__:legends');
    await act(async () => { await mockContentProps.onResetFilters(); });
    await view.rerender(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    expect(mockContentProps.questsAll).toHaveLength(3);
    mockThemeQuery = 'unknown';
    await view.rerender(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    mockThemeQuery = 'legends';
    await view.rerender(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe('__theme__:legends'));
});

it('keeps newer URL intent when the same render invalidates the previous city', async () => {
    await AsyncStorage.setItem(STORAGE_SELECTED_CITY, 'minsk');
    const view = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe('minsk'));
    mockQuests = CATALOG().map((item) => ({ ...item, cityId: 'grodno', cityName: 'Гродно' }));
    mockThemeQuery = 'legends';
    await view.rerender(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe('__theme__:legends'));
    expect(mockContentProps.questsAll.map((item) => item.id)).toEqual(['ghosts', 'myths']);
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(STORAGE_SELECTED_CITY, '__theme__:legends');
});
