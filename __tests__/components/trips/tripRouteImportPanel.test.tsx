import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import type { RoutePoint } from '@/api/plannedTrips';
import TripRouteImportPanel from '@/components/trips/planning/TripRouteImportPanel';
import { i18n } from '@/i18n';
import { TRIP_ROUTE_IMPORT_MAX_BYTES } from '@/components/trips/planning/tripRouteImport';
import {
  EMPTY_GPX,
  GPX_MULTIPLE_ROUTES,
  GPX_SINGLE_WITH_WAYPOINTS,
  MALFORMED_GPX,
} from '@/__tests__/fixtures/tripRouteImportFixtures';

let mockPickerProps: Record<string, any> = {};
let mockMapProps: Record<string, any> = {};

jest.mock('@expo/vector-icons/Feather', () => () => null);
const mockReleaseUpload = jest.fn();
jest.mock('@/components/trips/planning/TripRouteFilePicker', () => {
  function MockTripRouteFilePicker(props: Record<string, unknown>) {
    const { Pressable, Text } = require('react-native');
    mockPickerProps = props;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.label as string}
        accessibilityState={{ disabled: Boolean(props.disabled), busy: Boolean(props.loading) }}
        testID="trip-route-import-picker"
      >
        <Text>{props.label as string}</Text>
      </Pressable>
    );
  }
  return {
    __esModule: true,
    default: MockTripRouteFilePicker,
    // #1496: панель освобождает кэш-копию выбранного файла через этот экспорт.
    releasePickedTripRouteUpload: (upload: unknown) => mockReleaseUpload(upload),
  };
});
// Exercise the web import boundary. tripRouteImportPanelOriginal covers the native adapter.
jest.mock('@/components/trips/planning/TripRouteImportMap', () =>
  jest.requireActual('@/components/trips/planning/TripRouteImportMap.web'),
);
jest.mock('@/components/MapPage/TravelMap', () => ({
  TravelMap: (props: Record<string, unknown>) => {
    const { Text, View } = require('react-native');
    mockMapProps = props;
    const routeLines = props.routeLines as Array<{ coords: unknown[] }>;
    return (
      <View testID="trip-route-import-map">
        <Text testID="trip-route-import-map-lines">{String(routeLines.length)}</Text>
      </View>
    );
  },
}));

const currentRoute: RoutePoint[] = [
  {
    id: 'current-a',
    type: 'custom',
    name: 'Current start',
    description: null,
    coordinates: [27.5, 53.9],
    placeId: null,
  },
  {
    id: 'current-b',
    type: 'custom',
    name: 'Current finish',
    description: null,
    coordinates: [27.7, 54.1],
    placeId: null,
  },
];

// #1496: пикер отдаёт вместе с текстом сам выбранный файл — он уходит на бэкенд
// как оригинал маршрута.
const file = (name: string, text: string, size = text.length) => ({
  name,
  text,
  size,
  upload: { kind: 'web' as const, file: { name } as unknown as File },
});

