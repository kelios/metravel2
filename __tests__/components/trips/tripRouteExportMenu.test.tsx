import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

import type { PlannedTrip, TripRouteElevation } from '@/api/plannedTrips';
import type { UseMapRoutingResult } from '@/components/map-core/useMapRouting';
import TripRouteExportMenu, {
  buildTripRouteExportInput,
  shouldRenderTripRouteExportMenu,
} from '@/components/trips/planning/TripRouteExportMenu';

const mockSaveRouteExportFile = jest.fn();
const mockDownloadDay = jest.fn((..._args: unknown[]) => true);
const mockOpenExternalUrl = jest.fn();
const mockUsePlannedTripRouteFiles = jest.fn();
const mockDownloadOriginal = jest.fn();
const mockRepairEngine: {
  mounts: Array<{ points: Array<[number, number]>; transportMode: string }>;
  onResult: ((result: UseMapRoutingResult) => void) | null;
} = { mounts: [], onResult: null };
const mockMissingElevationGeometry: TripRouteElevation = {
  status: 'ready',
  provider: 'ors',
  ascentM: 25,
  descentM: 20,
  preview: null,
  geometry: null,
  calculatedAt: '2026-07-01T10:05:00Z',
};
const mockUseTripRouteElevation = jest.fn(() => ({
  data: mockMissingElevationGeometry,
  isFetching: false,
}));

jest.mock('@/utils/routeExport', () => {
  const actual = jest.requireActual('@/utils/routeExport');
  return {
    ...actual,
    saveRouteExportFile: (...args: unknown[]) => mockSaveRouteExportFile(...args),
    downloadTextFileWeb: (...args: unknown[]) => mockDownloadDay(...args),
  };
});

jest.mock('@/utils/externalLinks', () => ({
  openExternalUrl: (...args: unknown[]) => mockOpenExternalUrl(...args),
}));

jest.mock('@/utils/tripAnalytics', () => ({
  trackRouteExported: jest.fn(),
}));

jest.mock('@/hooks/usePlannedTripRouteFile', () => ({
  usePlannedTripRouteFiles: (...args: unknown[]) => mockUsePlannedTripRouteFiles(...args),
}));

jest.mock('@/utils/travelRouteDownload', () => ({
  ...jest.requireActual('@/utils/travelRouteDownload'),
  downloadPlannedTripRouteFile: (...args: unknown[]) => mockDownloadOriginal(...args),
}));

jest.mock('@/hooks/usePlannedTripsApi', () => ({
  useTripRouteElevation: (...args: unknown[]) => mockUseTripRouteElevation(...args),
}));

jest.mock('@/components/trips/planning/TripRoutePreviewEngine', () => {
  const ReactLocal = require('react');
  return function TripRoutePreviewEngine(props: {
    points: Array<[number, number]>;
    transportMode: string;
    onResult: (result: UseMapRoutingResult) => void;
  }) {
    const { View } = require('react-native');
    mockRepairEngine.onResult = props.onResult;
    ReactLocal.useEffect(() => {
      mockRepairEngine.mounts.push({
        points: props.points,
        transportMode: props.transportMode,
      });
    }, [props.points, props.transportMode]);
    return <View testID="trip-route-preview-engine" />;
  };
});

jest.mock('@/components/ui/Button', () => {
  return function Button({
    label,
    accessibilityLabel,
    onPress,
    disabled,
    loading,
    testID,
  }: {
    label: string;
    accessibilityLabel?: string;
    onPress?: () => void;
    disabled?: boolean;
    loading?: boolean;
    testID?: string;
  }) {
    const { Pressable, Text } = require('react-native');
    return (
      <Pressable
        testID={testID}
        // Видимая подпись и доступное имя различаются в compact-ряду (#1414):
        // мок обязан различать их так же, иначе тест доказывает только `label`.
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: Boolean(disabled || loading) }}
        disabled={disabled || loading}
        onPress={onPress}
      >
        <Text>{label}</Text>
      </Pressable>
    );
  };
});

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    danger: 'red',
    text: 'black',
    textMuted: 'gray',
    warningDark: 'darkorange',
  }),
}));

