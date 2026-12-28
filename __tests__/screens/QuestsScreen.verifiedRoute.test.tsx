import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { ComponentProps, ReactElement } from 'react';
import { onlineManager } from '@tanstack/react-query';
import type QuestsContentPanel from '@/screens/tabs/QuestsContentPanel';
import QuestsScreen from '@/screens/tabs/QuestsScreen';
import { ALL_QUESTS_ID } from '@/screens/tabs/QuestsScreen.helpers';
import { fetchVerifiedQuestRoutes } from '@/api/verifiedQuestRoutes';
import type { QuestMeta } from '@/utils/questAdapters';
import type { RouteProofMap, VerifiedQuestRoute } from '@/utils/verifiedQuestRoute';

type ContentProps = ComponentProps<typeof QuestsContentPanel>;
let mockContentProps: ContentProps;
let mockMobile = false;
let mockCatalogFailed = false;
const mockRefetch = jest.fn();
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}), useIsFocused: () => true }));
jest.mock('@expo/vector-icons/Feather', () => 'Feather');
jest.mock('@/components/MapPage/Map.web', () => () => null);
jest.mock('@/screens/tabs/questCatalogLocation', () => ({ requestQuestCatalogLocation: async () => null }));
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
jest.mock('@/hooks/useQuestReviewPrompt', () => ({ useQuestReviewPrompt: () => ({ prompt: null, dismiss: () => {} }) }));
jest.mock('@/hooks/useQuestsApi', () => ({ useQuestsList: () => ({ quests: mockQuests, loading: false, failed: mockCatalogFailed, refetch: mockRefetch }) }));
jest.mock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ isMobile: mockMobile }), useBreakpoints: () => ({ isMobile: mockMobile, width: mockMobile ? 390 : 1280 }),
}));
jest.mock('@/screens/tabs/QuestsContentPanel', () => (props: ContentProps) => {
    mockContentProps = props;
    return props.facetsSlot ?? null;
});
jest.mock('@/api/verifiedQuestRoutes', () => ({ fetchVerifiedQuestRoutes: jest.fn() }));
const fetchProofs = jest.mocked(fetchVerifiedQuestRoutes);
const quest = (id: string, numericId: number, tags: string[] = []): QuestMeta => ({
    id, numericId, title: id, cityId: '4', cityName: 'Минск', countryCode: 'BY', lat: 53.9, lng: 27.5,
    points: 3, durationMin: 60, difficulty: 'easy', ratingAvg: null, ratingCount: 0,
    completionsCount: 0, viewsCount: 0, isCompletedByMe: false, firstCompleter: null,
    tags, contentLocale: 'ru', availableLocales: ['ru'],
});
const mockQuests = [quest('walk', 1), quest('bike', 2, ['bike']), quest('unknown', 3)];
const walk: VerifiedQuestRoute = {
    distance_m: 1400, mode: 'walk', source_kind: 'survey', checked_on: '2026-12-01',
    scope: 'full_numbered_route', route_revision: '2', stairs: true, steep_slope: null, step_free: null,
};
const proofs: RouteProofMap = new Map([
    [1, { slug: 'walk', cityId: '4', proof: walk }],
    [2, { slug: 'bike', cityId: '4', proof: { ...walk, mode: 'bike', distance_m: 39000, stairs: false } }],
    [3, { slug: 'unknown', cityId: '4', proof: null }],
]);
const ids = () => mockContentProps.questsAll.map(q => q.id).sort();
const all = ['bike', 'unknown', 'walk'];
const deferred = () => {
    let resolve!: (value: RouteProofMap) => void;
    const promise = new Promise<RouteProofMap>(finish => { resolve = finish; });
    return { resolve, promise };
};
beforeEach(async () => {
    (Platform as { OS: string }).OS = 'web';
    mockMobile = false;
    mockCatalogFailed = false;
    mockRefetch.mockReset();
    await AsyncStorage.clear();
    onlineManager.setOnline(true);
    fetchProofs.mockReset();
});
afterEach(() => onlineManager.setOnline(true));

type Screen = Awaited<ReturnType<typeof render>>;
/** The choices are collapsed until asked for; each test then queues its own strict answers. */
const openChoices = async (screen: Screen) => {
    fetchProofs.mockResolvedValueOnce(proofs);
    await fireEvent.press(screen.getByTestId('quest-route-show-facts'));
    await waitFor(() => expect(mockContentProps.questsAll.find(q => q.id === 'walk')?.verifiedRoute).toEqual(walk));
    fetchProofs.mockReset();
};