describe('TripRouteImportPanel', () => {
  beforeEach(() => {
    mockPickerProps = {};
    mockMapProps = {};
    mockReleaseUpload.mockClear();
  });

  it('shows a two-line preview, localized statistics, names, and explicit actions', async () => {
    const onApply = jest.fn();
    const screen = await render(
      <TripRouteImportPanel
        route={currentRoute}
        routeGeometry={[[27.5, 53.9], [27.6, 54], [27.7, 54.1]]}
        onApply={onApply}
      />,
    );

    expect(screen.getByTestId('trip-route-import-picker').props.accessibilityLabel).toBe(
      'Загрузить трек (GPX/KML)',
    );
    expect(screen.queryByTestId('trip-route-import-map')).toBeNull();
    await act(() => mockPickerProps.onPicked(file('weekend.gpx', GPX_SINGLE_WITH_WAYPOINTS)));

    expect(screen.getByText('Предпросмотр импорта')).toBeTruthy();
    expect(screen.getByText('Точек: 3')).toBeTruthy();
    expect(screen.getByText(/Расстояние:/)).toBeTruthy();
    expect(screen.getByText('Start camp')).toBeTruthy();
    expect(screen.getByText('Viewpoint')).toBeTruthy();
    expect(screen.getByText('Текущий маршрут')).toBeTruthy();
    expect(screen.getByText('Загруженный трек')).toBeTruthy();
    expect(screen.getByTestId('trip-route-import-map-lines').props.children).toBe('2');
    expect(mockMapProps.showRouteLine).toBe(true);
    expect(mockMapProps.routeLines[0].coords).toEqual([
      [53.9, 27.5],
      [54, 27.6],
      [54.1, 27.7],
    ]);
    expect(mockMapProps.routeLines[1].coords[0]).toEqual([52.1, 23.7]);
    expect(screen.getByTestId('trip-route-import-replace').props.accessibilityLabel).toBe(
      'Заменить маршрут',
    );
    expect(screen.getByTestId('trip-route-import-append').props.accessibilityLabel).toBe(
      'Добавить к маршруту',
    );
    expect(onApply).not.toHaveBeenCalled();
  });

  // #1789/#2053: на любой ширине импорт подписан полной фразой, и её перевод
  // обязан следовать за сменой языка без перемонтирования панели.
  it('passes the translated import label and follows a locale change', async () => {
    await render(<TripRouteImportPanel route={currentRoute} onApply={jest.fn()} />);
    expect(mockPickerProps.label).toBe('Загрузить трек (GPX/KML)');
    expect(mockPickerProps.fill).toBe(true);

    try {
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(mockPickerProps.label).toBe('Load track (GPX/KML)');
    } finally {
      await act(async () => { await i18n.changeLanguage('ru'); });
    }
  });

  it('switches preview geometry and statistics without applying the draft', async () => {
    const onApply = jest.fn();
    const screen = await render(<TripRouteImportPanel route={currentRoute} onApply={onApply} />);
    await act(() => mockPickerProps.onPicked(file('multi.gpx', GPX_MULTIPLE_ROUTES)));

    expect(screen.getByText('Выберите маршрут из файла')).toBeTruthy();
    expect(screen.getByLabelText('Маршрут 1').props.accessibilityState.checked).toBe(true);
    expect(mockMapProps.routeLines[1].coords[0]).toEqual([52.1, 23.7]);

    await fireEvent.press(screen.getByLabelText('Маршрут 2'));

    expect(screen.getByLabelText('Маршрут 2').props.accessibilityState.checked).toBe(true);
    expect(mockMapProps.routeLines[1].coords[0]).toEqual([53.1, 24.7]);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('applies replace and append only after their explicit actions', async () => {
    const onReplace = jest.fn();
    const replaceScreen = await render(
      <TripRouteImportPanel route={currentRoute} onApply={onReplace} />,
    );
    await act(() => mockPickerProps.onPicked(file('replace.gpx', GPX_SINGLE_WITH_WAYPOINTS)));
    expect(onReplace).not.toHaveBeenCalled();
    await fireEvent.press(replaceScreen.getByTestId('trip-route-import-replace'));
    expect(onReplace).toHaveBeenCalledTimes(1);
    expect(onReplace.mock.calls[0][0][0]).toMatchObject({
      name: 'Start camp',
      coordinates: [23.7, 52.1],
    });
    expect(replaceScreen.queryByTestId('trip-route-import-preview')).toBeNull();
    await replaceScreen.unmount();

    const onAppend = jest.fn();
    const appendScreen = await render(
      <TripRouteImportPanel route={currentRoute} onApply={onAppend} />,
    );
    await act(() => mockPickerProps.onPicked(file('append.gpx', GPX_SINGLE_WITH_WAYPOINTS)));
    await fireEvent.press(appendScreen.getByTestId('trip-route-import-append'));
    expect(onAppend).toHaveBeenCalledTimes(1);
    expect(onAppend.mock.calls[0][0].slice(0, currentRoute.length)).toEqual(currentRoute);
  });

  it('announces reading and parser errors while leaving the draft unchanged', async () => {
    const onApply = jest.fn();
    const screen = await render(<TripRouteImportPanel route={currentRoute} onApply={onApply} />);

    await act(() => mockPickerProps.onBusyChange(true));
    expect(screen.getByTestId('trip-route-import-reading').props.accessibilityLiveRegion).toBe(
      'polite',
    );
    await act(() => mockPickerProps.onBusyChange(false));
    await act(() => mockPickerProps.onPicked(file('broken.gpx', MALFORMED_GPX)));

    expect(screen.getByText('Файл повреждён или содержит некорректный GPX/KML.')).toBeTruthy();
    expect(screen.getByTestId('trip-route-import-error').props.accessibilityLiveRegion).toBe(
      'assertive',
    );
    expect(screen.queryByTestId('trip-route-import-preview')).toBeNull();
    expect(onApply).not.toHaveBeenCalled();
  });

  it.each([
    ['unsupported', file('route.txt', 'not xml'), 'Поддерживаются только файлы GPX и KML.'],
    [
      'tooLarge',
      file('huge.gpx', GPX_SINGLE_WITH_WAYPOINTS, TRIP_ROUTE_IMPORT_MAX_BYTES + 1),
      'Файл слишком большой. Выберите GPX или KML размером до 20 МиБ.',
    ],
    ['empty', file('empty.gpx', EMPTY_GPX), 'В файле нет трека минимум с двумя точками.'],
  ])('shows the %s validation error non-destructively', async (_code, selectedFile, message) => {
    const onApply = jest.fn();
    const screen = await render(<TripRouteImportPanel route={currentRoute} onApply={onApply} />);

    await act(() => mockPickerProps.onPicked(selectedFile));

    expect(screen.getByText(message)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('maps native/web read failures and capacity failures to localized errors', async () => {
    const fullRoute = Array.from({ length: 50 }, (_, index): RoutePoint => ({
      id: `point-${index}`,
      type: 'custom',
      name: `Point ${index + 1}`,
      description: null,
      coordinates: [20 + index * 0.001, 50],
      placeId: null,
    }));
    const onApply = jest.fn();
    const screen = await render(<TripRouteImportPanel route={fullRoute} onApply={onApply} />);

    await act(() => mockPickerProps.onError('read'));
    expect(screen.getByText('Не удалось прочитать файл. Выберите его ещё раз.')).toBeTruthy();

    await act(() => mockPickerProps.onPicked(file('route.gpx', GPX_SINGLE_WITH_WAYPOINTS)));
    await fireEvent.press(screen.getByTestId('trip-route-import-append'));
    expect(screen.getByText(
      'Маршрут не помещается в доступный лимит точек. Удалите часть текущих или именованных точек.',
    )).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  // #1842: отказ по лимиту точек обязан оставлять рабочий выход. Предпросмотр
  // после отказа не закрывается, поэтому подсказка и кнопка «только трек» видны
  // рядом с самим сообщением.
  it('offers the originalOnly way out of a capacity refusal and keeps the draft intact', async () => {
    const fullRoute = Array.from({ length: 50 }, (_, index): RoutePoint => ({
      id: `point-${index}`,
      type: 'custom',
      name: `Point ${index + 1}`,
      description: null,
      coordinates: [20 + index * 0.001, 50],
      placeId: null,
    }));
    const onApply = jest.fn();
    const screen = await render(<TripRouteImportPanel route={fullRoute} onApply={onApply} />);

    const selectedFile = file('route.gpx', GPX_SINGLE_WITH_WAYPOINTS);
    await act(() => mockPickerProps.onPicked(selectedFile));
    await fireEvent.press(screen.getByTestId('trip-route-import-append'));

    // Отказ объявляется assertive, поэтому выход из него обязан объявляться
    // тоже: иначе читающий экран сообщает про лимит и молчит про обход.
    expect(
      screen.getByTestId('trip-route-import-capacity-hint').props.accessibilityLiveRegion,
    ).toBe('polite');
    expect(screen.getByTestId('trip-route-import-original-only').props.accessibilityLabel).toBe(
      'Только трек на карту',
    );
    // Подсказка называет кнопку подстановкой, а не своей копией названия:
    // сломайся интерполяция — здесь будет «{{value}}», а не подпись кнопки.
    expect(screen.getByTestId('trip-route-import-capacity-hint')).toHaveTextContent(
      'Трек можно положить на карту, не трогая точки маршрута, — кнопка «Только трек на карту».',
    );

    await fireEvent.press(screen.getByTestId('trip-route-import-original-only'));

    expect(onApply).toHaveBeenCalledTimes(1);
    // Точки не тронуты — та же ссылка, что пришла пропом; оригинал при этом
    // уезжает наверх и будет загружен обычным «Сохранить маршрут».
    expect(onApply.mock.calls[0][0]).toBe(fullRoute);
    expect(onApply.mock.calls[0][1]).toBe(selectedFile.upload);
    // Кэш-копия ушла наверх целой: отказ по лимиту её не освобождает, иначе
    // «Сохранить маршрут» отправлял бы уже удалённый с устройства файл.
    expect(mockReleaseUpload).not.toHaveBeenCalled();
    expect(screen.queryByTestId('trip-route-import-preview')).toBeNull();
  });

  it('cancels pending preview without changing the current route', async () => {
    const onApply = jest.fn();
    const screen = await render(<TripRouteImportPanel route={currentRoute} onApply={onApply} />);
    await act(() => mockPickerProps.onPicked(file('route.gpx', GPX_SINGLE_WITH_WAYPOINTS)));

    await fireEvent.press(screen.getByTestId('trip-route-import-cancel'));

    expect(screen.queryByTestId('trip-route-import-preview')).toBeNull();
    expect(onApply).not.toHaveBeenCalled();
  });
});
