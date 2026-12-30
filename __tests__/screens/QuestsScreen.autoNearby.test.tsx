/**
 * #5467: каталог на телефоне открывается квестами рядом. Проверяется именно экран:
 * когда позиция спрашивается сама, что человек видит без квестов рядом и чей выбор
 * автовход не трогает.
 */
import { act, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps } from 'react';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import QuestsScreen, { type QuestsCatalogRoute } from '@/screens/tabs/QuestsScreen';
import { ALL_QUESTS_ID, KIDS_FILTER_ID, NEARBY_ID } from '@/screens/tabs/QuestsScreen.helpers';
import { STORAGE_PENDING_CATALOG_SELECTION, STORAGE_SELECTED_CITY } from '@/utils/questCatalogSelection';
import type { QuestMeta } from '@/utils/questAdapters';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;
let mockFrames: Pick<ContentProps, 'dataLoaded' | 'placeId' | 'questsAll'>[] = [];
const mockRequestLocation = jest.fn();
let mockSearchParams: Record<string, string> = {};
let mockFocused = true;
let mockIsMobile = true;
let mockFailed = false;

jest.mock('expo-router', () => ({
    useLocalSearchParams: () => mockSearchParams, useIsFocused: () => mockFocused,
    useFocusEffect: () => {}, usePathname: () => '/quests', useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }),
}));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/screens/tabs/questCatalogLocation', () => ({
    ...jest.requireActual('@/screens/tabs/questCatalogLocation'),
    requestQuestCatalogLocation: (...args: unknown[]) => mockRequestLocation(...args),
}));
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
jest.mock('@/hooks/useQuestReviewPrompt', () => ({ useQuestReviewPrompt: () => ({ prompt: null, dismiss: () => {} }) }));
jest.mock('@/hooks/useQuestsApi', () => ({ useQuestsList: () => ({ quests: mockFailed ? mockNoQuests : mockQuests, loading: false, failed: mockFailed }) }));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ isMobile: mockIsMobile }),
    useBreakpoints: () => ({ isMobile: mockIsMobile, width: mockIsMobile ? 390 : 1280 }),
}));
jest.mock('@/screens/tabs/QuestsMapSection', () => () => null);
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    mockContentProps = props;
    mockFrames.push(props);
    return null;
});

const quest = (id: string, cityId: string, lat: number, lng: number): QuestMeta => ({
    id, numericId: id.length, title: id, cityId, cityName: cityId, countryCode: 'BY', lat, lng, points: 3, durationMin: 60,
    difficulty: 'easy', ratingAvg: null, ratingCount: 0, completionsCount: 0, viewsCount: 0, isCompletedByMe: false,
    firstCompleter: null, contentLocale: 'ru', availableLocales: ['ru'],
});
const mockQuests: QuestMeta[] = [quest('brest', 'brest', 52.1, 23.7), quest('minsk', 'minsk', 53.9, 27.56)];
const mockNoQuests: QuestMeta[] = [];
const IN_MINSK = { coords: { lat: 53.91, lng: 27.57, accuracyMeters: 5 } };
const IN_GOMEL = { coords: { lat: 52.43, lng: 31.0, accuracyMeters: 5 } };

const originalOS = Platform.OS;
const originalPermissions = Object.getOwnPropertyDescriptor(navigator, 'permissions');
const setPermission = (state: string | null) => Object.defineProperty(navigator, 'permissions', {
    configurable: true, value: state === null ? undefined : { query: async () => ({ state }) },
});
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const ids = () => mockContentProps.questsAll.map(({ id }) => id);

beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    setPermission('granted');
    mockRequestLocation.mockReset().mockResolvedValue(IN_MINSK);
    mockSearchParams = {};
    mockFocused = true;
    mockIsMobile = true;
    mockFailed = false;
    mockFrames = [];
    await AsyncStorage.clear();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    (Platform as { OS: string }).OS = originalOS;
    if (originalPermissions) Object.defineProperty(navigator, 'permissions', originalPermissions);
    else Reflect.deleteProperty(navigator, 'permissions');
    jest.restoreAllMocks();
});