it('opts in explicitly, joins true route facts, filters map and list identically, and clears without a stale result', async () => {
    const first = deferred();
    const strict = deferred();
    fetchProofs.mockReturnValueOnce(first.promise).mockReturnValueOnce(strict.promise);
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(ids()).toEqual(all);
    expect(fetchProofs).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('quest-route-show-facts'));
    await waitFor(() => expect(fetchProofs).toHaveBeenCalledTimes(1));
    expect(ids()).toEqual(all);
    await act(async () => first.resolve(proofs));
    await waitFor(() => expect(mockContentProps.questsAll.find(q => q.id === 'walk')?.verifiedRoute).toEqual(walk));
    expect(mockContentProps.questsAll.find(q => q.id === 'unknown')?.verifiedRoute).toBeNull();
    await fireEvent.press(screen.getByTestId('quest-route-length-2000'));
    await waitFor(() => expect(fetchProofs).toHaveBeenCalledTimes(2));
    expect(mockContentProps.dataLoaded).toBe(false);
    expect(ids()).toEqual([]);
    expect(screen.getByTestId('quests-country-toggle-BY').props.accessibilityLabel).toContain('Число подходящих квестов недоступно');
    expect(screen.getByTestId('quests-sidebar-bike-button').props.accessibilityLabel).not.toMatch(/\d/);
    await act(async () => strict.resolve(proofs));
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(ids()).toEqual(['walk']);
    expect(screen.getByTestId('quests-country-toggle-BY').props.accessibilityLabel).toContain('1 квест');
    await act(async () => mockContentProps.onToggleViewMode());
    await waitFor(() => expect(mockContentProps.viewMode).toBe('map'));
    expect((mockContentProps.mapSlot as ReactElement<{ quests: QuestMeta[] }>).props.quests.map(q => q.id)).toEqual(['walk']);
    await act(async () => mockContentProps.onResetFilters());
    await waitFor(() => expect(mockContentProps.selectedCityId).toBe(ALL_QUESTS_ID));
    await waitFor(() => expect(ids()).toEqual(all));
    expect(mockContentProps.questsAll.every(q => q.verifiedRoute === undefined)).toBe(true);
    expect(fetchProofs).toHaveBeenCalledTimes(2);
});
it('strict unavailable is not an authoritative empty catalog and reset restores legacy results', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    await openChoices(screen);
    fetchProofs.mockRejectedValueOnce(new Error('unavailable'));
    await fireEvent.press(screen.getByTestId('quest-route-noStairs'));
    await waitFor(() => expect(mockContentProps.routeProofUnavailable).toBe('failed'));
    expect(mockContentProps.dataLoaded).toBe(false);
    expect(mockContentProps.catalogTotal).toBeUndefined();
    expect(ids()).toEqual([]);
    await act(async () => mockContentProps.onResetFilters());
    await waitFor(() => expect(ids()).toEqual(all));
    expect(mockContentProps.routeProofUnavailable).toBeUndefined();
});


it.each(['missing', 'slug', 'city'] as const)('strict row %s join drift is unavailable, explicit null is not drift', async mismatch => {
    const wrong = new Map(proofs);
    if (mismatch === 'missing') wrong.delete(1);
    else wrong.set(1, { ...wrong.get(1)!, [mismatch === 'slug' ? 'slug' : 'cityId']: 'different' });
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    await openChoices(screen);
    fetchProofs.mockResolvedValueOnce(wrong).mockResolvedValueOnce(proofs);
    await fireEvent.press(screen.getByTestId('quest-route-length-2000'));
    await waitFor(() => expect(mockContentProps.routeProofUnavailable).toBe('failed'));
    expect(mockContentProps.dataLoaded).toBe(false);
    expect(mockContentProps.catalogTotal).toBeUndefined();
    expect(ids()).toEqual([]);
    expect(screen.getByTestId('quests-country-toggle-BY').props.accessibilityLabel).not.toMatch(/\d/);
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(async () => mockContentProps.retryRouteProof?.());
    // Either snapshot may be the stale one, so the retry renews the catalogue as well.
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(ids()).toEqual(['walk']);
});

it('a failed first answer offers a retry without choices, and the retry brings them', async () => {
    fetchProofs.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(proofs);
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    await fireEvent.press(screen.getByTestId('quest-route-show-facts'));
    const retry = await screen.findByTestId('quest-route-retry');
    expect(screen.queryByTestId('quest-route-length-2000')).toBeNull();
    await fireEvent.press(retry);
    expect(await screen.findByTestId('quest-route-length-2000')).toBeTruthy();
    expect(screen.queryByTestId('quest-route-retry')).toBeNull();
    expect(mockRefetch).not.toHaveBeenCalled();
});

