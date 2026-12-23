import { act, render, fireEvent } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import type { PlannedTrip } from '@/api/plannedTrips';
import { ApiError } from '@/api/clientErrors';
import { translate as i18nT } from '@/i18n';

/**
 * Acceptance coverage for the planned-trip planner workspace (FE-trip-planner #876
 * / redesign #874): route-state rendering (routed vs direct fallback), owner vs
 * non-owner controls, metadata/cover editing, and tab navigation.
 * Child domain panels are mocked to keep assertions on the screen's own IA.
 */

const mockUsePlannedTrip = jest.fn();
const mockUpdateTripMutate = jest.fn();
const mockTripsPageSeo = jest.fn(() => null);
const originalOS = Platform.OS;
let mockSearchParams: Record<string, string> = { id: '8001' };
let mockResponsive: { isMobile: boolean; isDesktop?: boolean; width?: number } = { isMobile: false };
let mockRouteBuilderDisplayState: {
  summary: PlannedTrip['routeSummary'];
  routingState: PlannedTrip['routingState'];
  routablePointCount: number;
} | null = null;

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(cb, [cb]),
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock('@/hooks/usePlannedTripsApi', () => ({
  usePlannedTrip: (...args: unknown[]) => mockUsePlannedTrip(...args),
  useDeletePlannedTrip: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdatePlannedTrip: () => ({ mutate: mockUpdateTripMutate, isPending: false }),
  useTripRouteElevation: () => ({ data: null, isFetching: false }),
}));

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => mockResponsive,
}));

jest.mock('@/components/trips/TripsPageSeo', () => ({
  __esModule: true,
  default: (props: unknown) => mockTripsPageSeo(props),
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    background: 'white',
    border: 'gray',
    danger: 'red',
    info: 'skyblue',
    overlay: 'rgba(0,0,0,0.5)',
    primary: 'teal',
    primaryDark: 'darkslategray',
    primaryLight: 'lightcyan',
    success: 'green',
    surface: 'white',
    surfaceMuted: 'whitesmoke',
    text: 'black',
    textMuted: 'gray',
    textOnDark: 'white',
    textOnPrimary: 'white',
    textSecondary: 'dimgray',
    warningDark: 'darkorange',
    warningLight: 'moccasin',
    warningSoft: 'papayawhip',
  }),
}));

jest.mock('@/components/calendar/MiniCalendar', () => {
  return function MiniCalendar({ onDayPress }: { onDayPress: (date: string) => void }) {
    const { Pressable } = require('react-native');
    return (
      <Pressable
        testID="mini-calendar-day-2026-08-20"
        onPress={() => onDayPress('2026-08-20')}
      />
    );
  };
});

jest.mock('@/components/ui/ImageCardMedia', () => {
  return function ImageCardMedia({ testID }: { testID?: string }) {
    const { View } = require('react-native');
    return <View testID={testID ?? 'image-card-media'} />;
  };
});

const mockStub = (testID: string) => () => {
  const { View } = require('react-native');
  return <View testID={testID} />;
};