it('opens with the quests nearby after a single quiet request and without a swap on screen', async () => {
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.placeId).toBe(NEARBY_ID));
    await settle();

    expect(ids()).toEqual(['minsk']);
    expect(mockContentProps.dataLoaded).toBe(true);
    expect(mockContentProps.geoMessage).toBeNull();
    expect(mockRequestLocation).toHaveBeenCalledTimes(1);
    expect(mockRequestLocation.mock.calls[0][1]).toBe('auto');
    // До «Рядом» человек видел скелет, а не весь каталог.
    expect(mockFrames.filter((frame) => frame.dataLoaded && frame.placeId === ALL_QUESTS_ID)).toHaveLength(0);
    // «Рядом» между сессиями не сохраняется.
    expect(await AsyncStorage.getItem(STORAGE_SELECTED_CITY)).toBe(ALL_QUESTS_ID);
});

it('shows every quest from the nearest one with an explanation when nothing is nearby', async () => {
    mockRequestLocation.mockResolvedValue(IN_GOMEL);
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.geoMessage).toBe(
        'В радиусе 50 км от вас квестов пока нет. Показываем все, начиная с ближайших.',
    ));

    expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
    expect(mockContentProps.geoFailed).toBe(false);
    expect(mockContentProps.dataLoaded).toBe(true);
    await waitFor(() => expect(ids()).toEqual(['minsk', 'brest']));
    // Пустая выдача «Рядом» на экран не попала ни на кадр.
    expect(mockFrames.filter((frame) => frame.dataLoaded && frame.placeId === NEARBY_ID)).toHaveLength(0);
    expect(mockRequestLocation).toHaveBeenCalledTimes(1);
});

it('explains an empty radius after a manual «nearby» too and keeps the chosen slice', async () => {
    mockIsMobile = false;
    mockRequestLocation.mockResolvedValue(IN_GOMEL);
    await render(<QuestsScreen />);
    await act(async () => { mockContentProps.onShowKids?.(); });
    await act(async () => { mockContentProps.onShowNearby(); });
    await waitFor(() => expect(mockContentProps.geoMessage).toContain('В радиусе 50 км от вас квестов пока нет'));
    expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
    expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID);
});

it('stays silent and shows the whole catalog when the position is unavailable', async () => {
    mockRequestLocation.mockResolvedValue(null);
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
    expect(mockContentProps.geoMessage).toBeNull();
    expect(mockContentProps.geoFailed).toBe(false);
});

it.each(['prompt', 'denied', null])('never asks on the site while the permission is %s', async (state) => {
    setPermission(state);
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(mockRequestLocation).not.toHaveBeenCalled();
    expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
});

it('drops a late position on the site instead of replacing a catalog already on screen', async () => {
    let resolvePosition: (value: unknown) => void = () => {};
    mockRequestLocation.mockReturnValue(new Promise((resolve) => { resolvePosition = resolve; }));
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true), { timeout: 3000 });
    await act(async () => { resolvePosition(IN_MINSK); });
    await settle();
    expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
    expect(mockContentProps.userLoc).toBeNull();
});

