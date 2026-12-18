/**
 * #1791: личный статус прохождения приходил в каждом элементе каталога, но
 * отобрать по нему было нечем — «Пройден» жил только бейджем на карточке.
 * Тест сторожит границу видимости (гость не получает новых элементов
 * управления), сами срезы, счётчики и то, что выход из аккаунта не оставляет
 * каталог в личном фильтре.
 */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps } from 'react';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import type { QuestMeta } from '@/utils/questAdapters';
import {
    ALL_QUESTS_ID,
    COMPLETED_FILTER_ID,
    COMPLETED_BY_OTHERS_FILTER_ID,
    STORAGE_SELECTED_CITY,
    UNCOMPLETED_FILTER_ID,
} from '@/screens/tabs/QuestsScreen.helpers';
import { STORAGE_PENDING_CATALOG_SELECTION } from '@/utils/questCatalogSelection';
import { useAuthStore } from '@/stores/authStore';
import QuestsScreen from '@/screens/tabs/QuestsScreen';
import { buildQuestCatalogConditions } from '@/screens/tabs/questCatalogConditions';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;
const conditions = () => (mockContentProps.conditions ? buildQuestCatalogConditions(mockContentProps.conditions) : []);
let mockQuests: QuestMeta[] = [];
let mockMobile = false;
let mockFocused = true;

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}), useIsFocused: () => mockFocused }));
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
    useResponsive: () => ({ isMobile: mockMobile }),
    useBreakpoints: () => ({ isMobile: mockMobile, width: mockMobile ? 390 : 1280 }),
}));
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    const { Pressable } = require('react-native') as typeof import('react-native');
    mockContentProps = props;
    return <Pressable testID="open-filters" onPress={props.onOpenFilterDrawer} />;
});

const quest = (id: string, isCompletedByMe: boolean): QuestMeta => ({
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
    completionsCount: isCompletedByMe ? 1 : 0,
    viewsCount: 0,
    isCompletedByMe,
    firstCompleter: null,
});

const CATALOG = () => [
    quest('walked-one', true),
    quest('fresh-one', false),
    quest('walked-two', true),
    quest('fresh-two', false),
];

const signIn = () => useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '109' });
const signOut = () => useAuthStore.setState({ isAuthenticated: false, authReady: true, userId: null });

beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    mockMobile = false;
    mockFocused = true;
    mockQuests = CATALOG();
    signOut();
    await AsyncStorage.clear();
    jest.clearAllMocks();
});

afterAll(() => {
    useAuthStore.setState({ isAuthenticated: false, authReady: false, userId: null });
});

describe.each([false, true])('personal catalog slices (mobile=%s)', (mobile) => {
    it('keeps the guest catalog free of personal controls', async () => {
        mockMobile = mobile;
        const { getByTestId, queryByTestId } = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
        if (mobile) await fireEvent.press(getByTestId('open-filters'));

        expect(queryByTestId('quests-sidebar-completed-button')).toBeNull();
        expect(queryByTestId('quests-sidebar-uncompleted-button')).toBeNull();
        expect(queryByTestId('quests-sidebar-completed-by-others-button')).toBeNull();
        expect(mockContentProps.questsAll).toHaveLength(4);
    });

    it('slices the catalog by personal completion for a signed-in player', async () => {
        mockMobile = mobile;
        signIn();
        const { getByTestId } = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
        if (mobile) await fireEvent.press(getByTestId('open-filters'));

        const completed = getByTestId('quests-sidebar-completed-button');
        expect(completed.props.accessibilityLabel).toBe('Пройденные мной квесты, 2 квеста');
        await fireEvent.press(completed);

        await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['walked-one', 'walked-two']));
        expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID);
        expect(mockContentProps.filtersActive).toBe(true);
        expect(AsyncStorage.setItem).toHaveBeenCalledWith(STORAGE_SELECTED_CITY, COMPLETED_FILTER_ID);

        if (mobile) await fireEvent.press(getByTestId('open-filters'));
        expect(getByTestId('quests-sidebar-completed-button').props.accessibilityState.selected).toBe(true);

        await fireEvent.press(getByTestId('quests-sidebar-uncompleted-button'));
        await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['fresh-one', 'fresh-two']));
        expect(mockContentProps.selectedCityId).toBe(UNCOMPLETED_FILTER_ID);
    });
});

const SHARED_CATALOG = () => [
    quest('mine-only', true),
    { ...quest('other-only', false), completionsCount: 3 },
    { ...quest('mine-and-other', true), completionsCount: 2 },
    quest('nobody', false),
];