it('mobile drawer hides strict pending/offline counts without losing city navigation or selection', async () => {
    mockMobile = true;
    const pending = deferred();
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    await act(async () => mockContentProps.onOpenFilterDrawer());
    await waitFor(() => expect(screen.getByTestId('quests-country-toggle-BY')).toBeTruthy());
    await openChoices(screen);
    fetchProofs.mockReturnValueOnce(pending.promise);
    await fireEvent.press(screen.getByTestId('quest-route-length-2000'));
    await waitFor(() => expect(fetchProofs).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('quests-country-toggle-BY').props.accessibilityLabel).toContain('Число подходящих квестов недоступно');
    await fireEvent.press(screen.getByTestId('quests-country-toggle-BY'));
    expect(screen.getByLabelText('Минск, Число подходящих квестов недоступно')).toBeTruthy();
    expect(screen.queryByText('3')).toBeNull();
    await act(async () => { onlineManager.setOnline(false); });
    await waitFor(() => expect(mockContentProps.routeProofUnavailable).toBe('offline'));
    expect(screen.getByLabelText('Минск, Число подходящих квестов недоступно')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Минск, Число подходящих квестов недоступно'));
    await waitFor(() => expect(mockContentProps.placeId).toBe('4'));
    expect(mockContentProps.dataLoaded).toBe(false);
    await act(async () => pending.resolve(proofs));
    expect(mockContentProps.routeProofUnavailable).toBe('offline');
});


it('an ordinary catalog failure cannot publish strict proof results or counts from stale rows', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    await openChoices(screen);
    fetchProofs.mockResolvedValue(proofs);
    await fireEvent.press(screen.getByTestId('quest-route-length-2000'));
    await waitFor(() => expect(ids()).toEqual(['walk']));
    mockCatalogFailed = true;
    await screen.rerender(<QuestsScreen />);
    expect(mockContentProps.routeProofUnavailable).toBe('failed');
    expect(mockContentProps.dataLoaded).toBe(false);
    expect(ids()).toEqual([]);
    expect(screen.getByTestId('quests-country-toggle-BY').props.accessibilityLabel).not.toMatch(/\d/);
    await act(async () => mockContentProps.retryRouteProof?.());
    expect(mockRefetch).toHaveBeenCalledTimes(1);
});

it('preserves long-route, mode and explicit yes/no choices within the current strict intersection', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(fetchProofs).not.toHaveBeenCalled();
    await openChoices(screen);
    fetchProofs.mockResolvedValue(proofs);
    await fireEvent.press(screen.getByTestId('quests-route-length-from20km'));
    await waitFor(() => expect(ids()).toEqual(['bike']));
    await fireEvent.press(screen.getByTestId('quests-route-mode-bike'));
    await waitFor(() => expect(ids()).toEqual(['bike']));
    await fireEvent.press(screen.getByTestId('quests-route-stairs-yes'));
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(ids()).toEqual([]);
    await fireEvent.press(screen.getByTestId('quest-route-noStairs'));
    await waitFor(() => expect(ids()).toEqual(['bike']));
});

it('keeps the choices collapsed, and a complete answer without confirmed routes offers no empty choices', async () => {
    const answer = deferred();
    fetchProofs.mockReturnValueOnce(answer.promise);
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    expect(screen.queryByTestId('quest-route-length-2000')).toBeNull();
    expect(screen.getByTestId('quest-route-show-facts').props.accessibilityState.expanded).toBe(false);
    await fireEvent.press(screen.getByTestId('quest-route-show-facts'));
    await waitFor(() => expect(screen.getByTestId('quest-route-proof-state')).toBeTruthy());
    expect(screen.getByTestId('quest-route-show-facts').props.accessibilityState.expanded).toBe(true);
    expect(screen.queryByTestId('quest-route-length-2000')).toBeNull();
    await act(async () => answer.resolve(new Map([...proofs].map(([id, row]) => [id, { ...row, proof: null }]))));
    await waitFor(() => expect(screen.getByTestId('quest-route-none-verified')).toBeTruthy());
    expect(screen.queryByTestId('quest-route-length-2000')).toBeNull();
    expect(ids()).toEqual(all);
    expect(mockContentProps.questsAll.map(q => q.verifiedRoute)).toEqual(all.map(() => undefined));
    await fireEvent.press(screen.getByTestId('quest-route-show-facts'));
    expect(screen.queryByTestId('quest-route-none-verified')).toBeNull();
});

it('an active choice stays visible and clearable even when the next answer has no confirmed routes', async () => {
    const screen = await render(<QuestsScreen />);
    await waitFor(() => expect(mockContentProps.dataLoaded).toBe(true));
    await openChoices(screen);
    fetchProofs.mockResolvedValue(new Map([...proofs].map(([id, row]) => [id, { ...row, proof: null }])));
    await fireEvent.press(screen.getByTestId('quest-route-length-2000'));
    await waitFor(() => expect(screen.getByTestId('quest-route-none-verified')).toBeTruthy());
    expect(screen.getByTestId('quest-route-show-facts').props.accessibilityState).toEqual({ expanded: true, disabled: true });
    await fireEvent.press(screen.getByTestId('quest-route-length-2000'));
    await waitFor(() => expect(ids()).toEqual(all));
});