jest.mock('@/components/trips/planning/RouteBuilder', () => {
  return function MockRouteBuilder({
    onDisplayStateChange,
  }: {
    onDisplayStateChange?: (state: NonNullable<typeof mockRouteBuilderDisplayState> | null) => void;
  }) {
    const { Pressable } = require('react-native');
    return (
      <Pressable
        testID="route-builder"
        onPress={() => {
          if (mockRouteBuilderDisplayState) {
            onDisplayStateChange?.(mockRouteBuilderDisplayState);
          }
        }}
      />
    );
  };
});
jest.mock('@/components/trips/planning/TripParticipantsList', () => mockStub('trip-participants-list'));
jest.mock('@/components/trips/planning/TripRsvpControl', () => mockStub('trip-rsvp-control'));
jest.mock('@/components/trips/planning/TripInvitePanel', () => mockStub('trip-invite-panel'));
jest.mock('@/components/trips/planning/TripSuggestPointForm', () => mockStub('trip-suggest-point-form'));
jest.mock('@/components/trips/planning/TripSuggestionsPanel', () => mockStub('trip-suggestions-panel'));
jest.mock('@/components/trips/planning/TripReportForm', () => mockStub('trip-report-form'));
jest.mock('@/components/trips/planning/TripRatingPanel', () => mockStub('trip-rating-panel'));
jest.mock('@/components/trips/planning/TripGearChecklist', () => mockStub('trip-gear-checklist'));
jest.mock('@/components/trips/communication/TripTelegramGroupCard', () => mockStub('trip-telegram-group-card'));
jest.mock('@/components/trips/chat/TripChatPanel', () => mockStub('trip-chat-panel'));
jest.mock('@/components/travel/PhotoUploadWithPreview', () => {
  return function PhotoUploadWithPreview({
    onUpload,
    onUploadStateChange,
  }: {
    onUpload: (url: string) => void;
    onUploadStateChange?: (isUploading: boolean) => void;
  }) {
    const { Pressable, View } = require('react-native');
    return (
      <View>
        <Pressable
          testID="photo-upload"
          onPress={() => onUpload('https://metravel.by/media/planned-trip-cover.jpg')}
        />
        <Pressable
          testID="photo-upload-start"
          onPress={() => onUploadStateChange?.(true)}
        />
        <Pressable
          testID="photo-upload-finish"
          onPress={() => onUploadStateChange?.(false)}
        />
      </View>
    );
  };
});

jest.mock('@/components/trips/planning/TripRouteExportMenu', () => {
  const actual = jest.requireActual('@/components/trips/planning/TripRouteExportMenu');
  const { View } = require('react-native');
  return {
    __esModule: true,
    ...actual,
    default: () => <View testID="trip-route-export" />,
  };
});

const baseTrip: PlannedTrip = {
  id: 8001,
  slug: '8001',
  title: 'Маршрут по Браславским озёрам',
  description: '',
  startDate: '2026-08-15',
  endDate: null,
  startTime: '08:00',
  transport: 'car',
  bikeType: 'regular',
  visibility: 'public',
  seatsTotal: 4,
  startPoint: null,
  status: 'planning',
  organizer: { id: 1, name: 'Организатор', avatarUrl: null },
  route: [
    { id: '1', type: 'place', name: 'Старт', description: null, coordinates: [27.56, 53.9], placeId: null },
    { id: '2', type: 'place', name: 'Финиш', description: null, coordinates: [27.6, 53.91], placeId: null },
  ],
  routeGeometry: [
    [27.56, 53.9],
    [27.58, 53.905],
    [27.6, 53.91],
  ],
  routeSummary: { distanceKm: 12.4, durationMin: 15, elevationGainM: 20, stopsCount: 1, provider: 'ors' },
  routingState: { provider: 'ors', isOptimal: true, fallbackReason: null, warnings: [] },
  participants: [],
  coverUrl: null,
  region: 'Браслав',
  publishedToCommunity: false,
  report: null,
  isOwner: true,
  myRsvp: 'going',
  createdAt: '2026-07-01T10:00:00.000Z',
};

const makeTrip = (overrides: Partial<PlannedTrip> = {}): PlannedTrip => ({
  ...baseTrip,
  ...overrides,
});

// Логистика поездки живёт в описании (#1844) и не помещается в две строки
// компактной шапки: именно её нельзя было прочитать на вкладке «Маршрут».
// Абзацы, а не длина строки: тогда фикстура не зависит от калибровки
// `estimateTripPlanTextLines` — её точность проверяет тест самого компонента.
const LOGISTICS_DESCRIPTION = [
  'Как доехать до старта: из Минска автобусы 511, 512 и 590 до Браслава.',
  'Обратно с финиша: последний рейс около 19:40, дальше только такси.',
  'Ночёвка в кемпинге у озера, места бронируем заранее.',
].join('\n');

// #2060: на проде описание поездки 47 занимало 6 274 знака и не сворачивалось
// на desktop вовсе. Фикстура здесь заведомо длиннее восьми строк — паритет с
// `LOGISTICS_DESCRIPTION` (абзацы, не длина строки), просто их больше.
const LONG_DESKTOP_DESCRIPTION = Array.from(
  { length: 12 },
  (_, index) => `Абзац ${index + 1} с логистикой маршрута и деталями стоянок.`,
).join('\n');