describe.each([false, true])('completed by others (mobile=%s)', (mobile) => {
    it('counts quests rather than completions and includes shared completions, excluding mine-only and untouched quests', async () => {
        mockMobile = mobile;
        mockQuests = SHARED_CATALOG();
        signIn();
        const { getByTestId, getByText } = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
        if (mobile) await fireEvent.press(getByTestId('open-filters'));

        expect(getByText('Пройдено мной')).toBeTruthy();
        expect(getByText('Пройдено другими')).toBeTruthy();
        expect(getByText('Ещё не пройдено мной')).toBeTruthy();
        const others = getByTestId('quests-sidebar-completed-by-others-button');
        expect(others.props.accessibilityLabel).toBe('Пройденные другими игроками квесты, 2 квеста');
        expect(getByTestId('quests-sidebar-completed-button').props.accessibilityLabel)
            .toBe('Пройденные мной квесты, 2 квеста');
        await fireEvent.press(others);
        await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['other-only', 'mine-and-other']));
        expect(mockContentProps.selectedCityId).toBe(COMPLETED_BY_OTHERS_FILTER_ID);
        expect(mockContentProps.filtersActive).toBe(true);
        expect(AsyncStorage.setItem).toHaveBeenCalledWith(STORAGE_SELECTED_CITY, COMPLETED_BY_OTHERS_FILTER_ID);

        if (mobile) await fireEvent.press(getByTestId('open-filters'));
        expect(getByTestId('quests-sidebar-completed-by-others-button').props.accessibilityState.selected).toBe(true);
        await fireEvent.press(getByTestId('quests-sidebar-completed-button'));
        await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['mine-only', 'mine-and-other']));
        await act(async () => {
            await mockContentProps.onResetFilters();
        });
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
        expect(mockContentProps.questsAll).toHaveLength(4);
    });

    it('sorts within the others slice; search and city narrow it instead of replacing it (#3605)', async () => {
        mockMobile = mobile;
        mockQuests = SHARED_CATALOG().reverse();
        signIn();
        const { getByTestId, getByLabelText } = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
        if (mobile) await fireEvent.press(getByTestId('open-filters'));
        await fireEvent.press(getByTestId('quests-sidebar-completed-by-others-button'));
        await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['mine-and-other', 'other-only']));
        expect(mockContentProps.availableSortOrders?.includes('popular')).toBe(true);
        await act(() => mockContentProps.onSelectSortOrder?.('popular'));
        await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['other-only', 'mine-and-other']));

        // Поиск сужает активную выдачу: «mine-only» не пройден другими — пересечение пусто.
        await act(() => mockContentProps.onSearchChange('mine-only'));
        await waitFor(() => expect(conditions().map((c) => c.key)).toEqual(['slice', 'search']));
        expect(mockContentProps.questsAll).toEqual([]);
        await act(() => mockContentProps.onSearchChange('other-only'));
        await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['other-only']));
        await act(() => mockContentProps.onSearchChange(''));
        await waitFor(() => expect(mockContentProps.questsAll).toHaveLength(2));
        expect(mockContentProps.selectedCityId).toBe(COMPLETED_BY_OTHERS_FILTER_ID);

        if (mobile) await fireEvent.press(getByTestId('open-filters'));
        // Страны свёрнуты при входе: город виден после раскрытия его страны.
        await fireEvent.press(getByTestId('quests-country-toggle-BY'));
        // #4000: счётчик города — квесты подборки в нём, столько же карточек даст выбор.
        await fireEvent.press(getByLabelText('Минск, 2 квеста'));
        // Город — второе условие: подборка остаётся, выдача — её квесты в Минске.
        await waitFor(() => expect(mockContentProps.placeId).toBe('minsk'));
        expect(mockContentProps.sliceId).toBe(COMPLETED_BY_OTHERS_FILTER_ID);
        expect(mockContentProps.questsAll).toHaveLength(2);
        await act(() => conditions().find((c) => c.key === 'slice')?.onRemove());
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe('minsk'));
        expect(mockContentProps.questsAll).toHaveLength(4);
    });

    it('restores the others slice through authentication hydration and resets it on sign-out', async () => {
        mockMobile = mobile;
        mockQuests = SHARED_CATALOG();
        await AsyncStorage.setItem(STORAGE_SELECTED_CITY, COMPLETED_BY_OTHERS_FILTER_ID);
        useAuthStore.setState({ isAuthenticated: false, authReady: false, userId: null });
        const { rerender } = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(COMPLETED_BY_OTHERS_FILTER_ID));
        expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['other-only', 'mine-and-other']);

        signIn();
        await rerender(<QuestsScreen />);
        expect(mockContentProps.selectedCityId).toBe(COMPLETED_BY_OTHERS_FILTER_ID);
        signOut();
        await rerender(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
        expect(mockContentProps.questsAll).toHaveLength(4);
    });

    it('hides an empty others slice and clears a saved selection when only my completions remain', async () => {
        mockMobile = mobile;
        signIn();
        await AsyncStorage.setItem(STORAGE_SELECTED_CITY, COMPLETED_BY_OTHERS_FILTER_ID);
        const { getByTestId, queryByTestId } = await render(<QuestsScreen />);
        await waitFor(() => {
            expect(AsyncStorage.setItem).toHaveBeenCalledWith(STORAGE_SELECTED_CITY, ALL_QUESTS_ID);
            expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID);
            expect(mockContentProps.questsAll).toHaveLength(4);
        });
        if (mobile) await fireEvent.press(getByTestId('open-filters'));
        expect(queryByTestId('quests-sidebar-completed-by-others-button')).toBeNull();
    });

    it('hides others for a shared offline snapshot and makes the filter available after refresh', async () => {
        mockMobile = mobile;
        signIn();
        mockQuests = SHARED_CATALOG().map((quest) => ({
            ...quest, isCompletedByMe: false, personalStatusUnavailable: true,
        }));
        await AsyncStorage.setItem(STORAGE_SELECTED_CITY, COMPLETED_BY_OTHERS_FILTER_ID);
        const { getByTestId, queryByTestId, rerender } = await render(<QuestsScreen />);
        await waitFor(() => {
            expect(AsyncStorage.setItem).toHaveBeenCalledWith(STORAGE_SELECTED_CITY, ALL_QUESTS_ID);
            expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID);
        });
        if (mobile) await fireEvent.press(getByTestId('open-filters'));
        expect(queryByTestId('quests-sidebar-completed-by-others-button')).toBeNull();

        mockQuests = SHARED_CATALOG();
        await rerender(<QuestsScreen />);
        await fireEvent.press(getByTestId('quests-sidebar-completed-by-others-button'));
        await waitFor(() => expect(mockContentProps.questsAll.map((quest) => quest.id))
            .toEqual(['other-only', 'mine-and-other']));
    });
});

