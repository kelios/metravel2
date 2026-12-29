/**
 * #3605: место (город/страна/«Рядом»), подборка («Для детей», вело, тема, личные
 * срезы) и поиск — независимые условия каталога. «Краков» + «Для детей» дают
 * пересечение в любом порядке, поиск сужает активную выдачу, каждое условие
 * снимается отдельно, а пустое пересечение объясняется.
 */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps, ReactElement } from 'react';
import type QuestsMapSection from '@/screens/tabs/QuestsMapSection';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import type { QuestMeta } from '@/utils/questAdapters';
import { ALL_QUESTS_ID, KIDS_FILTER_ID, STORAGE_SELECTED_CITY } from '@/screens/tabs/QuestsScreen.helpers';
import QuestsScreen from '@/screens/tabs/QuestsScreen';
import { buildQuestCatalogConditions } from '@/screens/tabs/questCatalogConditions';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}), useIsFocused: () => true }));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/components/MapPage/Map.web', () => () => null);
jest.mock('@/screens/tabs/questCatalogLocation', () => ({ requestQuestCatalogLocation: async () => null }));
let mockSeoTitle = '';
jest.mock('@/components/seo/LazyInstantSEO', () => (props: { title: string }) => {
    mockSeoTitle = props.title;
    return null;
});
jest.mock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
jest.mock('@/hooks/useQuestReviewPrompt', () => ({ useQuestReviewPrompt: () => ({ prompt: null, dismiss: () => {} }) }));
jest.mock('@/hooks/useQuestsApi', () => ({ useQuestsList: () => ({ quests: mockQuests, loading: false, failed: false }) }));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ isMobile: false }),
    useBreakpoints: () => ({ isMobile: false, width: 1280 }),
}));
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    mockContentProps = props;
    return props.facetsSlot ?? null;
});

const quest = (id: string, cityId: string, cityName: string, countryCode: string, tags: string[] = []): QuestMeta => ({
    id, numericId: id.length, title: id, cityId, cityName, countryCode, lat: 50, lng: 20, points: 3, durationMin: 60,
    difficulty: 'easy', ratingAvg: null, ratingCount: 0, completionsCount: 0, viewsCount: 0, isCompletedByMe: false,
    firstCompleter: null, tags,
});

const mockQuests: QuestMeta[] = [
    quest('krakow-dragon-kids', '7', 'Краков', 'PL', ['kids']),
    quest('krakow-history', '7', 'Краков', 'PL'),
    quest('warsaw-mermaid-kids', '8', 'Варшава', 'PL', ['kids']),
    quest('minsk-center', '4', 'Минск', 'BY'),
];
const ids = () => mockContentProps.questsAll.map((q) => q.id);
const conditions = () => (mockContentProps.conditions ? buildQuestCatalogConditions(mockContentProps.conditions) : []);

// #4000: счётчик города считает активную подборку — «Для детей» оставляет в Кракове один квест.
const chooseKrakow = async (screen: Awaited<ReturnType<typeof render>>, label = 'Краков, 2 квеста') => {
    await fireEvent.press(screen.getByTestId('quests-country-toggle-PL'));
    await fireEvent.press(screen.getByLabelText(label));
};

beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    await AsyncStorage.clear();
});

it('Краков, затем «Для детей» — пересечение, город не снимается', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await chooseKrakow(screen);
    await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids', 'krakow-history']));

    await act(async () => { mockContentProps.onShowKids?.(); });
    await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids']));
    expect(mockContentProps.placeId).toBe('7');
    expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID);
    expect(conditions().map((c) => [c.key, c.label])).toEqual([['place', 'Краков'], ['slice', 'Для детей']]);
    expect(await AsyncStorage.getItem(STORAGE_SELECTED_CITY)).toBe(`7&${KIDS_FILTER_ID}`);
    // Заголовок вкладки считает итоговую выдачу, а не всю подборку каталога.
    await waitFor(() => expect(mockSeoTitle).toBe('Квесты для детей: 1 квест | MeTravel'));
});

it('«Для детей», затем Краков — тот же результат', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await act(async () => { mockContentProps.onShowKids?.(); });
    await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids', 'warsaw-mermaid-kids']));
    await chooseKrakow(screen, 'Краков, 1 квест');
    await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids']));
});

it('поиск сужает подборку, а не переключает выдачу; условия снимаются по одному', async () => {
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await act(async () => { mockContentProps.onShowKids?.(); });
    await act(async () => { mockContentProps.onSearchChange('krakow'); });
    await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids']));
    expect(conditions().map((c) => c.key)).toEqual(['slice', 'search']);

    await act(async () => { conditions().find((c) => c.key === 'slice')?.onRemove(); });
    await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids', 'krakow-history']));
    expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID);

    await act(async () => { conditions().find((c) => c.key === 'search')?.onRemove(); });
    await waitFor(() => expect(mockContentProps.questsAll).toHaveLength(4));
});

