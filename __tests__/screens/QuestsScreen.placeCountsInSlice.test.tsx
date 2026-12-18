/**
 * #4000: при активной подборке счётчики городов и стран считают её квесты тем же
 * пересечением, что и выдача: число у города равно числу карточек после его выбора,
 * а город без квестов подборки не обещается (кроме выбранного).
 */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps } from 'react';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import type { QuestMeta } from '@/utils/questAdapters';
import { ALL_QUESTS_ID, KIDS_FILTER_ID, REVIEWED_FILTER_ID } from '@/screens/tabs/QuestsScreen.helpers';
import QuestsScreen from '@/screens/tabs/QuestsScreen';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}), useIsFocused: () => true }));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/components/MapPage/Map.web', () => () => null);
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
jest.mock('@/hooks/useQuestReviewPrompt', () => ({ useQuestReviewPrompt: () => ({ prompt: null, dismiss: () => {} }) }));
jest.mock('@/hooks/useQuestsApi', () => ({ useQuestsList: () => ({ quests: mockQuests, loading: false, failed: false }) }));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ isMobile: false }),
    useBreakpoints: () => ({ isMobile: false, width: 1280 }),
}));
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    mockContentProps = props;
    return null;
});

const quest = (id: string, cityId: string, cityName: string, countryCode: string, ratingCount: number, tags: string[] = []): QuestMeta => ({
    id, numericId: id.length, title: id, cityId, cityName, countryCode, lat: 48, lng: 14, points: 3, durationMin: 60,
    difficulty: 'easy', ratingAvg: ratingCount ? 4 : null, ratingCount, completionsCount: 0, viewsCount: 0,
    isCompletedByMe: false, firstCompleter: null, tags,
});

const mockQuests: QuestMeta[] = [
    quest('vienna-reviewed', '240', 'Вена', 'AT', 2),
    quest('vienna-kids', '240', 'Вена', 'AT', 0, ['kids']),
    quest('salzburg-quiet', '243', 'Зальцбург', 'AT', 0),
    quest('minsk-kids-reviewed', '4', 'Минск', 'BY', 1, ['kids']),
    quest('krakow-quiet', '7', 'Краков', 'PL', 0),
];
const CITIES = [['240', 'Вена'], ['243', 'Зальцбург'], ['4', 'Минск']] as const;

beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    await AsyncStorage.clear();
});

it('«С отзывами»: Австрия и Вена считают отзывные квесты, Зальцбург без отзывов не обещан', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    expect(screen.getByTestId('quests-country-toggle-AT').props.accessibilityLabel).toBe('Показать квесты: Австрия, 3 квеста');

    await fireEvent.press(screen.getByTestId('quests-sidebar-reviewed-button'));
    await waitFor(() => expect(mockContentProps.sliceId).toBe(REVIEWED_FILTER_ID));
    expect(screen.getByTestId('quests-country-toggle-AT').props.accessibilityLabel).toBe('Показать квесты: Австрия, 1 квест');

    await fireEvent.press(screen.getByTestId('quests-country-toggle-AT'));
    expect(screen.queryByLabelText(/^Зальцбург, /)).toBeNull();
    await fireEvent.press(screen.getByLabelText('Вена, 1 квест'));
    await waitFor(() => expect(mockContentProps.placeId).toBe('240'));
    expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['vienna-reviewed']);
});

it.each([REVIEWED_FILTER_ID, KIDS_FILTER_ID])('счётчик каждого города в срезе %s равен выдаче после его выбора', async (slice) => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await fireEvent.press(screen.getByTestId(slice === KIDS_FILTER_ID ? 'quests-sidebar-kids-button' : 'quests-sidebar-reviewed-button'));
    await waitFor(() => expect(mockContentProps.sliceId).toBe(slice));
    await fireEvent.press(screen.getByTestId('quests-sidebar-toggle-all-countries'));

    const sliceIds = new Set(mockContentProps.questsAll.map((q) => q.id));
    for (const [cityId, name] of CITIES) {
        const inSlice = mockQuests.filter((q) => q.cityId === cityId && sliceIds.has(q.id)).length;
        const row = screen.queryByLabelText(new RegExp(`^${name}, \\d+`));
        if (!row) {
            expect(inSlice).toBe(0);
            continue;
        }
        const promised = Number(/, (\d+)/.exec(row.props.accessibilityLabel)?.[1]);
        await fireEvent.press(row);
        await waitFor(() => expect(mockContentProps.placeId).toBe(cityId));
        expect(mockContentProps.sliceId).toBe(slice);
        expect(mockContentProps.questsAll).toHaveLength(promised);
        expect(promised).toBe(inSlice);
    }
});

it('«Развернуть все» решает по видимым странам: раскрытая страна, скрытая подборкой, не мешает', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await fireEvent.press(screen.getByTestId('quests-country-toggle-PL'));
    expect(screen.getByLabelText('Краков, 1 квест')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('quests-sidebar-reviewed-button'));
    await waitFor(() => expect(mockContentProps.sliceId).toBe(REVIEWED_FILTER_ID));
    expect(screen.queryByTestId('quests-country-toggle-PL')).toBeNull();
    expect(screen.queryByLabelText('Вена, 1 квест')).toBeNull();

    // Все видимые страны свёрнуты — одно нажатие их раскрывает.
    await fireEvent.press(screen.getByTestId('quests-sidebar-toggle-all-countries'));
    expect(screen.getByLabelText('Вена, 1 квест')).toBeTruthy();
    expect(screen.getByLabelText('Минск, 1 квест')).toBeTruthy();
});

it('счётчики подборок выбирают только квесты активного города', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    const reviewed = 'quests-sidebar-reviewed-button';
    const kids = 'quests-sidebar-kids-button';
    expect(screen.getByTestId(reviewed).props.accessibilityLabel).toMatch(/2 квеста/);
    await fireEvent.press(screen.getByTestId('quests-country-toggle-AT'));
    await fireEvent.press(screen.getByLabelText('Зальцбург, 1 квест'));
    await waitFor(() => expect(mockContentProps.placeId).toBe('243'));
    expect(screen.queryByTestId(reviewed)).toBeNull();
    expect(screen.getByTestId(kids).props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId(kids).props.accessibilityLabel).toMatch(/0 квестов/);

    await fireEvent.press(screen.getByLabelText('Вена, 2 квеста'));
    await waitFor(() => expect(mockContentProps.placeId).toBe('240'));
    expect(screen.getByTestId(reviewed).props.accessibilityLabel).toMatch(/1 квест/);
    expect(screen.getByTestId(kids).props.accessibilityLabel).toMatch(/1 квест/);
    await fireEvent.press(screen.getByTestId(kids));
    await waitFor(() => expect(mockContentProps.sliceId).toBe(KIDS_FILTER_ID));
    expect(mockContentProps.questsAll.map((q) => q.id)).toEqual(['vienna-kids']);
});
