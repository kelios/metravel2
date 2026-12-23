import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

import MyCreatedTripsList, { isPastUnfinishedTrip } from '@/components/trips/MyCreatedTripsList';
import type { PlannedTrip } from '@/api/plannedTrips';
import { confirmAction } from '@/utils/confirmAction';

const mockPush = jest.fn();
const mockUseMyPlannedTrips = jest.fn();
const mockMutate = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@expo/vector-icons/Feather', () => 'Feather');

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () =>
    new Proxy({}, { get: (_target, key) => String(key) }) as unknown as Record<string, string>,
}));

jest.mock('@/hooks/useLocalCalendarDate', () => ({ useLocalCalendarDate: () => new Date(2026, 11, 22, 12) }));

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isDesktop: true }),
  useBreakpoints: () => ({ width: 1280, isPhone: false, isLargePhone: false }),
}));

jest.mock('@/components/trips/planning/TripPlanCard', () => {
  const { Pressable, Text, View } = require('react-native');

  return function MockTripPlanCard({
    trip,
    onOpenPress,
    onEditPress,
    onDeletePress,
  }: {
    trip: PlannedTrip;
    onOpenPress?: (trip: PlannedTrip) => void;
    onEditPress?: (trip: PlannedTrip) => void;
    onDeletePress?: (trip: PlannedTrip) => void;
  }) {
    return (
      <Pressable testID={`mock-trip-card-${trip.id}`} onPress={() => onOpenPress?.(trip)}>
        <Text>{trip.title}</Text>
        <View>
          <Pressable testID={`my-created-trip-edit-${trip.id}`} onPress={() => onEditPress?.(trip)}>
            <Text>edit</Text>
          </Pressable>
          <Pressable testID={`my-created-trip-delete-${trip.id}`} onPress={() => onDeletePress?.(trip)}>
            <Text>delete</Text>
          </Pressable>
        </View>
      </Pressable>
    );
  };
});

// «Устоялся ли запрос под авторизацией» проверяет свой unit-тест; здесь — по состоянию запроса.
jest.mock('@/hooks/useAuthedQuerySettled', () => ({
  useAuthedQuerySettled: (query: { isPending?: boolean; isLoading?: boolean }) =>
    !(query.isPending ?? query.isLoading ?? false),
}));

jest.mock('@/hooks/usePlannedTripsApi', () => ({
  useMyPlannedTrips: () => mockUseMyPlannedTrips(),
  useDeletePlannedTrip: () => ({
    mutate: mockMutate,
    isPending: false,
    variables: undefined,
  }),
}));

jest.mock('@/utils/confirmAction', () => ({
  confirmAction: jest.fn(),
}));

jest.mock('@/utils/toast', () => ({
  showToastMessage: jest.fn(),
}));

const makeTrip = (overrides: Partial<PlannedTrip>): PlannedTrip => ({
  id: 1,
  slug: 'trip-1',
  title: 'Организуемая поездка',
  description: 'Описание',
  startDate: '2026-08-01',
  startTime: '09:00',
  transport: 'car',
  visibility: 'private',
  seatsTotal: 4,
  startPoint: null,
  status: 'planning',
  organizer: { id: 1, name: 'Юля', avatarUrl: null },
  route: [],
  routeGeometry: null,
  routeSummary: null,
  routingState: null,
  participants: [],
  coverUrl: null,
  region: 'Беларусь',
  publishedToCommunity: false,
  report: null,
  isOwner: true,
  myRsvp: 'going',
  createdAt: '2026-07-09T10:00:00Z',
  ...overrides,
});

