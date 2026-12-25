import { getAllHosts } from '@/__tests__/helpers/hostQueries'
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { Platform } from 'react-native';


jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file://cache/',
  writeAsStringAsync: jest.fn(),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => false),
  shareAsync: jest.fn(),
}));

const mockShowToast = jest.fn();
jest.mock('@/utils/toast', () => ({
  ...jest.requireActual('@/utils/toast'),
  showToast: (...args: unknown[]) => mockShowToast(...args),
  showToastMessage: (...args: unknown[]) => mockShowToast(...args),
}));

const QuestFullMap = require('../../../components/quests/QuestFullMap.native').default;

describe('QuestFullMap native marker status', () => {
  const steps = [
    { lat: 50.061541, lng: 19.936191, title: 'Рынок' },
    { lat: 50.061721, lng: 19.939094, title: 'Мариацкий костел' },
    { lat: 50.0573148, lng: 19.9407374, title: 'Финиш' },
  ];

  it('exposes route points as loading until WebView confirms visible Leaflet markers', async () => {
    const { getByTestId, getByText } = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={420} />
    );

    expect(getByText('3 точки загружаются на карту')).toBeTruthy();

    await fireEvent(getByTestId('quest-map-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'quest-map-status',
          expectedMarkers: 3,
          markerNodes: 3,
          visibleMarkers: 3,
        }),
      },
    });

    expect(getByText('3 точки на карте')).toBeTruthy();
  });

  it('keeps the missing-marker regression visible when WebView reports no marker nodes', async () => {
    const { getByTestId, getByText, queryByText } = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={420} />
    );

    await fireEvent(getByTestId('quest-map-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'quest-map-status',
          expectedMarkers: 3,
          markerNodes: 0,
          visibleMarkers: 0,
          settled: false,
        }),
      },
    });

    expect(getByText('3 точки загружаются на карту')).toBeTruthy();
    expect(queryByText('Точки карты не отрисовались')).toBeNull();

    await fireEvent(getByTestId('quest-map-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'quest-map-status',
          expectedMarkers: 3,
          markerNodes: 0,
          visibleMarkers: 0,
          settled: true,
        }),
      },
    });

    expect(getByText('Точки карты не отрисовались')).toBeTruthy();
    expect(queryByText('3 точки на карте')).toBeNull();
  });

  it('includes bounded native WebView refresh hooks for intermittent Android marker rendering', async () => {
    const { getByTestId } = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={420} />
    );

    const html = getByTestId('quest-map-webview').props.source.html;
    expect(html).toContain('function isValidLatLng(point)');
    expect(html).toContain('var rawWaypointPoints =');
    expect(html).toContain('rawWaypointPoints.filter(isValidLatLng)');
    expect(html).toContain('var rawRouteTrack =');
    expect(html).toContain("routeLineKind === 'routed' ? 5 : 4");
    expect(html).toContain("dashArray: routeLineKind === 'fallback' ? '8 10' : null");
    expect(html).toContain('}).setView(initialCenter');
    expect(html).toContain('function hasStableMapSize()');
    expect(html).toContain('function ensureTileLayer()');
    expect(html).toContain('tileLayer.addTo(map)');
    expect(html).toContain('routeHalo.addTo(map)');
    expect(html).toContain('zIndexOffset: gp.zIndexOffset');
    expect(html).toContain('setZIndexOffset(active ? activeMarkerZIndexOffset : gp.zIndexOffset)');
    expect(html).toContain('Number.isFinite(nextZoom)');
    expect(html).toContain('updateWhenIdle: false');
    expect(html).toContain('updateWhenZooming: false');
    expect(html).toContain('keepBuffer: 1');
    expect(html).toContain('preferCanvas: true');
    expect(html).toContain('fadeAnimation: false');
    expect(html).toContain("scheduleMapRefresh('init')");
    expect(html).toContain("postMapStatus('final')");
    expect(html).toContain('settled: settled');
  });

  it('embeds the injectable PNG renderer so native export is no longer a stub', async () => {
    const { getByTestId } = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={420} />
    );

    const html = getByTestId('quest-map-webview').props.source.html;
    expect(html).toContain('window.__qmExportPng');
    expect(html).toContain("canvas.toDataURL('image/png')");
    expect(html).toContain('quest-map-png');
  });

  it('offers PNG export in the native share menu', async () => {
    const { getByLabelText, getByText } = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={420} />
    );

    await fireEvent.press(getByLabelText('Скачать маршрут (PNG, GPX, GeoJSON)'));

    expect(getByText('Поделиться PNG')).toBeTruthy();
  });

  it('после меню GPX на iPhone подсказывает, как выбрать приложение', async () => {
    const Sharing = require('expo-sharing');
    Sharing.isAvailableAsync.mockResolvedValueOnce(true);
    const version = jest.spyOn(Platform, 'Version', 'get').mockReturnValue('27.3');
    const { getByLabelText, getByText } = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={420} routeMode="points" />
    );

    await fireEvent.press(getByLabelText('Скачать маршрут (PNG, GPX, GeoJSON)'));
    await fireEvent.press(getByText('Поделиться GPX'));

    await waitFor(() => expect(mockShowToast).toHaveBeenCalledTimes(1));
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    expect(mockShowToast.mock.calls[0][0]).toMatchObject({
      type: 'info',
      text1: expect.stringContaining('Файл с точками готов'),
      text2: expect.stringContaining('«Открыть в приложении»'),
    });
    version.mockRestore();
  });

  it('keeps the fullscreen title, export, and close actions in one toolbar', async () => {
    const { getByLabelText, getByTestId } = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={420} />
    );

    await fireEvent.press(getByLabelText('Открыть карту квеста на весь экран'));

    const fullscreenToolbar = within(getByTestId('quest-fullscreen-toolbar'));
    expect(fullscreenToolbar.getAllByText('Карта квеста')).toHaveLength(1);
    expect(fullscreenToolbar.getByLabelText('Скачать маршрут (PNG, GPX, GeoJSON)')).toBeTruthy();
    expect(fullscreenToolbar.getByLabelText('Закрыть полноэкранную карту квеста')).toBeTruthy();
  });

  it('keeps a safe native height when callers pass the compact mobile size', async () => {
    const rendered = await render(
      <QuestFullMap steps={steps} title="Карта квеста" height={360} />
    );

    const wrap = getAllHosts(rendered.container, node => node.type === "View").find((node) => {
      const style = node.props?.style;
      return Array.isArray(style) && style.some((entry) => entry?.height === 420);
    });
    expect(wrap?.props?.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ height: 420 }),
      ]),
    );
  });
});
