import { render, fireEvent } from '@testing-library/react-native';
import { mockPush, mockUseRouter, mockUsePathname, resetExpoRouterMocks } from '../helpers/expoRouterMock';
import { createQueryWrapper } from '../helpers/testQueryClient';
import { createAuthValue } from '../helpers/mockContextValues';
import {
    mockFetchMyTravels,
    mockUnwrapMyTravelsPayload,
    resetTravelsApiMocks,
} from '../helpers/mockTravelsApi';
import {
    SUBSCRIPTION_AUTHOR_FIXTURE,
    SUBSCRIBER_FIXTURE,
} from '../fixtures/travelFixtures';

jest.mock('@/api/user', () => ({
    fetchCompactSocialPage: jest.fn(),
    unsubscribeFromUser: jest.fn(),
    resolveProfileFullName: (profile: { first_name?: string | null; last_name?: string | null }) =>
        [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim(),
}));

jest.mock('@/api/travelUserQueries', () => ({
    fetchMyTravels: mockFetchMyTravels,
    unwrapMyTravelsPayload: mockUnwrapMyTravelsPayload,
}));

jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => '1' }));

jest.mock('@/context/AuthContext', () => ({
    useAuth: jest.fn(),
}));

jest.mock('@/utils/authNavigation', () => ({
    buildLoginHref: jest.fn(() => '/login'),
}));