describe('PlannedTripScreen — planner states', () => {
  let PlannedTripScreen: typeof import('@/app/(tabs)/trips/plan/[id]').default;

  beforeAll(() => {
    PlannedTripScreen = require('@/app/(tabs)/trips/plan/[id]').default;
  });

  const renderScreen = () => render(<PlannedTripScreen />);

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
    mockSearchParams = { id: '8001' };
    mockResponsive = { isMobile: false };
    mockUsePlannedTrip.mockReset();
    mockUpdateTripMutate.mockReset();
    mockTripsPageSeo.mockClear();
    mockRouteBuilderDisplayState = null;
  });

  const mockTrip = (trip: PlannedTrip) =>
    mockUsePlannedTrip.mockReturnValue({ data: trip, isLoading: false, isError: false });

  it.each([
    [429, 'errorsStatic:api.misc.tooManyAttempts'],
    [404, 'trips:components.trips.PublicTripDetail.poezdka_ne_naydena_9fc200e6'],
    [400, 'trips:app.tabs.trips.plan.id.ne_udalos_zagruzit_poezdku_b321e113'],
  ] as const)('renders the terminal HTTP %s message instead of the loading indicator', async (status, key) => {
    mockUsePlannedTrip.mockReturnValue({
      data: undefined, isLoading: false, isError: true, error: new ApiError(status, 'Server error'),
    });
    const { getByText, container } = await renderScreen();
    expect(getByText(i18nT(key))).toBeTruthy();
    expect(container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(0);
  });

  it('renders a routed success state without an approximate warning', async () => {
    mockTrip(makeTrip());
    const { getByTestId, queryByTestId } = await renderScreen();

    expect(mockTripsPageSeo).toHaveBeenCalledWith({
      canonicalPath: '/trips/plan/8001',
      fallbackTitle: 'plan',
      label: 'Маршрут по Браславским озёрам',
    });
    expect(getByTestId('trip-plan-summary')).toBeTruthy();
    expect(getByTestId('route-builder')).toBeTruthy();
    // Optimal ORS route → no "approximate" banner in the header.
    expect(queryByTestId('trip-plan-route-approximate')).toBeNull();
  });

  it('hides a stale healthy header summary when its routed geometry is missing', async () => {
    mockTrip(
      makeTrip({
        routeGeometry: null,
        routeSummary: {
          distanceKm: 118.2,
          durationMin: 96,
          elevationGainM: 240,
          stopsCount: 3,
          provider: 'ors',
        },
      }),
    );

    const { queryByTestId, queryByText } = await renderScreen();

    expect(queryByTestId('trip-plan-summary')).toBeNull();
    expect(queryByText(/118/)).toBeNull();
    expect(queryByTestId('route-builder')).toBeTruthy();
  });

  it('hides stale not_enough_points after the persisted route already has two coordinates', async () => {
    mockTrip(
      makeTrip({
        routeGeometry: [
          [27.56, 53.9],
          [27.6, 53.91],
        ],
        routeSummary: null,
        routingState: {
          provider: 'direct',
          isOptimal: false,
          fallbackReason: 'not_enough_points',
          warnings: [],
        },
      }),
    );

    const { queryByTestId, queryByText } = await renderScreen();

    expect(queryByTestId('trip-plan-summary')).toBeNull();
    expect(queryByTestId('trip-plan-route-approximate')).toBeNull();
    expect(queryByText(/минимум две точки/i)).toBeNull();
  });

  it('updates the header from the same live route tuple as RouteBuilder', async () => {
    mockTrip(
      makeTrip({
        routeGeometry: null,
        routeSummary: null,
        routingState: {
          provider: 'direct',
          isOptimal: false,
          fallbackReason: 'not_enough_points',
          warnings: [],
        },
      }),
    );
    const { getByTestId, queryByTestId } = await renderScreen();
    expect(queryByTestId('trip-plan-summary')).toBeNull();

    mockRouteBuilderDisplayState = {
      summary: {
        distanceKm: 24.3,
        durationMin: 31,
        elevationGainM: 0,
        stopsCount: 2,
        provider: 'preview',
      },
      routingState: {
        provider: 'preview',
        isOptimal: true,
        fallbackReason: null,
        warnings: [],
      },
      routablePointCount: 2,
    };
    await fireEvent.press(getByTestId('route-builder'));

    expect(getByTestId('trip-plan-summary')).toBeTruthy();
    expect(queryByTestId('trip-plan-route-approximate')).toBeNull();
  });

  // #2057: причину приблизительной линии показывает карта вкладки «Маршрут», под
  // плашкой шапки остаётся только ⚠. У прямой линии нет времени в пути: на trip 47
  // здесь стояло «2 429 км · 481 ч 57 мин» — дистанция по прямой / 1,4 м/с.
  it.each([false, true])(
    'flags a direct fallback route with ⚠ only and no travel time (mobile: %s)',
    async (isMobile) => {
      mockResponsive = { isMobile };
      mockTrip(
        makeTrip({
          routeGeometry: null,
          routeSummary: { distanceKm: 30, durationMin: 40, elevationGainM: 0, stopsCount: 1, provider: 'direct' },
          routingState: {
            provider: 'direct',
            isOptimal: false,
            fallbackReason: 'ors_http_404',
            warnings: ['ors_http_404'],
          },
        }),
      );
      const { getByTestId, queryByTestId, queryByText } = await renderScreen();

      const pill = getByTestId('trip-plan-summary');
      expect(pill).toHaveTextContent('alert-triangle', { exact: false });
      expect(pill).toHaveTextContent('≈ 30 км по прямой · 1 остановка', { exact: false });
      expect(queryByText(/\d\s*(ч|мин)(?![а-яё])/)).toBeNull();
      expect(queryByTestId('trip-plan-route-approximate')).toBeNull();
      expect(queryByText(/Не получилось проложить|временно недоступен|приблизительно/)).toBeNull();
    },
  );

  it('shows metadata edit and delete controls to the owner', async () => {
    mockTrip(makeTrip({ isOwner: true }));
    const { getByTestId } = await renderScreen();

    expect(getByTestId('trip-plan-delete')).toBeTruthy();
    expect(getByTestId('trip-plan-edit')).toBeTruthy();
  });

  it('hides owner-only controls for a non-owner viewer', async () => {
    mockTrip(makeTrip({ isOwner: false }));
    const { queryByTestId, getByTestId } = await renderScreen();

    expect(queryByTestId('trip-plan-delete')).toBeNull();
    // A non-owner can still open the route + collaboration tabs.
    expect(getByTestId('route-builder')).toBeTruthy();
    await fireEvent.press(getByTestId('trip-plan-tab-people'));
    expect(getByTestId('trip-suggest-point-form')).toBeTruthy();
  });

  it('opens an enabled metadata editor from the edit deeplink', async () => {
    mockSearchParams = { id: '8001', edit: '1' };
    mockTrip(makeTrip({ isOwner: true }));
    const { getByTestId, queryByTestId } = await renderScreen();

    expect(getByTestId('trip-plan-edit-panel')).toBeTruthy();
    expect(queryByTestId('trip-plan-edit-blocker')).toBeNull();
    const saveButton = getByTestId('trip-plan-edit-save');
    expect(saveButton.props.accessibilityState?.disabled).toBe(false);
  });

  it('persists edited metadata and the uploaded planned-trip cover URL', async () => {
    mockTrip(makeTrip({ isOwner: true }));
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('trip-plan-edit'));
    await fireEvent.changeText(getByTestId('trip-plan-edit-title'), 'Обновлённый маршрут');
    await fireEvent.press(getByTestId('photo-upload'));
    await fireEvent.press(getByTestId('trip-plan-edit-save'));

    expect(mockUpdateTripMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: 8001,
        title: 'Обновлённый маршрут',
        coverUrl: 'https://metravel.by/media/planned-trip-cover.jpg',
      }),
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
  });

  it('keeps one description draft across modes and PATCHes only from the general Save', async () => {
    const longDescription = 'Подробная инструкция для участников. '.repeat(60);
    mockTrip(makeTrip({ isOwner: true, description: 'Серверное описание' }));
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('trip-plan-edit'));
    await fireEvent.changeText(getByTestId('trip-plan-edit-description'), longDescription);
    await fireEvent.press(getByTestId('trip-plan-description-open-fullscreen'));
    expect(getByTestId('trip-plan-description-fullscreen-input').props.value).toBe(
      longDescription,
    );

    await fireEvent.press(getByTestId('trip-plan-description-done'));
    expect(getByTestId('trip-plan-edit-description').props.value).toBe(longDescription);
    expect(mockUpdateTripMutate).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('trip-plan-edit-save'));
    expect(mockUpdateTripMutate).toHaveBeenCalledTimes(1);
    expect(mockUpdateTripMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: 8001,
        description: longDescription.trim(),
      }),
      expect.any(Object),
    );
  });

  it('keeps the description after a PATCH error and restores server data on Cancel', async () => {
    mockTrip(makeTrip({ isOwner: true, description: 'Серверное описание' }));
    const { getByTestId, queryByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('trip-plan-edit'));
    await fireEvent.changeText(getByTestId('trip-plan-edit-description'), 'Черновик после ошибки');
    await fireEvent.press(getByTestId('trip-plan-edit-save'));

    const mutationOptions = mockUpdateTripMutate.mock.calls[0][1] as {
      onError: () => void;
    };
    await act(() => mutationOptions.onError());
    expect(getByTestId('trip-plan-edit-error')).toBeTruthy();
    expect(getByTestId('trip-plan-edit-description').props.value).toBe(
      'Черновик после ошибки',
    );

    await fireEvent.press(getByTestId('trip-plan-edit-cancel'));
    expect(queryByTestId('trip-plan-edit-panel')).toBeNull();
    await fireEvent.press(getByTestId('trip-plan-edit'));
    expect(getByTestId('trip-plan-edit-description').props.value).toBe(
      'Серверное описание',
    );
  });

  it('keeps an untouched metadata transport aligned with a route-builder update', async () => {
    mockTrip(makeTrip({ isOwner: true, transport: 'car' }));
    const { getByTestId, rerender } = await render(<PlannedTripScreen />);

    await fireEvent.press(getByTestId('trip-plan-edit'));
    mockTrip(makeTrip({ isOwner: true, transport: 'bike' }));
    await rerender(<PlannedTripScreen />);
    await fireEvent.press(getByTestId('trip-plan-edit-save'));

    expect(mockUpdateTripMutate).toHaveBeenCalledWith(
      expect.objectContaining({ transport: 'bike' }),
      expect.any(Object),
    );
  });

  it('keeps save and close disabled until the cover upload finishes', async () => {
    mockTrip(makeTrip({ isOwner: true }));
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('trip-plan-edit'));
    await fireEvent.press(getByTestId('photo-upload-start'));

    expect(getByTestId('trip-plan-edit-save').props.accessibilityState?.disabled).toBe(true);
    expect(getByTestId('trip-plan-edit-cancel').props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(getByTestId('trip-plan-edit-save'));
    expect(mockUpdateTripMutate).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('photo-upload-finish'));
    expect(getByTestId('trip-plan-edit-save').props.accessibilityState?.disabled).toBe(false);
    expect(getByTestId('trip-plan-edit-cancel').props.accessibilityState?.disabled).toBe(false);
  });

  it('uses the app date picker for native edit and keeps the API date in YYYY-MM-DD', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    mockSearchParams = { id: '8001', edit: '1' };
    mockTrip(makeTrip({ isOwner: true, startDate: '2026-08-15T08:00:00Z' }));
    const { getByTestId, queryByTestId } = await renderScreen();

    const trigger = getByTestId('trip-plan-edit-start-date');
    expect(trigger.props.accessibilityRole).toBe('button');
    expect(trigger.props.onChangeText).toBeUndefined();
    expect(getByTestId('trip-plan-edit-start-date-value').props.children).toBe(
      '15 августа 2026 г.',
    );

    await fireEvent.press(trigger);
    expect(getByTestId('trip-plan-edit-date-picker')).toBeTruthy();
    await fireEvent.press(getByTestId('mini-calendar-day-2026-08-20'));
    expect(queryByTestId('trip-plan-edit-date-picker')).toBeNull();
    expect(getByTestId('trip-plan-edit-start-date-value').props.children).toBe(
      '20 августа 2026 г.',
    );

    await fireEvent.press(getByTestId('trip-plan-edit-start-date'));
    await fireEvent.press(getByTestId('trip-plan-edit-start-date-cancel'));
    expect(queryByTestId('trip-plan-edit-date-picker')).toBeNull();
    expect(getByTestId('trip-plan-edit-start-date-value').props.children).toBe(
      '20 августа 2026 г.',
    );

    await fireEvent.press(getByTestId('trip-plan-edit-save'));
    expect(mockUpdateTripMutate).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: '2026-08-20' }),
      expect.any(Object),
    );
  });

  // #1838: до правки шапка знала только старт, и поездка 15–20 августа
  // выглядела однодневной, а сохранение конца молча терялось.
  it('shows the trip end in the header as a range', async () => {
    mockTrip(makeTrip({ endDate: '2026-08-20' }));
    const { getByText } = await renderScreen();

    expect(getByText(/15 августа 2026 г\., 08:00 — 20 августа 2026 г\./)).toBeTruthy();
  });

  it('keeps a single date in the header when the trip has no end', async () => {
    mockTrip(makeTrip());
    const { getByText, queryByText } = await renderScreen();

    expect(getByText(/15 августа 2026 г\., 08:00/)).toBeTruthy();
    expect(queryByText(/—/)).toBeNull();
  });

  it('edits and clears the trip end on native', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    mockSearchParams = { id: '8001', edit: '1' };
    mockTrip(makeTrip({ isOwner: true, endDate: null }));
    const { getByTestId, queryByTestId } = await renderScreen();

    expect(getByTestId('trip-plan-edit-end-date-value').props.children).toBe('Не задано');
    expect(queryByTestId('trip-plan-edit-end-date-clear')).toBeNull();

    await fireEvent.press(getByTestId('trip-plan-edit-end-date'));
    await fireEvent.press(getByTestId('mini-calendar-day-2026-08-20'));
    expect(getByTestId('trip-plan-edit-end-date-value').props.children).toBe(
      '20 августа 2026 г.',
    );

    await fireEvent.press(getByTestId('trip-plan-edit-save'));
    expect(mockUpdateTripMutate).toHaveBeenCalledWith(
      expect.objectContaining({ endDate: '2026-08-20' }),
      expect.any(Object),
    );

    // Убрать конец — это отправить null, а не «не менять поле».
    await fireEvent.press(getByTestId('trip-plan-edit-end-date-clear'));
    await fireEvent.press(getByTestId('trip-plan-edit-save'));
    expect(mockUpdateTripMutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ endDate: null }),
      expect.any(Object),
    );
  });

  it('clears the end date with an explicit control on web', async () => {
    // По умолчанию сьют идёт под `ios`; веб-ветку надо назвать явно, иначе
    // проверялась бы native-кнопка, которая уже покрыта выше.
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' });
    mockSearchParams = { id: '8001', edit: '1' };
    mockTrip(makeTrip({ isOwner: true, endDate: '2026-08-20' }));
    const { getByTestId, queryByTestId, container } = await renderScreen();

    await fireEvent.press(getByTestId('trip-plan-edit-end-date-clear'));

    const endDateInputs = container.queryAll((node) => node.props['data-testid'] === 'trip-plan-edit-end-date');
    expect(endDateInputs).toHaveLength(1);
    expect(endDateInputs[0].props.value).toBe('');
    expect(queryByTestId('trip-plan-edit-end-date-clear')).toBeNull();

    await fireEvent.press(getByTestId('trip-plan-edit-save'));
    expect(mockUpdateTripMutate).toHaveBeenCalledWith(
      expect.objectContaining({ endDate: null }),
      expect.any(Object),
    );
  });

  it('refuses to save an end earlier than the start', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    mockSearchParams = { id: '8001', edit: '1' };
    // Календарь в этом файле замокан одним днём 2026-08-20, поэтому «раньше
    // старта» задаётся стартом позже него, а не другим днём в пикере.
    mockTrip(makeTrip({ isOwner: true, startDate: '2026-08-25', endDate: null }));
    const { getByTestId, getByText } = await renderScreen();

    await fireEvent.press(getByTestId('trip-plan-edit-end-date'));
    await fireEvent.press(getByTestId('mini-calendar-day-2026-08-20'));
    await fireEvent.press(getByTestId('trip-plan-edit-save'));

    expect(getByText('Окончание раньше начала')).toBeTruthy();
    expect(mockUpdateTripMutate).not.toHaveBeenCalled();
  });

  it('navigates the workspace tabs between route, people, export and more', async () => {
    mockTrip(makeTrip({ status: 'completed' }));
    const { getByTestId, queryByTestId } = await renderScreen();

    // Default tab = route.
    expect(getByTestId('trip-plan-panel-route')).toBeTruthy();

    await fireEvent.press(getByTestId('trip-plan-tab-people'));
    expect(getByTestId('trip-plan-panel-people')).toBeTruthy();
    expect(getByTestId('trip-invite-panel')).toBeTruthy();

    await fireEvent.press(getByTestId('trip-plan-tab-export'));
    expect(getByTestId('trip-plan-route-export-section')).toBeTruthy();

    await fireEvent.press(getByTestId('trip-plan-tab-more'));
    expect(getByTestId('trip-report-form')).toBeTruthy();
    // Rating panel only appears for completed trips.
    expect(getByTestId('trip-rating-panel')).toBeTruthy();
    // Route panel is unmounted when another tab is active.
    expect(queryByTestId('trip-plan-panel-route')).toBeNull();
  });

  it.each(['people', 'export', 'more', 'invalid'])('restores planner section %s after web re-entry and ignores invalid values', async (section) => {
    const originalUrl = window.location.href;
    const originalState = window.history.state;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    try {
      window.history.replaceState(originalState, '', `/trips/plan/8001?section=${section}&utm_source=qa#route`);
      mockTrip(makeTrip());
      const screen = await renderScreen();
      const expected = section === 'invalid' ? 'route' : section;
      expect(screen.getByTestId(`trip-plan-tab-${expected}`).props.accessibilityState?.selected).toBe(true);
      await fireEvent.press(screen.getByTestId('trip-plan-tab-export'));
      expect(new URL(window.location.href).searchParams.get('section')).toBe('export');
      expect(new URL(window.location.href).searchParams.get('utm_source')).toBe('qa');
      expect(window.location.hash).toBe('#route');
      await screen.unmount();
      const reopened = await renderScreen();
      expect(reopened.getByTestId('trip-plan-tab-export').props.accessibilityState?.selected).toBe(true);
      await act(async () => {
        window.history.replaceState(originalState, '', '/trips/plan/8001');
        window.dispatchEvent(new window.Event('popstate'));
      });
      expect(reopened.getByTestId('trip-plan-tab-route').props.accessibilityState?.selected).toBe(true);
      await reopened.unmount();
    } finally {
      window.history.replaceState(originalState, '', originalUrl);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
    }
  });

  it('#2059 widens only the route workspace to 1 200 px on desktop ≥ 1280', async () => {
    mockTrip(makeTrip());
    const narrow = await renderScreen();
    expect(StyleSheet.flatten(narrow.getByTestId('trip-plan-panel-route').props.style).width).toBeUndefined();
    await narrow.unmount();

    mockResponsive = { isMobile: false, isDesktop: true };
    const wide = await renderScreen();
    expect(StyleSheet.flatten(wide.getByTestId('trip-plan-panel-route').props.style)).toMatchObject({
      width: 1200,
      maxWidth: 1200,
      alignSelf: 'center',
    });
    // Шапка и вкладки остаются в колонке экрана (860): своей ширины у них нет.
    expect(StyleSheet.flatten(wide.getByTestId('trip-plan-tabs').props.style).width).toBeUndefined();
  });

  it('renders a freshly created empty trip without crashing (regression for #884)', async () => {
    // Shape of a just-created planned trip: empty participants/route, null
    // summary/geometry/routing, transport defaulted. Must not blank out.
    mockTrip(
      makeTrip({
        route: [],
        routeGeometry: null,
        routeSummary: null,
        routingState: null,
        participants: [],
      }),
    );
    const { getByTestId } = await renderScreen();

    expect(getByTestId('trip-plan-summary')).toBeTruthy();
    expect(getByTestId('trip-plan-tabs')).toBeTruthy();
    expect(getByTestId('trip-plan-panel-route')).toBeTruthy();
    // People tab renders with an empty participant list, no throw.
    await fireEvent.press(getByTestId('trip-plan-tab-people'));
    expect(getByTestId('trip-plan-panel-people')).toBeTruthy();
  });

  it('renders a compact mobile header with an icon-only inactive tab', async () => {
    mockResponsive = { isMobile: true };
    mockTrip(makeTrip());
    const { getByTestId } = await renderScreen();

    // Tabs and summary are present on mobile too.
    expect(getByTestId('trip-plan-tabs')).toBeTruthy();
    expect(getByTestId('trip-plan-summary')).toBeTruthy();
    expect(getByTestId('trip-plan-tab-people')).toBeTruthy();
  });

  // #1844: обрезку описания заводит именно компактная шапка (`compactHeader`),
  // поэтому проводка «обрезали → дали кнопку разворота» проверяется на экране, а
  // не только в самом `TripPlanCollapsibleText` с пропами из теста.
  it('gives the description a toggle under the compact mobile route header', async () => {
    mockResponsive = { isMobile: true };
    mockTrip(makeTrip({ description: LOGISTICS_DESCRIPTION }));
    const { getByTestId } = await renderScreen();

    expect(getByTestId('trip-plan-description').props.numberOfLines).toBe(2);
    expect(getByTestId('trip-plan-description-toggle')).toBeTruthy();
  });

  it('leaves the desktop description unclamped and without a toggle', async () => {
    mockTrip(makeTrip({ description: LOGISTICS_DESCRIPTION }));
    const { getByTestId, queryByTestId } = await renderScreen();

    expect(getByTestId('trip-plan-description').props.numberOfLines).toBeUndefined();
    expect(queryByTestId('trip-plan-description-toggle')).toBeNull();
  });

  it('keeps the toggle off the other mobile tabs, where the header is full', async () => {
    mockResponsive = { isMobile: true };
    mockTrip(makeTrip({ description: LOGISTICS_DESCRIPTION }));
    const { getByTestId, queryByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('trip-plan-tab-people'));

    expect(getByTestId('trip-plan-description').props.numberOfLines).toBeUndefined();
    expect(queryByTestId('trip-plan-description-toggle')).toBeNull();
  });

  // #2060: desktop не имел предела строк вовсе — 6 274-знаковое описание
  // уводило вкладки и конструктор маршрута на 2 116 px вниз.
  it('clamps a long description to 8 lines on desktop and offers a toggle', async () => {
    mockResponsive = { isMobile: false, width: 1440 };
    mockTrip(makeTrip({ description: LONG_DESKTOP_DESCRIPTION }));
    const { getByTestId, getByText, queryByText } = await renderScreen();

    expect(getByTestId('trip-plan-description').props.numberOfLines).toBe(8);
    expect(getByText(i18nT('tripsStatic:plan.description.expand'))).toBeTruthy();

    await fireEvent.press(getByTestId('trip-plan-description-toggle'));

    expect(getByTestId('trip-plan-description').props.numberOfLines).toBeUndefined();
    expect(getByText(i18nT('tripsStatic:plan.description.collapse'))).toBeTruthy();
    expect(queryByText(i18nT('tripsStatic:plan.description.expand'))).toBeNull();
  });

  it('measures desktop capacity by the 860px column: a paragraph that fits 8 lines there has no toggle', async () => {
    // 800 знаков одним абзацем: 8 строк по 114 знаков в колонке 860px, но 17 —
    // по эталонным 390dp, если бы ширина колонки в оценку не дошла.
    mockResponsive = { isMobile: false, width: 1440 };
    mockTrip(makeTrip({ description: 'а'.repeat(800) }));
    const { getByTestId, queryByTestId } = await renderScreen();

    expect(getByTestId('trip-plan-description').props.numberOfLines).toBeUndefined();
    expect(queryByTestId('trip-plan-description-toggle')).toBeNull();
  });
});