it('offers «Пройденные» to a player with nothing completed, but not the redundant inverse', async () => {
    // «Не пройденные» при нуле прохождений дословно повторяют весь каталог —
    // второй кнопки «Все квесты» в сайдбаре быть не должно.
    mockQuests = [quest('fresh-one', false), quest('fresh-two', false)];
    signIn();

    const { getByTestId, queryByTestId } = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));

    const completed = getByTestId('quests-sidebar-completed-button');
    expect(completed.props.accessibilityLabel).toBe('Пройденные мной квесты, 0 квестов');
    expect(queryByTestId('quests-sidebar-uncompleted-button')).toBeNull();

    await fireEvent.press(completed);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID));
    expect(mockContentProps.questsAll).toHaveLength(0);
});

it('hides «Не пройденные» when the player has closed the whole catalog', async () => {
    // Зеркальный тупик: строка со счётчиком 0 вела бы в пустую сетку, которую
    // (в отличие от «Пройденных») объяснить нечем.
    mockQuests = [quest('walked-one', true), quest('walked-two', true)];
    signIn();

    const { getByTestId, queryByTestId } = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));

    expect(getByTestId('quests-sidebar-completed-button')).toBeTruthy();
    expect(queryByTestId('quests-sidebar-uncompleted-button')).toBeNull();
});

it('drops a personal slice when the player signs out', async () => {
    signIn();
    const { getByTestId, rerender } = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await fireEvent.press(getByTestId('quests-sidebar-completed-button'));
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID));

    signOut();
    await rerender(<QuestsScreen />);

    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    expect(mockContentProps.questsAll).toHaveLength(4);
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(STORAGE_SELECTED_CITY, ALL_QUESTS_ID);
});

it('holds a restored personal slice until auth is resolved', async () => {
    // Web-сессия стартует гостевой и опознаётся позже. Сброс до `authReady`
    // отбирал бы у вернувшегося игрока сохранённый фильтр на каждом заходе.
    await AsyncStorage.setItem(STORAGE_SELECTED_CITY, COMPLETED_FILTER_ID);
    useAuthStore.setState({ isAuthenticated: false, authReady: false, userId: null });

    const { rerender } = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID));
    // Каталог приходит персональным (`Vary: Authorization`), поэтому срез
    // наполнен ещё до опознания сессии: гейт по `isAuthenticated` показывал бы
    // вернувшемуся игроку «вы ещё не прошли ни одного квеста».
    expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['walked-one', 'walked-two']);

    signIn();
    await rerender(<QuestsScreen />);

    await waitFor(() => expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['walked-one', 'walked-two']));
    expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID);
});

