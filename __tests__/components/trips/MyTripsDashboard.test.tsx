import { act, fireEvent, render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { i18n } from '@/i18n';
import { useAuthStore } from '@/stores/authStore';
import { trackTripPlannerForm } from '@/utils/tripPlannerAnalytics';

import MyTripsDashboard from '@/components/trips/MyTripsDashboard';

const mockPush = jest.fn();
let mockRouterTab: string | string[] | undefined;
const mockAnalytics = jest.fn();
jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: (...args: unknown[]) => mockAnalytics(...args) }));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(() => cb(), [cb]);
  },
  usePathname: () => '/trips/my',
  useLocalSearchParams: () => ({ tab: mockRouterTab }),
}));

jest.mock('@expo/vector-icons/Feather', () => 'Feather');

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () =>
    new Proxy({}, { get: (_target, key) => String(key) }) as unknown as Record<string, string>,
}));

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isMobile: false }),
  useBreakpoints: () => ({ width: 1280 }),
}));

let mockPlannedTripsState: { data?: unknown; isLoading: boolean } = {
  data: [{ id: 1, isOwner: true }, { id: 2, isOwner: false }],
  isLoading: false,
};
const mockUseTripNotifications = jest.fn();
// «Устоялся ли запрос под авторизацией» проверяет свой unit-тест; здесь — по состоянию запроса.
jest.mock('@/hooks/useAuthedQuerySettled', () => ({
  useAuthedQuerySettled: (query: { isPending?: boolean; isLoading?: boolean }) =>
    !(query.isPending ?? query.isLoading ?? false),
}));

jest.mock('@/hooks/usePlannedTripsApi', () => ({
  useMyPlannedTrips: () => mockPlannedTripsState,
}));

jest.mock('@/hooks/usePublicTripsApi', () => ({
  useMyTripApplications: () => ({ data: [{ id: 10 }, { id: 11 }], isLoading: false }),
  useTripNotifications: () => mockUseTripNotifications(),
}));

jest.mock('@/components/trips/MyCreatedTripsList', () => {
  const { Text } = require('react-native');
  return function MockMyCreatedTripsList({ role }: { role: string }) {
    return <Text testID={`my-trips-list-${role}`}>{role}</Text>;
  };
});

jest.mock('@/components/trips/MyApplicationsList', () => {
  const { Text } = require('react-native');
  return function MockMyApplicationsList() {
    return <Text testID="my-trips-applications-list">applications</Text>;
  };
});

jest.mock('@/components/trips/TripNotificationsList', () => {
  const { Text } = require('react-native');
  return function MockTripNotificationsList() {
    return <Text testID="my-trips-notifications-list">notifications</Text>;
  };
});

