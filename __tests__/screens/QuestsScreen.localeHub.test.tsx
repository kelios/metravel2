/**
 * #3217 / #3349: the hub `/{locale}/quests` lists only quests whose page in
 * that locale the server serves (`servedLocales`). A published translation
 * (`availableLocales`) is not enough, and every slice of the hub — the list,
 * its total and the search inside it — reads that one membership. The Russian
 * `/quests` stays unfiltered.
 */
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps } from 'react';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import type { ApiQuestMeta } from '@/api/quests';
import { ALL_QUESTS_ID } from '@/screens/tabs/QuestsScreen.helpers';
import QuestsScreen from '@/screens/tabs/QuestsScreen';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;
const mockFetchQuestsList = jest.fn();

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}), useIsFocused: () => true }));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/components/MapPage/Map.web', () => () => null);
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/components/seo/jsonLdScript', () => ({ jsonLdScript: () => null }));
jest.mock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
jest.mock('@/hooks/useQuestReviewPrompt', () => ({
    useQuestReviewPrompt: () => ({ prompt: null, dismiss: () => {} }),
}));
jest.mock('@/api/quests', () => ({
    fetchQuestsList: (...args: unknown[]) => mockFetchQuestsList(...args),
}));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ isMobile: false }),
    useBreakpoints: () => ({ isMobile: false, width: 1280 }),
}));
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    mockContentProps = props;
    return null;
});

const ALL_LOCALES = ['ru', 'be', 'uk', 'pl', 'en'];
const quest = (id: number, slug: string, extra: Partial<ApiQuestMeta> = {}): ApiQuestMeta => ({
    id,
    quest_id: slug,
    title: `Брест ${slug}`,
    city_id: 'brest',
    city_name: 'Брест',
    country_code: 'BY',
    lat: 52.1,
    lng: 23.7,
    points: 3,
    duration_min: 60,
    difficulty: 'easy',
    tags: null,
    pet_friendly: false,
    cover_url: null,
    rating_avg: null,
    rating_count: 0,
    user_rating: null,
    completions_count: 0,
    views_count: 0,
    is_completed_by_me: false,
    first_completer: null,
    content_locale: 'ru',
    available_locales: ALL_LOCALES,
    ...extra,
});
const listed = () => mockContentProps.questsAll.map((item) => item.id);
const originalPlatform = Platform.OS;
let client: QueryClient;

const renderCatalog = (localeHub?: 'pl') => render(
    <QueryClientProvider client={client}>
        <QuestsScreen localeHub={localeHub} />
    </QueryClientProvider>,
);

beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    await AsyncStorage.clear();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mockFetchQuestsList.mockReset().mockResolvedValue([
        quest(1, 'served', { served_locales: ALL_LOCALES }),
        // Translated, but the server withholds the noindex page.
        quest(2, 'noindex', { served_locales: ['ru'] }),
        // An older compact response may have no field.
        quest(3, 'nofield'),
    ]);
});

afterEach(() => {
    client.clear();
    (Platform as { OS: string }).OS = originalPlatform;
});

it('lists, counts and searches only the quests the server serves in the hub locale', async () => {
    await renderCatalog('pl');
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await waitFor(() => expect(listed()).toEqual(['served']));
    expect(mockContentProps.catalogTotal).toBe(1);
    expect(mockFetchQuestsList).toHaveBeenCalledWith(expect.objectContaining({ locale: 'pl' }));

    await act(() => mockContentProps.onSearchChange('Брест'));
    await waitFor(() => {
        expect(mockContentProps.appliedSearchTerm).toBe('брест');
        expect(listed()).toEqual(['served']);
    });
});

it('keeps the Russian catalogue unfiltered', async () => {
    await renderCatalog();
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await waitFor(() => expect(listed()).toEqual(['served', 'noindex', 'nofield']));
    expect(mockContentProps.catalogTotal).toBe(3);
});