it('counts cities inside the personal filter and intersects the two (#3605, #4000)', async () => {
    // Город не пропадает из-за пройденного, но его счётчик — квесты активного
    // личного среза: ровно столько карточек показывает выбор города (#4000).
    signIn();
    const { getByLabelText, getByTestId } = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));

    await fireEvent.press(getByTestId('quests-sidebar-completed-button'));
    await waitFor(() => expect(mockContentProps.questsAll).toHaveLength(2));

    // Страны свёрнуты при входе: город виден после раскрытия его страны.
    await fireEvent.press(getByTestId('quests-country-toggle-BY'));
    await fireEvent.press(getByLabelText('Минск, 2 квеста'));
    await waitFor(() => expect(mockContentProps.placeId).toBe('minsk'));
    expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['walked-one', 'walked-two']);
    expect(await AsyncStorage.getItem(STORAGE_SELECTED_CITY)).toBe(`minsk&${COMPLETED_FILTER_ID}`);

    await act(() => conditions().find((c) => c.key === 'slice')?.onRemove());
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe('minsk'));
    expect(mockContentProps.questsAll.map((q) => q.id)).toEqual([
        'walked-one', 'fresh-one', 'walked-two', 'fresh-two',
    ]);
});

describe('передача среза из профиля (#1794)', () => {
    it('применяет отложенный срез на холодном старте каталога', async () => {
        signIn();
        await AsyncStorage.setItem(STORAGE_PENDING_CATALOG_SELECTION, COMPLETED_FILTER_ID);

        await render(<QuestsScreen />);

        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID));
        expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['walked-one', 'walked-two']);
        expect(await AsyncStorage.getItem(STORAGE_PENDING_CATALOG_SELECTION)).toBeNull();
        expect(AsyncStorage.setItem).toHaveBeenCalledWith(STORAGE_SELECTED_CITY, COMPLETED_FILTER_ID);
    });

    it('применяет его и на уже открытой вкладке — ради этого случая ключ и заведён', async () => {
        // Вкладка каталога живёт всю сессию: `router.push` из профиля второй
        // экземпляр не создаёт, а mount-эффект больше не выполнится. Без
        // приёма на фокусе кнопка «Показать все» показывала бы прежний срез.
        signIn();
        const { rerender } = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));

        await AsyncStorage.setItem(STORAGE_PENDING_CATALOG_SELECTION, COMPLETED_FILTER_ID);
        mockFocused = false;
        await rerender(<QuestsScreen />);
        mockFocused = true;
        await rerender(<QuestsScreen />);

        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID));
        expect(await AsyncStorage.getItem(STORAGE_PENDING_CATALOG_SELECTION)).toBeNull();
    });

    it('не возвращает срез на следующий заход: ключ одноразовый', async () => {
        signIn();
        await AsyncStorage.setItem(STORAGE_PENDING_CATALOG_SELECTION, COMPLETED_FILTER_ID);
        const { rerender } = await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(COMPLETED_FILTER_ID));

        await act(async () => {
            await mockContentProps.onResetFilters();
        });
        await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));

        mockFocused = false;
        await rerender(<QuestsScreen />);
        mockFocused = true;
        await rerender(<QuestsScreen />);

        await waitFor(() => expect(mockContentProps.questsAll).toHaveLength(4));
        expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID);
    });
});

it.each([false, true])('hides empty personal slices in the selected city (mobile=%s)', async (mobile) => {
    mockMobile = mobile;
    signIn();
    mockQuests = [
        quest('minsk-mine', true),
        { ...quest('grodno-others', false), cityId: 'grodno', cityName: 'Гродно', completionsCount: 2 },
    ];
    const { getByTestId, getByLabelText, queryByTestId } = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    const completed = 'quests-sidebar-completed-button';
    const others = 'quests-sidebar-completed-by-others-button';
    const uncompleted = 'quests-sidebar-uncompleted-button';
    if (mobile) await fireEvent.press(getByTestId('open-filters'));
    expect(getByTestId(others)).toBeTruthy();
    await fireEvent.press(getByTestId('quests-country-toggle-BY'));
    await fireEvent.press(getByLabelText('Минск, 1 квест'));
    await waitFor(() => expect(mockContentProps.placeId).toBe('minsk'));
    if (mobile) await fireEvent.press(getByTestId('open-filters'));
    expect(getByTestId(completed).props.accessibilityLabel).toMatch(/1 квест/);
    expect(queryByTestId(others)).toBeNull();
    expect(queryByTestId(uncompleted)).toBeNull();

    await fireEvent.press(getByLabelText('Гродно, 1 квест'));
    await waitFor(() => expect(mockContentProps.placeId).toBe('grodno'));
    if (mobile) await fireEvent.press(getByTestId('open-filters'));
    expect(queryByTestId(completed)).toBeNull();
    expect(getByTestId(others).props.accessibilityLabel).toMatch(/1 квест/);
    expect(getByTestId(uncompleted).props.accessibilityLabel).toMatch(/1 квест/);
});