describe('MyTripsDashboard', () => {
  const initialAuth = useAuthStore.getState();
  afterEach(() => useAuthStore.setState(initialAuth));
  beforeEach(() => {
    useAuthStore.setState({ authReady: true, isAuthenticated: true });
    mockPush.mockClear();
    mockRouterTab = undefined;
    mockUseTripNotifications.mockClear();
  });

  it('opens with organizer trips and switches roles without mixing their lists', async () => {
    const { getByTestId, queryByTestId } = await render(<MyTripsDashboard />);

    expect(getByTestId('my-trips-list-organized')).toBeTruthy();
    expect(queryByTestId('my-trips-list-participating')).toBeNull();

    await fireEvent.press(getByTestId('my-trips-segment-participating'));
    expect(getByTestId('my-trips-list-participating')).toBeTruthy();
    expect(queryByTestId('my-trips-list-organized')).toBeNull();

    await fireEvent.press(getByTestId('my-trips-segment-applications'));
    expect(getByTestId('my-trips-applications-list')).toBeTruthy();
    expect(queryByTestId('my-trips-updates')).toBeNull();
  });

  it('offers settled guests login with return and public Browse instead of personal lists', async () => {
    useAuthStore.setState({ authReady: true, isAuthenticated: false });
    const { getByTestId, queryByTestId } = await render(<MyTripsDashboard />);
    expect(getByTestId('my-trips-guest-gate')).toBeTruthy();
    expect(queryByTestId('my-trips-segments')).toBeNull();
    expect(queryByTestId('my-trips-list-organized')).toBeNull();
    expect(queryByTestId('my-trips-updates')).toBeNull();
    await fireEvent.press(getByTestId('my-trips-guest-login'));
    const login = new URL(String(mockPush.mock.calls[0][0]), 'https://metravel.by');
    expect(login.pathname).toBe('/login');
    expect(login.searchParams.get('redirect')).toBe('/trips/my');
    await fireEvent.press(getByTestId('my-trips-find-cta'));
    expect(mockPush).toHaveBeenLastCalledWith('/trips');
  });

  it('keeps only a valid shared tab as a local return URL through the guest gate', async () => {
    const originalOs = Platform.OS;
    const originalUrl = window.location.href;
    const originalState = window.history.state;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    useAuthStore.setState({ authReady: true, isAuthenticated: false });
    try {
      window.history.replaceState(null, '', '/trips/my?tab=applications&redirect=https://example.com#unrelated');
      const view = await render(<MyTripsDashboard />);
      expect(view.queryByTestId('my-trips-segments')).toBeNull();
      await fireEvent.press(view.getByTestId('my-trips-guest-login'));
      const returnUrl = () => new URL(String(mockPush.mock.calls.at(-1)?.[0]), 'https://metravel.by').searchParams.get('redirect');
      expect(returnUrl()).toBe('/trips/my?tab=applications');
      window.history.replaceState(null, '', '/trips/my?tab=applications&tab=participating');
      await fireEvent.press(view.getByTestId('my-trips-guest-login'));
      expect(returnUrl()).toBe('/trips/my');
    } finally {
      window.history.replaceState(originalState, '', originalUrl);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
    }
  });

  it('does not expose personal panels while authentication is restoring', async () => {
    useAuthStore.setState({ authReady: false, isAuthenticated: false });
    const { getByTestId, queryByTestId } = await render(<MyTripsDashboard />);
    expect(getByTestId('my-trips-auth-loading')).toBeTruthy();
    expect(queryByTestId('my-trips-guest-gate')).toBeNull();
    expect(queryByTestId('my-trips-segments')).toBeNull();
    expect(queryByTestId('my-trips-list-organized')).toBeNull();

    await act(async () => { useAuthStore.setState({ authReady: true, isAuthenticated: false }); });
    expect(getByTestId('my-trips-guest-gate')).toBeTruthy();
    expect(queryByTestId('my-trips-list-organized')).toBeNull();
    await act(async () => { useAuthStore.setState({ authReady: true, isAuthenticated: true }); });
    expect(queryByTestId('my-trips-guest-gate')).toBeNull();
    expect(getByTestId('my-trips-list-organized')).toBeTruthy();
  });

  it('restores a web tab from its URL, supports keyboard selection and keeps unrelated URL fields', async () => {
    const originalOs = Platform.OS;
    const originalUrl = window.location.href;
    const originalState = window.history.state;
    const focus = jest.fn();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    window.history.replaceState({ existing: true }, '', '/trips/my?utm_source=qa&tab=applications#saved');
    try {
      const view = await render(<MyTripsDashboard />);
      const tab = view.getByTestId('my-trips-segment-applications');
      expect(String(tab.props['aria-selected'])).toBe('true');
      expect(tab.props['aria-pressed']).toBeUndefined();
      expect(tab.props['aria-controls']).toBe('my-trips-panel-applications');
      expect(view.getByTestId('my-trips-panel-applications').props['aria-labelledby']).toBe('my-trips-tab-applications');
      expect(view.getByTestId('my-trips-applications-list')).toBeTruthy();
      const target = { ownerDocument: { getElementById: () => ({ focus }) } };
      await fireEvent(tab, 'keyDown', { key: 'Home', target, currentTarget: target, preventDefault: jest.fn() });
      expect(focus).toHaveBeenCalledTimes(1);
      expect(view.getByTestId('my-trips-list-organized')).toBeTruthy();
      expect(window.location.search).toBe('?utm_source=qa');
      expect(window.location.hash).toBe('#saved');
      expect(window.history.state).toEqual({ existing: true });
      await act(async () => {
        window.history.replaceState(null, '', '/trips/my?tab=participating&tab=applications');
        window.dispatchEvent(new window.Event('popstate'));
      });
      expect(view.getByTestId('my-trips-list-organized')).toBeTruthy();
      expect(window.location.search).toBe('');
    } finally {
      window.history.replaceState(originalState, '', originalUrl);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
    }
  });

  it('seeds the same-path login return before the browser address settles, then honors browser Back', async () => {
    const originalOs = Platform.OS;
    const originalUrl = window.location.href;
    const originalState = window.history.state;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    useAuthStore.setState({ authReady: true, isAuthenticated: false });
    try {
      window.history.replaceState(null, '', '/trips/my?utm_source=qa');
      const view = await render(<MyTripsDashboard />);
      mockRouterTab = 'applications';
      await act(async () => { useAuthStore.setState({ authReady: true, isAuthenticated: true }); });
      expect(view.getByTestId('my-trips-applications-list')).toBeTruthy();
      expect(window.location.search).toBe('?utm_source=qa');
      await act(async () => { window.dispatchEvent(new window.Event('popstate')); });
      expect(view.getByTestId('my-trips-list-organized')).toBeTruthy();
      mockRouterTab = 'participating';
      await view.rerender(<MyTripsDashboard />);
      expect(view.getByTestId('my-trips-list-organized')).toBeTruthy();
    } finally {
      window.history.replaceState(originalState, '', originalUrl);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
    }
  });

  it('uses the Polish term for participation requests in the tab and panel', async () => {
    const previousLanguage = i18n.language;
    await act(async () => { await i18n.changeLanguage('pl'); });
    try {
      const { getByTestId, getByText, queryByText } = await render(<MyTripsDashboard />);
      expect(getByText('Wnioski')).toBeTruthy();
      expect(queryByText('Aplikacje')).toBeNull();

      const requestsTab = getByTestId('my-trips-segment-applications');
      expect(requestsTab.props.accessibilityLabel).toBe('Wnioski');
      await fireEvent.press(requestsTab);
      expect(getByText('Statusy wniosków o udział w wycieczkach publicznych.')).toBeTruthy();
      expect(getByTestId('my-trips-applications-list')).toBeTruthy();
    } finally {
      await act(async () => { await i18n.changeLanguage(previousLanguage); });
    }
  });

  it('exposes explicit organize and find actions', async () => {
    const { getByTestId } = await render(<MyTripsDashboard />);

    await fireEvent.press(getByTestId('my-trips-plan-cta'));
    await fireEvent.press(getByTestId('my-trips-find-cta'));

    expect(mockPush).toHaveBeenNthCalledWith(1, '/trips/plan/create?planner_source=navigation');
    expect(mockPush).toHaveBeenNthCalledWith(2, '/trips');
  });

  it('keeps navigation attribution while authentication restores without recording an early guest entry', async () => {
    const originalOs = Platform.OS;
    const previousAuth = useAuthStore.getState();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    useAuthStore.setState({ isAuthenticated: false, authReady: false });
    mockAnalytics.mockClear();
    try {
      const { getByTestId } = await render(<MyTripsDashboard />);
      await fireEvent.press(getByTestId('my-trips-plan-cta'));
      const href = String(mockPush.mock.calls[0][0]);
      expect(href).toBe('/trips/plan/create?planner_source=navigation');
      expect(mockAnalytics).not.toHaveBeenCalled();
      trackTripPlannerForm(href, true, true);
      expect(mockAnalytics.mock.calls.find(([name]) => name === 'trip_planner_entry')?.[1])
        .toMatchObject({ source: 'navigation', auth_state: 'authenticated', outcome: 'opened' });
    } finally {
      useAuthStore.setState(previousAuth);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
    }
  });

  // #2114: блок «Обновления» не стоит над скелетоном списка — монтируется под
  // устоявшимся списком; запрос уведомлений стартует сразу. Счётчики держат слот.
  it('не монтирует «Обновления» и держит слот счётчика, пока список грузится', async () => {
    const prev = mockPlannedTripsState;
    mockPlannedTripsState = { data: undefined, isLoading: true };
    try {
      const { queryByTestId, getByTestId } = await render(<MyTripsDashboard />);
      expect(queryByTestId('my-trips-updates')).toBeNull();
      expect(mockUseTripNotifications).toHaveBeenCalled();
      expect(getByTestId('my-trips-segment-organized-count-pending', { includeHiddenElements: true })).toBeTruthy();
    } finally {
      mockPlannedTripsState = prev;
    }
  });

  it('после ответа списка «Обновления» на месте, а счётчики показаны, включая ноль', async () => {
    const prev = mockPlannedTripsState;
    mockPlannedTripsState = { data: [{ id: 1, isOwner: true }], isLoading: false };
    try {
      const { getByTestId, getByText, queryByTestId } = await render(<MyTripsDashboard />);
      expect(getByTestId('my-trips-updates')).toBeTruthy();
      expect(queryByTestId('my-trips-segment-organized-count-pending', { includeHiddenElements: true })).toBeNull();
      expect(getByText('(1)')).toBeTruthy();
      expect(getByText('(0)')).toBeTruthy();
    } finally {
      mockPlannedTripsState = prev;
    }
  });
});