jest.mock('@/utils/confirmAction', () => ({
    confirmAction: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('@/utils/toast', () => ({
    showToast: jest.fn(),
}));

jest.mock('expo-router', () => ({
    useIsFocused: () => true,
    useRouter: mockUseRouter,
    usePathname: mockUsePathname,
    useLocalSearchParams: jest.fn(() => ({})),
    useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(cb, [cb]),
}));

import { Text } from 'react-native';
import { useActiveScreenHeader } from '@/components/layout/ScreenHeaderContext';
import SubscriptionsScreen from '@/app/(tabs)/subscriptions';
import { useAuth } from '@/context/AuthContext';
import { fetchCompactSocialPage } from '@/api/user';

const mockedUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockedFetchCompactSocialPage = jest.mocked(fetchCompactSocialPage);
const compactRow = (fixture: typeof SUBSCRIPTION_AUTHOR_FIXTURE | typeof SUBSCRIBER_FIXTURE) => ({
    profile: { user: fixture.user, display_name: `${fixture.first_name} ${fixture.last_name}`, avatar_url: null },
    travels: [] as import('@/utils/subscriptionsHelpers').TravelPreview[],
    travelsTotal: 0,
});
const setupPages = (subscriptions: ReturnType<typeof compactRow>[] = [], subscribers: ReturnType<typeof compactRow>[] = []) =>
    mockedFetchCompactSocialPage.mockImplementation(async (kind) => {
        const results = kind === 'subscriptions' ? subscriptions : subscribers;
        return { count: results.length, hasNext: false, results };
    });
const mockedFetchMyTravels = mockFetchMyTravels as jest.Mock;

describe('SubscriptionsScreen', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        resetExpoRouterMocks();
        resetTravelsApiMocks();
        mockedUseAuth.mockReturnValue(createAuthValue({
            isAuthenticated: true,
            authReady: true,
            userId: '1',
        }));
        setupPages();
        mockedFetchMyTravels.mockResolvedValue([]);
    });

    it('shows login prompt when not authenticated', async () => {
        mockedUseAuth.mockReturnValue(createAuthValue({
            isAuthenticated: false,
            authReady: true,
            userId: null,
        }));

        const { getByText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        expect(getByText('Войдите в аккаунт')).toBeTruthy();
    });

    it('shows empty state when no subscriptions', async () => {
        setupPages();

        const { findByText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        const emptyText = await findByText('Вы ещё ни на кого не подписаны');
        expect(emptyText).toBeTruthy();
    });

    it('shows subscribed authors with their names', async () => {
        setupPages([compactRow(SUBSCRIPTION_AUTHOR_FIXTURE)]);
        mockedFetchMyTravels.mockResolvedValue([]);

        const { findByText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        const authorName = await findByText('Иван Петров');
        expect(authorName).toBeTruthy();
        expect(mockedFetchCompactSocialPage).toHaveBeenCalledWith('subscriptions', 1, expect.any(AbortSignal));
        expect(mockedFetchMyTravels).not.toHaveBeenCalled();
    });

    it('shows header with author count', async () => {
        setupPages([compactRow(SUBSCRIPTION_AUTHOR_FIXTURE)]);
        mockedFetchMyTravels.mockResolvedValue([]);

        const { findByText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        const subtitle = await findByText('1 автор');
        expect(subtitle).toBeTruthy();
    });

    it('shows loading state when auth is not ready', async () => {
        mockedUseAuth.mockReturnValue(createAuthValue({
            isAuthenticated: true,
            authReady: false,
            userId: '1',
        }));

        const Probe = () => <Text testID="declared-title">{useActiveScreenHeader()?.title}</Text>;
        const { getByTestId } = await render(<><SubscriptionsScreen /><Probe /></>, {
            wrapper: createQueryWrapper().Wrapper,
        });

        expect(getByTestId('declared-title').props.children).toBe('Подписки');
    });

    it('shows tab bar with Подписки and Подписчики tabs', async () => {
        setupPages([compactRow(SUBSCRIPTION_AUTHOR_FIXTURE)]);
        mockedFetchMyTravels.mockResolvedValue([]);

        const { findByText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        const subscriptionsTab = await findByText('Подписки (1)');
        expect(subscriptionsTab).toBeTruthy();

        const subscribersTab = await findByText('Подписчики');
        expect(subscribersTab).toBeTruthy();
    });

    it('shows subscribers list when Подписчики tab is pressed', async () => {
        setupPages([], [compactRow(SUBSCRIBER_FIXTURE)]);
        mockedFetchMyTravels.mockResolvedValue([]);

        const { findByText, findByLabelText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        const subscribersTab = await findByLabelText('Подписчики');
        await fireEvent.press(subscribersTab);

        const subscriberName = await findByText('Мария Сидорова');
        expect(subscriberName).toBeTruthy();
    });

    it('shows empty state for subscribers tab when no subscribers', async () => {
        setupPages();
        mockedFetchMyTravels.mockResolvedValue([]);

        const { findByText, findByLabelText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        const subscribersTab = await findByLabelText('Подписчики');
        await fireEvent.press(subscribersTab);

        const emptyText = await findByText('У вас пока нет подписчиков');
        expect(emptyText).toBeTruthy();
    });

    it('labels incomplete search, retries a failed next page, and finds a third-page match', async () => {
        let fail = true;
        const row = (user: number, name: string) => ({
            ...compactRow(SUBSCRIPTION_AUTHOR_FIXTURE),
            profile: { user, display_name: name, avatar_url: null },
        });
        mockedFetchCompactSocialPage.mockImplementation(async (kind, page) => {
            if (kind !== 'subscriptions') return { count: 0, hasNext: false, results: [] };
            if (page === 2 && fail) { fail = false; throw new Error('synthetic 503'); }
            return { count: 100, hasNext: page < 3, results: [row(page, page === 3 ? 'Needle author' : 'Other author ' + page)] };
        });
        const ui = await render(<SubscriptionsScreen />, { wrapper: createQueryWrapper().Wrapper });
        await ui.findByText('Other author 1');
        await fireEvent.changeText(ui.getByLabelText('Поиск по подпискам'), 'Needle');
        expect(ui.getByText('Поиск выполняется только по загруженным пользователям. Загрузите ещё, чтобы продолжить поиск.')).toBeTruthy();
        expect(ui.queryByText('Ничего не найдено')).toBeNull();
        await fireEvent.press(ui.getByRole('button', { name: 'Показать ещё' }));
        await ui.findByText('Не удалось загрузить следующую часть списка.');
        expect(ui.queryByText('Ничего не найдено')).toBeNull();
        await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }));
        await ui.findByRole('button', { name: 'Показать ещё' });
        await fireEvent.press(ui.getByRole('button', { name: 'Показать ещё' }));
        await ui.findByText('Needle author');
        expect(ui.queryByText('Поиск выполняется только по загруженным пользователям. Загрузите ещё, чтобы продолжить поиск.')).toBeNull();
    });

    it('retains independent search text when switching between subscriptions and subscribers', async () => {
        setupPages([compactRow(SUBSCRIPTION_AUTHOR_FIXTURE)], [compactRow(SUBSCRIBER_FIXTURE)]);
        const ui = await render(<SubscriptionsScreen />, { wrapper: createQueryWrapper().Wrapper });
        await ui.findByText('Иван Петров');
        const search = () => ui.getByLabelText('Поиск по подпискам');
        await fireEvent.changeText(search(), 'Иван');
        await fireEvent.press(ui.getByLabelText('Подписчики'));
        await ui.findByText('Мария Сидорова');
        expect(search().props.value).toBe('');
        await fireEvent.changeText(search(), 'Мария');
        await fireEvent.press(ui.getByLabelText('Подписки'));
        expect(search().props.value).toBe('Иван');
        await fireEvent.press(ui.getByLabelText('Очистить поиск'));
        expect(search().props.value).toBe('');
        await fireEvent.press(ui.getByLabelText('Подписчики'));
        expect(search().props.value).toBe('Мария');
    });

    it('opens internal travel URL, falls back to slug/id, and refuses a non-travel target', async () => {
        setupPages([{
            ...compactRow(SUBSCRIPTION_AUTHOR_FIXTURE),
            travelsTotal: 4,
            travels: [
                { id: 100, title: 'Travel With Url', url: '/travels/explicit-route' },
                { id: 101, title: 'Travel With Slug', slug: 'slug-trip' },
                { id: 102, title: 'Travel With Id Only' },
                { id: 103, title: 'Unsafe Preview', url: '/custom/travel-url' },
            ],
        }]);

        const { findByLabelText } = await render(<SubscriptionsScreen />, {
            wrapper: createQueryWrapper().Wrapper,
        });

        const withUrl = await findByLabelText(/Travel With Url/);
        await fireEvent.press(withUrl);
        expect(mockPush).toHaveBeenCalledWith('/travels/explicit-route');

        const withSlug = await findByLabelText(/Travel With Slug/);
        await fireEvent.press(withSlug);
        expect(mockPush).toHaveBeenCalledWith('/travels/slug-trip');

        const withIdOnly = await findByLabelText(/Travel With Id Only/);
        await fireEvent.press(withIdOnly);
        expect(mockPush).toHaveBeenCalledWith('/travels/102');
        const unsafe = await findByLabelText(/Unsafe Preview/);
        mockPush.mockClear();
        await fireEvent.press(unsafe);
        expect(mockPush).not.toHaveBeenCalled();
    });
});