it('пустое пересечение остаётся пустым с двумя условиями, «Все квесты» снимает оба', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await fireEvent.press(screen.getByTestId('quests-country-toggle-BY'));
    await fireEvent.press(screen.getByLabelText('Минск, 1 квест'));
    await act(async () => { mockContentProps.onShowKids?.(); });
    await waitFor(() => expect(conditions()).toHaveLength(2));
    expect(mockContentProps.questsAll).toEqual([]);
    // Выбранный город с нулём в подборке остаётся в сайдбаре и честно показывает ноль (#4000).
    expect(screen.getByLabelText('Минск, 0 квестов')).toBeTruthy();

    await act(async () => { await mockContentProps.onResetFilters(); });
    await waitFor(() => expect(mockContentProps.questsAll).toHaveLength(4));
    expect(conditions()).toEqual([]);
});

it('#5536: поиск, пустой в выбранном городе, знает число по каталогу и переживает сброс места', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await fireEvent.press(screen.getByTestId('quests-country-toggle-BY'));
    await fireEvent.press(screen.getByLabelText('Минск, 1 квест'));
    await act(async () => { mockContentProps.onSearchChange('краков'); });
    await waitFor(() => expect(mockContentProps.searchTotal).toBe(2));
    expect(mockContentProps.questsAll).toEqual([]);

    await act(async () => { await mockContentProps.onResetFilters(); });
    await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids', 'krakow-history']));
    expect(mockContentProps.searchQuery).toBe('краков');

    await act(async () => { mockContentProps.onSearchChange('абвгд'); });
    await waitFor(() => expect(mockContentProps.searchTotal).toBe(0));
});

it('#5536: поиск, пустой внутри подборки, знает число по каталогу', async () => {
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await act(async () => { mockContentProps.onShowKids?.(); });
    await act(async () => { mockContentProps.onSearchChange('минск'); });
    await waitFor(() => expect(mockContentProps.searchTotal).toBe(1));
    expect(mockContentProps.questsAll).toEqual([]);
});

it('подборка сохраняет область карты, а выбор места её заменяет (ревью #3605)', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    const mapSection = () => (mockContentProps.mapSlot as ReactElement<ComponentProps<typeof QuestsMapSection>>).props;
    await act(async () => { mockContentProps.onToggleViewMode(); });
    await waitFor(() => expect(mockContentProps.mapSlot).toBeTruthy());
    await act(async () => { mapSection().setPendingMapArea({ latitude: 50, longitude: 20 }); });
    await waitFor(() => expect(mapSection().showMapAreaSearch).toBe(true));
    await act(async () => { mapSection().onSearchMapArea(); });
    await waitFor(() => expect(mockContentProps.isMapAreaActive).toBe(true));

    await act(async () => { mockContentProps.onShowKids?.(); });
    await waitFor(() => expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID));
    expect(mockContentProps.isMapAreaActive).toBe(true);

    await chooseKrakow(screen, 'Краков, 1 квест');
    await waitFor(() => expect(mockContentProps.placeId).toBe('7'));
    expect(mockContentProps.isMapAreaActive).toBe(false);
    expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID);
});

it('intersects dog and 90-minute walking controls with country and kids theme, and resets all', async () => {
    const original = [...mockQuests];
    mockQuests.splice(0, mockQuests.length,
        { ...original[0], tags: ['kids', 'citywalk'], petFriendly: true, durationMin: 90 },
        { ...original[1], tags: ['citywalk'], petFriendly: true, durationMin: 60 },
        { ...original[2], tags: ['kids', 'citywalk', 'ticket-required'], petFriendly: true },
        { ...original[3], tags: ['kids', 'citywalk'], petFriendly: true });
    try {
        const screen = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.questsAll).toHaveLength(4));
        await chooseKrakow(screen);
        await act(async () => { mockContentProps.onShowKids?.(); });
        await fireEvent.press(screen.getByTestId('quest-facet-dog'));
        await fireEvent.press(screen.getByTestId('quest-facet-walk-90'));
        await waitFor(() => expect(ids()).toEqual(['krakow-dragon-kids']));
        expect(mockContentProps.facetsActive).toBe(true);
        await fireEvent.press(screen.getByTestId('quest-facet-walk-60'));
        await waitFor(() => expect(ids()).toEqual([]));
        await act(async () => { await mockContentProps.onResetFilters(); });
        await waitFor(() => expect(ids()).toHaveLength(4));
        expect(mockContentProps.facetsActive).toBe(false);
    } finally { mockQuests.splice(0, mockQuests.length, ...original); }
});