describe('leaves the person\'s own choice alone', () => {
    it.each([
        ['desktop', () => { mockIsMobile = false; }],
        ['a slice in the address', () => { mockSearchParams = { slice: 'kids' }; }],
        ['a search in the address', () => { mockSearchParams = { q: 'minsk' }; }],
        ['an unfocused tab', () => { mockFocused = false; }],
    ])('%s', async (_name, arrange) => {
        arrange();
        await render(<QuestsScreen />);
        await settle();
        expect(mockRequestLocation).not.toHaveBeenCalled();
        expect(mockContentProps.placeId).not.toBe(NEARBY_ID);
    });

    it('a saved city', async () => {
        await AsyncStorage.setItem(STORAGE_SELECTED_CITY, 'brest');
        await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.placeId).toBe('brest'));
        await settle();
        expect(mockRequestLocation).not.toHaveBeenCalled();
        // Явное «Все квесты» после города — тоже выбор, а не повод открыть «Рядом».
        await act(async () => { mockContentProps.onResetFilters(); });
        await settle();
        expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
        expect(mockRequestLocation).not.toHaveBeenCalled();
    });

    it('a city page', async () => {
        const route = { selectionId: 'brest', onLeave: () => {}, seo: null } as QuestsCatalogRoute;
        await render(<QuestsScreen route={route} />);
        await settle();
        expect(mockRequestLocation).not.toHaveBeenCalled();
    });

    it('a slice handed over from the profile', async () => {
        await AsyncStorage.setItem(STORAGE_PENDING_CATALOG_SELECTION, KIDS_FILTER_ID);
        await render(<QuestsScreen />);
        await waitFor(() => expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID));
        await settle();
        expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
    });

    it('a choice made while the position was being resolved', async () => {
        let resolvePosition: (value: unknown) => void = () => {};
        mockRequestLocation.mockReturnValue(new Promise((resolve) => { resolvePosition = resolve; }));
        await render(<QuestsScreen />);
        await waitFor(() => expect(mockRequestLocation).toHaveBeenCalledTimes(1));
        await act(async () => { mockContentProps.onShowKids?.(); });
        await act(async () => { resolvePosition(IN_MINSK); });
        await settle();
        expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID);
        expect(mockContentProps.placeId).toBe(ALL_QUESTS_ID);
    });
});

it('tries again in the app when the tab was left before the answer', async () => {
    (Platform as { OS: string }).OS = 'android';
    mockRequestLocation.mockReturnValueOnce(new Promise(() => {}));
    const view = await render(<QuestsScreen />);
    await waitFor(() => expect(mockRequestLocation).toHaveBeenCalledTimes(1));
    mockFocused = false;
    await view.rerender(<QuestsScreen />);
    mockFocused = true;
    await view.rerender(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.placeId).toBe(NEARBY_ID));
    expect(mockRequestLocation).toHaveBeenCalledTimes(2);
});

it('does not hide a failed catalog behind the skeleton while the position is pending', async () => {
    (Platform as { OS: string }).OS = 'android';
    mockFailed = true;
    mockRequestLocation.mockReturnValue(new Promise(() => {}));
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true), { timeout: 3000 });
    expect(mockContentProps.questsAll).toHaveLength(0);
});

it('asks for the position on the map again after a refused «nearby» in the list', async () => {
    mockIsMobile = false;
    mockRequestLocation.mockResolvedValueOnce({ failure: 'refused' });
    await render(<QuestsScreen />);
    await act(async () => { mockContentProps.onShowNearby(); });
    await waitFor(() => expect(mockContentProps.geoFailed).toBe(true));
    await act(async () => { mockContentProps.onToggleViewMode(); });
    await waitFor(() => expect(mockContentProps.userLoc).toEqual(IN_MINSK.coords));
    expect(mockRequestLocation).toHaveBeenCalledTimes(2);
    expect(mockContentProps.geoRequesting).toBe(false);
});

it('drops «nearest first» once a search replaces that order', async () => {
    mockRequestLocation.mockResolvedValue(IN_GOMEL);
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.geoMessage).toContain('начиная с ближайших'));
    await act(async () => { mockContentProps.onSearchChange('minsk'); });
    await waitFor(() => expect(mockContentProps.appliedSearchTerm).toBe('minsk'));
    expect(mockContentProps.geoMessage).toBeNull();
});

it('keeps the empty-radius explanation after the map is opened and closed', async () => {
    mockRequestLocation.mockResolvedValue(IN_GOMEL);
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.geoMessage).toContain('начиная с ближайших'));
    await act(async () => { mockContentProps.onToggleViewMode(); });
    await waitFor(() => expect(mockRequestLocation).toHaveBeenCalledTimes(2));
    await settle();
    expect(mockContentProps.geoMessage).toContain('начиная с ближайших');
    await act(async () => { mockContentProps.onToggleViewMode(); });
    expect(mockContentProps.geoMessage).toContain('начиная с ближайших');
});
