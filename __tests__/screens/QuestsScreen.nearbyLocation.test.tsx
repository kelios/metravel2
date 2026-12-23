/**
 * «Рядом» в каталоге квестов (#2389): запрос позиции живёт отдельным чанком
 * `questCatalogLocation`. Экран обязан одинаково объяснить игроку и отказ в
 * доступе, и сбой самой загрузки чанка, а не молча сбросить выбор.
 */
import { act, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps } from 'react';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import QuestsScreen from '@/screens/tabs/QuestsScreen';
import { ALL_QUESTS_ID, KIDS_FILTER_ID, NEARBY_ID } from '@/screens/tabs/QuestsScreen.helpers';
import { STORAGE_SELECTED_CITY } from '@/utils/questCatalogSelection';
import type { QuestMeta } from '@/utils/questAdapters';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;
const mockRequestLocation = jest.fn();
const mockNearbyCalls = jest.fn();
jest.mock('@/screens/tabs/QuestsScreen.helpers', () => {
    const actual = jest.requireActual('@/screens/tabs/QuestsScreen.helpers');
    return { ...actual, filterNearbyQuests: (...args: unknown[]) => {
        mockNearbyCalls(...args); return actual.filterNearbyQuests(...args);
    } };
});

let mockSearchParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockSearchParams, useIsFocused: () => true }));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/screens/tabs/questCatalogLocation', () => ({
    ...jest.requireActual('@/screens/tabs/questCatalogLocation'),
    requestQuestCatalogLocation: (...args: unknown[]) => mockRequestLocation(...args),
}));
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
    return null;
});

const mockQuests: QuestMeta[] = [{
    id: 'minsk-center',
    numericId: 1,
    title: 'minsk-center',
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
    contentLocale: 'ru',
    availableLocales: ['ru'],
}];

const DENIED = 'Геолокация запрещена. Показываем весь каталог, пока доступ не разрешён.';

const askNearby = async () => {
    const view = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await act(async () => { mockContentProps.onShowNearby(); });
    return view;
};

beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    mockRequestLocation.mockReset();
    mockNearbyCalls.mockClear();
    mockSearchParams = {};
    await AsyncStorage.clear();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    jest.restoreAllMocks();
});

it('keeps «nearby» with the player position once it is granted', async () => {
    mockRequestLocation.mockResolvedValue({ coords: { lat: 53.91, lng: 27.57, accuracyMeters: 5 } });

    await askNearby();

    await waitFor(() => expect(mockContentProps.userLoc).toEqual({ lat: 53.91, lng: 27.57, accuracyMeters: 5 }));
    expect(mockContentProps.selectedCityId).toBe(NEARBY_ID);
    expect(mockContentProps.geoMessage).toBe('Высокая точность местоположения.');
    expect(mockContentProps.geoFailed).toBe(false);
    expect(mockContentProps.geoRequesting).toBe(false);
});

it('reuses one actual nearby pass for the displayed result and sidebar count (#5354)', async () => {
    const location = { lat: 53.91, lng: 27.57, accuracyMeters: 5 };
    mockRequestLocation.mockResolvedValue({ coords: location });
    const view = await askNearby();
    await waitFor(() => expect(mockContentProps.userLoc).toEqual(location));
    expect(mockContentProps.placeId).toBe(NEARBY_ID);
    expect(mockContentProps.questsAll.map(q => q.id)).toEqual(['minsk-center']);
    await waitFor(() => expect(view.getByTestId('quests-sidebar-nearby-button').props.accessibilityLabel).toContain('1 квест'));
    expect(mockNearbyCalls.mock.calls.filter(([, loc]) => loc != null)).toHaveLength(1);
    // A slice selection changes the intersection, not the geospatial pass.
    await act(async () => { mockContentProps.onShowKids?.(); });
    await waitFor(() => expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID));
    expect(mockContentProps.questsAll).toHaveLength(0);
    expect(mockNearbyCalls.mock.calls.filter(([, loc]) => loc != null)).toHaveLength(1);
});

it('keeps the accuracy hint for «nearby» combined with a slice (#3605)', async () => {
    mockRequestLocation.mockResolvedValue({ coords: { lat: 53.91, lng: 27.57, accuracyMeters: 5 } });
    await askNearby();
    await waitFor(() => expect(mockContentProps.geoMessage).toBe('Высокая точность местоположения.'));
    await act(async () => { mockContentProps.onShowKids?.(); });
    await waitFor(() => expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID));
    expect(mockContentProps.placeId).toBe(NEARBY_ID);
    expect(mockContentProps.geoMessage).toBe('Высокая точность местоположения.');
});

it.each([[1500, 'Местоположение неточное'], [null, 'Точность местоположения неизвестна']] as const)(
    'explains approximate results for accuracy %s and allows retry', async (accuracyMeters, message) => {
        mockRequestLocation.mockResolvedValueOnce({ coords: { lat: 53.91, lng: 27.57, accuracyMeters } })
            .mockResolvedValueOnce({ coords: { lat: 53.91, lng: 27.57, accuracyMeters: 5 } });
        await askNearby();
        await waitFor(() => expect(mockContentProps.geoMessage).toContain(message));
        expect(mockContentProps.questsAll).toHaveLength(1);
        await act(async () => { mockContentProps.onShowNearby(); });
        await waitFor(() => expect(mockContentProps.geoMessage).toBe('Высокая точность местоположения.'));
        expect(mockRequestLocation).toHaveBeenCalledTimes(2);
    },
);

it('falls back to the whole catalog with the refusal reason', async () => {
    mockRequestLocation.mockResolvedValue({ failure: DENIED });

    await askNearby();

    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    expect(mockContentProps.geoMessage).toBe(DENIED);
    expect(mockContentProps.geoFailed).toBe(true);
    expect(mockContentProps.geoRequesting).toBe(false);
    expect(await AsyncStorage.getItem(STORAGE_SELECTED_CITY)).toBe(ALL_QUESTS_ID);
});

it('#3653: a refusal on the quest map keeps the map and offers a way out', async () => {
    mockSearchParams = { view: 'map' };
    mockRequestLocation.mockResolvedValue({ failure: DENIED });

    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.viewMode).toBe('map'));
    await act(async () => { mockContentProps.onShowNearby(); });

    await waitFor(() => expect(mockContentProps.geoMessage).toBe(DENIED));
    expect(mockContentProps.viewMode).toBe('map');
    expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID);
    expect(mockContentProps.geoFailed).toBe(true);
});

it('#3653: without `view` in the address the catalog opens as a list', async () => {
    mockSearchParams = { view: 'grid' };
    await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    expect(mockContentProps.viewMode).toBe('list');
});

it('explains a failed location chunk instead of silently resetting «nearby»', async () => {
    mockRequestLocation.mockRejectedValue(new Error('Loading chunk questCatalogLocation failed'));

    await askNearby();

    // Отказ без причины: экран отдаёт пустое сообщение с признаком сбоя, а общий
    // текст даёт `QuestsGeoMessage` (см. QuestsContentPanel.geoFallback.test.tsx).
    await waitFor(() => expect(mockContentProps.geoFailed).toBe(true));
    expect(mockContentProps.geoMessage).toBe('');
    expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID);
    expect(mockContentProps.geoRequesting).toBe(false);
});
