import { fireEvent, render, waitFor } from '@testing-library/react-native';

import type { PlannedTrip } from '@/api/plannedTrips';
import type { UserProfileDto } from '@/api/user';
import TripInvitePanel, { getTripInviteSubscriberName } from '@/components/trips/planning/TripInvitePanel';

const mockAuth = { authReady: true, isAuthenticated: true, userId: '101' as string | null };
let mockGeneration = 0;
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (state: typeof mockAuth) => unknown) => selector(mockAuth), { getState: () => mockAuth, subscribe: () => () => {} }),
  getAuthSessionGeneration: () => mockGeneration,
}));
const mockSubscribers: UserProfileDto[] = [];
const mockMutate = jest.fn();
const mockOpenExternalUrl = jest.fn((_url?: unknown) => Promise.resolve(true));
const mockShareTripPlan = jest.fn((_trip?: unknown) => Promise.resolve('shared'));

jest.mock('@/hooks/useSubscriptionsData', () => ({
  useInviteSubscribers: () => ({
    subscribers: mockSubscribers,
    subscribersLoading: false,
  }),
}));

jest.mock('@/hooks/usePlannedTripsApi', () => ({
  useInviteParticipants: () => ({
    mutate: mockMutate,
    isPending: false,
  }),
}));

jest.mock('@/utils/externalLinks', () => ({
  openExternalUrl: (...args: unknown[]) => mockOpenExternalUrl(...args),
}));

jest.mock('@/utils/shareTripPlan', () => ({
  shareTripPlan: (...args: unknown[]) => mockShareTripPlan(...args),
}));

jest.mock('@/components/ui/Button', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');

  return function MockButton({
    label,
    onPress,
    disabled,
    testID,
  }: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    testID?: string;
  }) {
    return (
      <Pressable onPress={onPress} disabled={disabled} testID={testID}>
        <Text>{label}</Text>
      </Pressable>
    );
  };
});

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    border: '#ddd',
    error: '#d00',
    primary: '#0a7',
    primaryText: '#064',
    primaryDark: '#064',
    success: '#080',
    surface: '#fff',
    surfaceMuted: '#eef',
    text: '#111',
    textMuted: '#666',
    textSecondary: '#333',
  }),
}));

const makeProfile = (overrides: Partial<UserProfileDto> & Record<string, unknown>): UserProfileDto => ({
  id: 1,
  user: 101,
  first_name: '',
  last_name: '',
  youtube: '',
  instagram: '',
  twitter: '',
  vk: '',
  email_notify_comments: false,
  email_notify_messages: false,
  avatar: null,
  ...overrides,
});

const trip: PlannedTrip = {
  id: 42,
  slug: 'long-weekend',
  title: 'Long weekend',
  description: '',
  startDate: '2026-07-20',
  startTime: null,
  transport: 'car',
  visibility: 'followers',
  seatsTotal: 4,
  startPoint: null,
  status: 'planning',
  organizer: { id: 101, name: 'Owner', avatarUrl: null },
  route: [],
  routeGeometry: null,
  routeSummary: null,
  routingState: null,
  participants: [],
  coverUrl: null,
  region: '',
  publishedToCommunity: false,
  report: null,
  isOwner: true,
  myRsvp: null,
  createdAt: '2026-07-09T00:00:00Z',
};