describe('MyCreatedTripsList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMyPlannedTrips.mockReturnValue({
      data: [
        makeTrip({ id: 1, title: 'Организуемая поездка', isOwner: true }),
        makeTrip({ id: 2, title: 'Чужая поездка', isOwner: false }),
      ],
      isLoading: false,
      isError: false,
    });
  });

  it('keeps the actual search/filter shell and two planned-trip slots while auth/query is pending', async () => {
    mockUseMyPlannedTrips.mockReturnValue({ data: undefined, isPending: true, isError: false });
    const screen = await render(<MyCreatedTripsList />);
    expect(screen.getByTestId('my-created-trips-search-input').props.editable).toBe(false);
    expect(screen.getByTestId('my-created-trips-filters')).toBeTruthy();
    expect(screen.getAllByTestId('trip-plan-card-skeleton', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByTestId('my-created-trips-empty')).toBeNull();
    expect(screen.queryByTestId('my-created-trips-filtered-empty')).toBeNull();
  });

  it('keeps every region option and selecting the last option filters the actual trips', async () => {
    mockUseMyPlannedTrips.mockReturnValue({ data: [
      makeTrip({ id: 1, title: 'Брест', region: 'Брест' }),
      makeTrip({ id: 2, title: 'Гродно', region: 'Гродно' }),
      makeTrip({ id: 3, title: 'Минск', region: 'Минск' }),
    ], isLoading: false, isError: false });
    const screen = await render(<MyCreatedTripsList />);
    expect(screen.getByTestId('my-created-trips-filter-Брест')).toBeTruthy();
    expect(screen.getByTestId('my-created-trips-filter-Гродно')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('my-created-trips-filter-Минск'));
    expect(screen.getByTestId('mock-trip-card-3')).toBeTruthy();
    expect(screen.queryByTestId('mock-trip-card-1')).toBeNull();
    expect(screen.queryByTestId('mock-trip-card-2')).toBeNull();
  });

  it('announces exactly one native search field', async () => {
    const screen = await render(<MyCreatedTripsList />);
    expect(screen.getAllByRole('search')).toHaveLength(1);
  });

  it('shows only trips organized by the current user and opens a trip', async () => {
    const { getByText, queryByText, getByTestId } = await render(<MyCreatedTripsList />);

    expect(getByText('Организуемая поездка')).toBeTruthy();
    expect(queryByText('Чужая поездка')).toBeNull();

    await fireEvent.press(getByTestId('mock-trip-card-1'));

    expect(mockPush).toHaveBeenCalledWith('/trips/plan/1');
  });

  it('shows only trips where the current user participates in participating mode', async () => {
    const { getByText, queryByText, getByTestId } = await render(
      <MyCreatedTripsList role="participating" />,
    );

    expect(getByText('Чужая поездка')).toBeTruthy();
    expect(queryByText('Организуемая поездка')).toBeNull();

    await fireEvent.press(getByTestId('mock-trip-card-2'));
    expect(mockPush).toHaveBeenCalledWith('/trips/plan/2');
  });

  it('opens an organized trip in edit mode from the compact card action', async () => {
    const { getByTestId } = await render(<MyCreatedTripsList />);

    await fireEvent.press(getByTestId('my-created-trip-edit-1'));

    expect(mockPush).toHaveBeenCalledWith('/trips/plan/1?edit=1');
  });

  it('confirms and deletes an organized trip from the list', async () => {
    (confirmAction as jest.Mock).mockResolvedValueOnce(true);

    const { getByTestId } = await render(<MyCreatedTripsList />);

    await fireEvent.press(getByTestId('my-created-trip-delete-1'));

    await waitFor(() => {
      expect(confirmAction).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Удалить поездку',
        confirmText: 'Удалить',
      }));
      expect(mockMutate).toHaveBeenCalledWith(1, expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }));
    });
  });

  it('filters organized trips by search and status', async () => {
    mockUseMyPlannedTrips.mockReturnValue({
      data: [
        makeTrip({ id: 1, title: 'Поездка в Брест', status: 'planning', isOwner: true }),
        makeTrip({ id: 2, title: 'Активный Минск', status: 'active', isOwner: true }),
      ],
      isLoading: false,
      isError: false,
    });

    const { getByTestId, getByText, queryByText } = await render(<MyCreatedTripsList />);

    await fireEvent.changeText(getByTestId('my-created-trips-search-input'), 'Минск');
    expect(getByText('Активный Минск')).toBeTruthy();
    expect(queryByText('Поездка в Брест')).toBeNull();

    await fireEvent.press(getByTestId('my-created-trips-filter-planning'));
    expect(getByTestId('my-created-trips-filtered-empty')).toBeTruthy();
  });

  it('filters only past unfinished plans without touching their status or writing data', async () => {
    const localDay = (delta: number) => {
      const now = new Date(2026, 11, 22, 12);
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
      return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    };
    const old = makeTrip({ id: 11, title: 'Past', startDate: localDay(-5), endDate: localDay(-2), status: 'planning' });
    const current = makeTrip({ id: 12, title: 'Today', startDate: localDay(0), endDate: null });
    const future = makeTrip({ id: 13, title: 'Future', startDate: localDay(2), endDate: null });
    const ongoing = makeTrip({ id: 14, title: 'Ongoing', startDate: localDay(-1), endDate: localDay(1) });
    const completed = makeTrip({ id: 15, title: 'Completed', startDate: localDay(-2), endDate: null, status: 'completed' });
    mockUseMyPlannedTrips.mockReturnValue({ data: [old, current, future, ongoing, completed], isLoading: false, isError: false });
    const view = await render(<MyCreatedTripsList />);
    await fireEvent.press(view.getByTestId('my-created-trips-filter-past'));
    expect(view.getByText('Past')).toBeTruthy();
    for (const title of ['Today', 'Future', 'Ongoing', 'Completed']) expect(view.queryByText(title)).toBeNull();
    expect(old.status).toBe('planning');
    expect(mockMutate).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId('my-created-trips-reset'));
    expect(view.getByText('Today')).toBeTruthy();
    expect(view.getByText('Completed')).toBeTruthy();
    expect(isPastUnfinishedTrip({ status: 'planning', startDate: 'invalid', endDate: null }, new Date(2026, 11, 22, 12))).toBe(false);
  });
});