const originalOS = Platform.OS;

const setPlatformOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    get: () => os,
  });
};

const trip: PlannedTrip = {
  id: 853,
  slug: '853',
  title: 'Маршрут Android',
  description: '',
  startDate: '2026-07-11',
  startTime: '08:00',
  transport: 'car',
  visibility: 'public',
  seatsTotal: 4,
  startPoint: null,
  status: 'planning',
  organizer: { id: 1, name: 'Организатор', avatarUrl: null },
  route: [
    { id: '1', type: 'place', name: 'Старт', coordinates: [27.56, 53.9] },
    { id: '2', type: 'place', name: 'Финиш', coordinates: [27.6, 53.91] },
  ],
  routeGeometry: null,
  routeSummary: null,
  routingState: null,
  participants: [],
  coverUrl: null,
  region: 'Минск',
  publishedToCommunity: false,
  report: null,
  isOwner: true,
  myRsvp: 'going',
  createdAt: '2026-07-01T10:00:00.000Z',
};

describe('TripRouteExportMenu', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSaveRouteExportFile.mockResolvedValue(true);
    mockOpenExternalUrl.mockResolvedValue(true);
    mockUsePlannedTripRouteFiles.mockReturnValue({ data: undefined });
    mockDownloadOriginal.mockResolvedValue(true);
    mockRepairEngine.mounts = [];
    mockRepairEngine.onResult = null;
  });

  afterEach(() => {
    setPlatformOS(originalOS);
  });

  it('exports only the selected numbered day from 17 days, with honest approximate track and date filename', async () => {
    setPlatformOS('web');
    const route = Array.from({length: 51}, (_, index) => ({
      id: String(index), type: 'custom' as const, name: `FixtureDay${Math.floor(index / 3) + 1}-${index % 3}`,
      coordinates: [20 + index / 100, 50] as [number, number], description: null, placeId: null,
      dayNumber: Math.floor(index / 3) + 1,
    }));
    const ui = await render(<TripRouteExportMenu trip={{...trip, route}}/>);
    expect(ui.getByTestId('trip-route-export-gpx')).toBeTruthy();
    expect(mockDownloadDay).not.toHaveBeenCalled();
    await fireEvent.press(ui.getByTestId('trip-day-export-7'));
    await fireEvent.press(ui.getByTestId('trip-day-download-gpx'));
    const file = mockDownloadDay.mock.calls[0][0] as { content: string; filename: string };
    expect(file.filename).toContain('7-2026-07-17');
    expect(file.content).toContain('FixtureDay7-0');
    expect(file.content).toContain('Приблизительные отрезки');
    expect((file.content.match(/<wpt /g) ?? [])).toHaveLength(3);
    expect((file.content.match(/<trkpt /g) ?? [])).toHaveLength(3);
    expect(file.content).not.toContain('FixtureDay6-');
    expect(file.content).not.toContain('FixtureDay8-');
    expect(mockOpenExternalUrl).not.toHaveBeenCalled();
    expect(ui.getByTestId('trip-route-export-gpx')).toBeTruthy();
  });

  it('reports the omitted stops in the actual trip menu before external handoff (#4824)', async () => {
    setPlatformOS('web');
    const many: PlannedTrip = { ...trip, route: Array.from({ length: 15 }, (_, i) => ({ id: String(i + 1), type: 'place', name: `Stop ${i}`, coordinates: [23 + i / 100, 52] })) };
    const ui = await render(<TripRouteExportMenu trip={many} />);
    expect(ui.getByText('Google Maps · ссылка пропускает остановки: 4')).toBeTruthy();
    expect(ui.getByText('Apple Maps · ссылка пропускает остановки: 13')).toBeTruthy();
    expect(ui.getByText('Навигатор может пропустить и другие остановки, особенно в мобильном браузере.')).toBeTruthy();
    expect(ui.getByText('Чтобы сохранить все остановки, выберите GPX выше.')).toBeTruthy();
    expect(mockOpenExternalUrl).not.toHaveBeenCalled();
    await fireEvent.press(ui.getByTestId('trip-route-export-apple'));
    const params = new URL(mockOpenExternalUrl.mock.calls[0][0]).searchParams;
    expect(params.get('saddr')).toBe('52,23');
    expect(params.get('daddr')).toBe('52,23.14');
  });

  it('keeps supported export and navigator actions visible on Android', async () => {
    setPlatformOS('android');

    const { getByTestId, getByText, getByLabelText } = await render(<TripRouteExportMenu trip={trip} />);

    expect(shouldRenderTripRouteExportMenu('android')).toBe(true);
    expect(getByTestId('trip-route-export')).toBeTruthy();
    expect(getByText('Открыть в навигаторе')).toBeTruthy();
    expect(getByText('Google Maps')).toBeTruthy();
    expect(getByText('Apple Maps')).toBeTruthy();
    expect(getByText('Garmin Connect')).toBeTruthy();
    // #1414: на телефоне у трёх кнопок экспорта одна и та же иконка `download`,
    // поэтому формат файла остаётся видимым текстом, а полное название действия
    // — доступным именем кнопки.
    expect(getByText('GPX')).toBeTruthy();
    expect(getByText('KML')).toBeTruthy();
    expect(getByLabelText('Поделиться GPX')).toBeTruthy();
    expect(getByLabelText('Поделиться KML')).toBeTruthy();
    expect(getByTestId('trip-route-export-native-import-hint')).toBeTruthy();
  });

  it('keeps the route export menu available outside Android', async () => {
    setPlatformOS('web');

    const { getByTestId, getByText } = await render(<TripRouteExportMenu trip={trip} />);

    expect(shouldRenderTripRouteExportMenu('web')).toBe(true);
    expect(shouldRenderTripRouteExportMenu('ios')).toBe(true);
    expect(getByTestId('trip-route-export')).toBeTruthy();
    expect(getByText('Открыть в навигаторе')).toBeTruthy();
    expect(getByText('Google Maps')).toBeTruthy();
    expect(getByText('Apple Maps')).toBeTruthy();
    expect(getByText('Garmin Connect')).toBeTruthy();
    expect(getByText('Скачать GPX')).toBeTruthy();
  });

  it('does not fetch a second geometry source for an already routed export', async () => {
    setPlatformOS('web');
    const routedTrip: PlannedTrip = {
      ...trip,
      routeGeometry: [
        [27.56, 53.9],
        [27.58, 53.905],
        [27.6, 53.91],
      ],
      routingState: {
        provider: 'ors',
        isOptimal: true,
        fallbackReason: null,
        warnings: [],
      },
    };

    await render(<TripRouteExportMenu trip={routedTrip} />);

    expect(mockUseTripRouteElevation).toHaveBeenCalledWith(trip.id, { enabled: false });
  });

  // #2069: оригиналов у поездки ноль или несколько. Вкладка «Экспорт» даёт
  // скачать каждый — карточкой с именем и размером, той же, что во вкладке
  // «Маршрут», но без удаления; раньше здесь скачивался только первый файл.
  it('offers every saved original for download in the Export tab, each by its own routeId', async () => {
    setPlatformOS('web');
    const loopsFile = {
      id: 4,
      original_name: 'Mullerthal_Trail_Routes_1-3.kml',
      ext: 'kml',
      size: 185548,
      created_at: '2026-09-20T08:00:00Z',
      updated_at: '2026-09-20T08:00:00Z',
    };
    const daysFile = {
      id: 11,
      original_name: 'Mullerthal_Trail_po_dnyam.gpx',
      ext: 'gpx',
      size: 412000,
      created_at: '2026-09-23T08:00:00Z',
      updated_at: '2026-09-23T08:00:00Z',
    };
    mockUsePlannedTripRouteFiles.mockReturnValue({ data: [loopsFile, daysFile] });

    const { getByTestId, getAllByTestId, queryByTestId } = await render(
      <TripRouteExportMenu trip={trip} />,
    );

    expect(getByTestId('trip-route-export-gpx')).toBeTruthy();
    expect(getByTestId('trip-route-export-kml')).toBeTruthy();
    const block = within(getByTestId('trip-route-original-download-block'));
    const cards = getAllByTestId('trip-route-export-stored-original').map((card) => within(card));
    expect(cards).toHaveLength(2);
    expect(cards[0].getByText('Mullerthal_Trail_Routes_1-3.kml')).toBeTruthy();
    expect(cards[1].getByText('Mullerthal_Trail_po_dnyam.gpx')).toBeTruthy();
    expect(block.getAllByLabelText('Скачать оригинал')).toHaveLength(2);
    // Вкладка «Экспорт» оригиналы только скачивает.
    expect(queryByTestId('trip-route-export-remove-original')).toBeNull();

    await fireEvent.press(cards[1].getByTestId('trip-route-export-download-original'));
    await waitFor(() => expect(mockDownloadOriginal).toHaveBeenCalledTimes(1));
    expect(mockDownloadOriginal).toHaveBeenCalledWith(trip.id, daysFile);
  });

  it('shows a failed original download in the Export tab', async () => {
    setPlatformOS('web');
    mockUsePlannedTripRouteFiles.mockReturnValue({
      data: [{
        id: 42,
        original_name: 'tatry.gpx',
        ext: 'gpx',
        size: 1024,
        created_at: '2026-08-22T10:00:00Z',
        updated_at: '2026-08-22T10:00:00Z',
      }],
    });
    mockDownloadOriginal.mockResolvedValueOnce(false);
    const { findByTestId, getByTestId } = await render(<TripRouteExportMenu trip={trip} />);

    await fireEvent.press(getByTestId('trip-route-export-download-original'));

    const error = await findByTestId('trip-route-export-original-download-error');
    expect(
      within(getByTestId('trip-route-export-stored-original')).getByTestId(
        'trip-route-export-original-download-error',
      ),
    ).toBe(error);
  });

  it('never exposes a cached owner-only original to a non-owner', async () => {
    setPlatformOS('web');
    mockUsePlannedTripRouteFiles.mockReturnValue({
      data: [{
        id: 42,
        original_name: 'private-track.gpx',
        ext: 'gpx',
        size: 1024,
        created_at: '2026-08-22T10:00:00Z',
        updated_at: '2026-08-22T10:00:00Z',
      }],
    });

    const { queryByTestId } = await render(
      <TripRouteExportMenu trip={{ ...trip, isOwner: false }} />,
    );

    expect(mockUsePlannedTripRouteFiles).toHaveBeenCalledWith(trip.id, { enabled: false });
    expect(queryByTestId('trip-route-original-download-block')).toBeNull();
  });

  it('creates and shares a real GPX before opening Garmin import on Android', async () => {
    setPlatformOS('android');
    const { getByTestId } = await render(<TripRouteExportMenu trip={trip} />);

    await fireEvent.press(getByTestId('trip-route-export-garmin'));

    await waitFor(() => expect(mockSaveRouteExportFile).toHaveBeenCalledTimes(1));
    expect(mockSaveRouteExportFile.mock.calls[0][0]).toEqual(
      expect.objectContaining({ filename: expect.stringMatching(/\.gpx$/) }),
    );
    expect(mockOpenExternalUrl).toHaveBeenCalledWith(
      'https://connect.garmin.com/modern/import-data',
    );
    expect(mockSaveRouteExportFile.mock.invocationCallOrder[0]).toBeLessThan(
      mockOpenExternalUrl.mock.invocationCallOrder[0],
    );
  });

  it('does not open Komoot import when native GPX handoff fails', async () => {
    setPlatformOS('android');
    mockSaveRouteExportFile.mockResolvedValue(false);
    const { findByTestId, getByTestId } = await render(<TripRouteExportMenu trip={trip} />);

    await fireEvent.press(getByTestId('trip-route-export-komoot'));

    expect(await findByTestId('trip-route-export-error')).toBeTruthy();
    expect(mockOpenExternalUrl).not.toHaveBeenCalled();
  });

  it('builds GPX/KML input from routed geometry while keeping waypoints', () => {
    const routedTrip: PlannedTrip = {
      ...trip,
      routeGeometry: [
        [27.56, 53.9],
        [27.1, 53.55],
        [26.69, 53.22],
      ],
      routingState: { provider: 'ors', isOptimal: true, fallbackReason: null, warnings: [] },
    };

    const input = buildTripRouteExportInput(routedTrip);

    expect(input.track).toEqual(routedTrip.routeGeometry);
    expect(input.waypoints).toHaveLength(2);
  });

  it('labels direct fallback exports as approximate', async () => {
    const directTrip: PlannedTrip = {
      ...trip,
      routingState: {
        provider: 'direct',
        isOptimal: false,
        fallbackReason: 'ors_http_404',
        warnings: [],
      },
    };

    const { getByTestId } = await render(<TripRouteExportMenu trip={directTrip} />);
    const input = buildTripRouteExportInput(directTrip);

    // #2057: вкладка «Экспорт» карты не показывает, поэтому причина здесь своя —
    // и по коду: HTTP 404 значит «дороги нет», а не «сервис недоступен».
    expect(getByTestId('trip-route-export-approximate')).toHaveTextContent(
      'Не получилось проложить маршрут на машине между всеми точками — часть отрезков показана по прямой. Так бывает на перелётах и переездах.',
    );
    expect(input.description).toContain('приблизительный');
  });

  it('repairs healthy metadata without geometry before offering a routed export', async () => {
    setPlatformOS('web');
    const inconsistentTrip: PlannedTrip = {
      ...trip,
      routingState: {
        provider: 'ors',
        isOptimal: true,
        fallbackReason: null,
        warnings: [],
      },
    };
    const { getByTestId, queryByTestId } = await render(
      <TripRouteExportMenu trip={inconsistentTrip} />,
    );

    expect(mockUseTripRouteElevation).toHaveBeenCalledWith(trip.id, { enabled: true });
    expect(getByTestId('trip-route-preview-engine')).toBeTruthy();
    expect(mockRepairEngine.mounts).toEqual([
      {
        points: [
          [27.56, 53.9],
          [27.6, 53.91],
        ],
        transportMode: 'car',
      },
    ]);
    expect(getByTestId('trip-route-export-approximate')).toBeTruthy();

    const denseGeometry: Array<[number, number]> = [
      [27.56, 53.9],
      [27.575, 53.905],
      [27.59, 53.908],
      [27.6, 53.91],
    ];
    await act(() => {
      mockRepairEngine.onResult?.({
        loading: false,
        error: null,
        distance: 5_200,
        duration: 640,
        coords: denseGeometry,
        elevationGain: 0,
        elevationLoss: 0,
        elevationSamples: null,
      });
    });

    expect(queryByTestId('trip-route-export-approximate')).toBeNull();

    await fireEvent.press(getByTestId('trip-route-export-garmin'));
    await waitFor(() => expect(mockSaveRouteExportFile).toHaveBeenCalledTimes(1));
    const exported = mockSaveRouteExportFile.mock.calls[0][0] as { content: string };
    expect((exported.content.match(/<trkpt/g) ?? [])).toHaveLength(denseGeometry.length);
  });
});