describe('TripInvitePanel', () => {
  beforeEach(() => {
    mockAuth.userId = '101'; mockAuth.isAuthenticated = true; mockGeneration = 0;
    mockSubscribers.splice(0, mockSubscribers.length);
    mockMutate.mockClear();
    mockOpenExternalUrl.mockClear();
    mockShareTripPlan.mockClear();
    mockShareTripPlan.mockResolvedValue('shared');
  });

  it('derives invite display names without destructive two-letter truncation', () => {
    expect(getTripInviteSubscriberName(makeProfile({
      first_name: 'Александра',
      last_name: 'Путешественница-Длиннофамильная',
    }))).toBe('Александра Путешественница-Длиннофамильная');

    expect(getTripInviteSubscriberName(makeProfile({
      id: 2,
      user: 202,
      first_name: '',
      last_name: '',
      username: 'trail_friend',
    }))).toBe('trail_friend');

    expect(getTripInviteSubscriberName(makeProfile({
      id: 3,
      user: 303,
      first_name: '',
      last_name: '',
    }))).toBe('Пользователь #303');
  });

  it('shows selected invitee names and supports select/cancel/reselect', async () => {
    const longName = 'Александра Путешественница-Длиннофамильная';
    mockSubscribers.push(
      makeProfile({
        id: 1,
        user: 101,
        first_name: 'Александра',
        last_name: 'Путешественница-Длиннофамильная',
      }),
      makeProfile({
        id: 2,
        user: 202,
        first_name: '',
        last_name: '',
        username: 'trail_friend',
      }),
    );

    const { getByTestId, getByText, queryByTestId } = await render(<TripInvitePanel trip={trip} />);

    expect(getByText(longName)).toBeTruthy();
    expect(getByText('trail_friend')).toBeTruthy();
    expect(getByTestId('trip-invite-subscriber-101').props.accessibilityState.checked).toBe(false);

    await fireEvent.press(getByTestId('trip-invite-subscriber-101'));
    expect(getByText(`Выбрано: ${longName}`)).toBeTruthy();
    expect(getByTestId('trip-invite-subscriber-101').props.accessibilityState.checked).toBe(true);
    await fireEvent.press(getByTestId('trip-invite-subscriber-202'));
    expect(getByTestId('trip-invite-subscriber-202').props.accessibilityState.checked).toBe(true);
    expect(mockMutate).not.toHaveBeenCalled();
    await fireEvent.press(getByTestId('trip-invite-subscriber-202'));

    await fireEvent.press(getByTestId('trip-invite-subscriber-101'));
    expect(queryByTestId('trip-invite-selected-names')).toBeNull();
    expect(getByTestId('trip-invite-subscriber-101').props.accessibilityState.checked).toBe(false);

    await fireEvent.press(getByTestId('trip-invite-subscriber-202'));
    expect(getByText('Выбрано: trail_friend')).toBeTruthy();
  });

  it('retains selection after 503/403 and partial acknowledgement, then confirms idempotent retry', async () => {
    mockSubscribers.push(makeProfile({ user: 202, first_name: 'Synthetic A' }),
      makeProfile({ user: 303, first_name: 'Synthetic B' }));
    mockMutate.mockImplementationOnce((_input, opts) => opts.onError({ status: 503 }))
      .mockImplementationOnce((_input, opts) => opts.onError({ status: 403 }))
      .mockImplementationOnce((_input, opts) => opts.onSuccess({ invited: 1 }))
      .mockImplementationOnce((_input, opts) => opts.onSuccess({ invited: 2 }));
    const ui = await render(<TripInvitePanel trip={trip} />);
    await fireEvent.press(ui.getByTestId('trip-invite-subscriber-202'));
    await fireEvent.press(ui.getByTestId('trip-invite-subscriber-303'));
    const submit = () => fireEvent.press(ui.getByTestId('trip-invite-submit'));
    await submit();
    expect(ui.getByText('Не удалось подтвердить приглашения. Повторите попытку.')).toBeTruthy();
    expect(ui.getByTestId('trip-invite-subscriber-202').props.accessibilityState.checked).toBe(true);
    await submit();
    expect(ui.getByText('Нет доступа к приглашению участников. Проверьте права и повторите попытку.')).toBeTruthy();
    await submit();
    expect(ui.getByText('Сервер подтвердил не весь список. Выбор сохранён; можно безопасно повторить приглашения.')).toBeTruthy();
    expect(ui.queryByText('Подтверждено приглашений: 1')).toBeNull();
    expect(ui.getByTestId('trip-invite-subscriber-303').props.accessibilityState.checked).toBe(true);
    await submit();
    expect(ui.getByText('Подтверждено приглашений: 2')).toBeTruthy();
    expect(ui.getByTestId('trip-invite-subscriber-202').props.accessibilityState.checked).toBe(false);
    expect(mockMutate.mock.calls.map(([{ scope: _scope, ...input }]) => input)).toEqual(Array(4).fill({ tripId: 42, userIds: [202, 303] }));
  });

  it('opens generic system share and remains repeat-safe after cancellation', async () => {
    mockShareTripPlan.mockResolvedValue('dismissed');
    const { getByTestId, queryByText } = await render(<TripInvitePanel trip={trip} />);

    await fireEvent.press(getByTestId('trip-invite-share-system'));
    await waitFor(() => expect(mockShareTripPlan).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(getByTestId('trip-invite-share-system').props.disabled).toBe(false),
    );

    await fireEvent.press(getByTestId('trip-invite-share-system'));
    await waitFor(() => expect(mockShareTripPlan).toHaveBeenCalledTimes(2));

    expect(mockShareTripPlan).toHaveBeenNthCalledWith(1, trip);
    expect(queryByText('Не удалось открыть меню «Поделиться». Попробуйте ещё раз.')).toBeNull();
  });

  it('keeps Telegram share on the centralized external-link helper', async () => {
    const { getByTestId } = await render(<TripInvitePanel trip={trip} />);

    await fireEvent.press(getByTestId('trip-invite-share'));

    await waitFor(() => expect(mockOpenExternalUrl).toHaveBeenCalledTimes(1));
    const telegramUrl = new URL(mockOpenExternalUrl.mock.calls[0][0] as string);
    expect(telegramUrl.origin).toBe('https://t.me');
    expect(telegramUrl.searchParams.get('url')).toBe('https://metravel.by/trips/plan/42');
  });
});


it.each(['101', '202'])('#4699 ignores retained old invite tap and acknowledgment after owner publication %s', async winner => {
  mockAuth.userId = '101'; mockAuth.isAuthenticated = true; mockGeneration = 0;
  mockSubscribers.splice(0, mockSubscribers.length, makeProfile({ user: 202, first_name: 'Synthetic' }));
  mockMutate.mockReset();
  const ui = await render(<TripInvitePanel trip={trip} />);
  await fireEvent.press(ui.getByTestId('trip-invite-subscriber-202'));
  const oldTap = ui.getByTestId('trip-invite-submit').props.onPress;
  await fireEvent.press(ui.getByTestId('trip-invite-submit'));
  expect(mockMutate).toHaveBeenCalledTimes(1);
  const [input, callbacks] = mockMutate.mock.calls[0];
  mockAuth.userId = winner; mockGeneration++;
  expect(input.scope.isCurrent()).toBe(false);
  await oldTap();
  await callbacks.onSuccess({ invited: 1 });
  expect(mockMutate).toHaveBeenCalledTimes(1);
  expect(ui.queryByText('Подтверждено приглашений: 1')).toBeNull();
});
