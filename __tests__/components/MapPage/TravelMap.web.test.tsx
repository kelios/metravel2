import React from 'react';
import { act, render } from '@testing-library/react-native';
import { TravelMap } from '@/components/MapPage/TravelMap.web';

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: jest.fn(),
  }),
}));

jest.mock('@/hooks/useLeafletLoader', () => ({
  useLeafletLoader: jest.fn(),
}));

jest.mock('@/components/MapPage/Map/useLeafletIcons', () => ({
  useLeafletIcons: jest.fn(),
}));

jest.mock('@/components/MapPage/Map/createMapPopupComponent', () => ({
  createMapPopupComponent: jest.fn(() => () => null),
}));

const mockMapMarkers = jest.fn(() => null);
const mockMarkerClusterGroup = jest.fn(() => null);

jest.mock('@/components/MapPage/Map/MapMarkers', () => ({
  __esModule: true,
  default: (props: any) => {
    mockMapMarkers(props);
    return <div data-testid="mock-map-markers" />;
  },
}));

jest.mock('@/components/MapPage/Map/MarkerClusterGroup', () => ({
  __esModule: true,
  default: (props: any) => {
    mockMarkerClusterGroup(props);
    return <div data-testid="mock-marker-cluster-group" />;
  },
}));

const { useLeafletLoader } = require('@/hooks/useLeafletLoader');
const { useLeafletIcons } = require('@/components/MapPage/Map/useLeafletIcons');
const { createMapPopupComponent } = require('@/components/MapPage/Map/createMapPopupComponent');

describe('TravelMap (web)', () => {
  const originalWindowDimensions = require('react-native').useWindowDimensions;

  beforeEach(() => {
    jest.clearAllMocks();

    require('react-native').useWindowDimensions = jest.fn(() => ({
      width: 1024,
      height: 768,
      scale: 1,
      fontScale: 1,
    }));

    // Default: leaflets ready
    useLeafletLoader.mockReturnValue({
      L: {},
      RL: {
        MapContainer: React.forwardRef(({ children }: any, ref: any) => {
          React.useImperativeHandle(ref, () => ({ setView: jest.fn() }));
          return <div data-testid="rl-map">{children}</div>;
        }),
        TileLayer: () => <div data-testid="rl-tile" />,
        Marker: () => <div data-testid="rl-marker" />,
        Popup: ({ children }: any) => <div data-testid="rl-popup">{children}</div>,
        useMap: jest.fn(),
      },
      loading: false,
      ready: true,
      error: null,
    });

    useLeafletIcons.mockReturnValue({
      meTravel: {},
    });
  });

  afterEach(() => {
    require('react-native').useWindowDimensions = originalWindowDimensions;
  });

  it('names the actual Leaflet keyboard viewport only on article maps', async () => {
    const viewport = document.createElement('div')
    viewport.tabIndex = 0
    const plugin = useLeafletLoader()
    const map = { getContainer: () => viewport, setView: jest.fn(), getZoom: () => 11 }
    plugin.RL.MapContainer = React.forwardRef(({ children, whenReady }: any, ref: any) => {
      const onFirstReady = React.useRef(whenReady)
      React.useImperativeHandle(ref, () => map, [])
      React.useEffect(() => { onFirstReady.current() }, [])
      return <div>{children}</div>
    })
    const view = await render(<TravelMap travelData={[{ coord: '53.9, 27.56' }]} articleCaptionTravelId={999} />)
    expect(viewport.getAttribute('role')).toBe('region')
    expect(viewport.getAttribute('aria-label')).toBe('Интерактивная карта маршрута')
    const hintId = viewport.getAttribute('aria-describedby')
    expect(hintId).toBeTruthy()
    expect(view.getByTestId('travel-map-keyboard-hint', { includeHiddenElements: true }).props.nativeID).toBe(hintId)
    expect(view.getByText('Стрелки перемещают карту, а + и − меняют масштаб.', { includeHiddenElements: true })).toBeTruthy()
    expect(viewport.tabIndex).toBe(0)
    await view.rerender(<TravelMap travelData={[{ coord: '53.9, 27.56' }]} />)
    expect(viewport.hasAttribute('aria-label')).toBe(false)
    expect(viewport.hasAttribute('aria-describedby')).toBe(false)
  })

  it('renders a stable container with data-testid="travel-map" on web when ready', async () => {
    const { getByTestId } = await render(
      <TravelMap
        travelData={[{ coord: '53.9, 27.56' }]}
        compact
        height={400}
      />
    );

    // RN testID
    expect(getByTestId('travel-map')).toBeTruthy();
  });

  it('does not crash when MapContainer uses ref (strictmode-safe)', async () => {
    const { getByTestId } = await render(
      <TravelMap
        travelData={[{ coord: '53.9, 27.56' }]}
        compact
        height={400}
      />
    );

    expect(getByTestId('travel-map')).toBeTruthy();
  });

  it('does not call rl.useMap by default (points-only, no route line)', async () => {
    await render(
      <TravelMap
        travelData={[
          { coord: '53.9, 27.56' },
          { coord: '53.91, 27.57' },
        ]}
        height={400}
      />
    );

    const { useLeafletLoader } = require('@/hooks/useLeafletLoader');
    const loaderValue = useLeafletLoader.mock.results[0]?.value;
    expect(loaderValue?.RL?.useMap).toHaveBeenCalledTimes(0);
  });

  it('calls rl.useMap when showRouteLine=true and there are 2+ points', async () => {
    await render(
      <TravelMap
        travelData={[
          { coord: '53.9, 27.56' },
          { coord: '53.91, 27.57' },
        ]}
        showRouteLine
        compact
        height={400}
      />
    );

    const { useLeafletLoader } = require('@/hooks/useLeafletLoader');
    const loaderValue = useLeafletLoader.mock.results[0]?.value;
    expect(loaderValue?.RL?.useMap).toHaveBeenCalled();
  });

  it('renders map when there are no points but there is a route line', async () => {
    const { getByTestId } = await render(
      <TravelMap
        travelData={[]}
        showRouteLine
        routeLines={[
          {
            coords: [
              [51.72829, 10.260445],
              [51.745633, 11.031075],
            ],
          },
        ]}
        compact
        height={400}
      />
    );

    expect(getByTestId('travel-map')).toBeTruthy();
  });

  it('keeps the related travel id of nearby map points through point normalization (#1960)', async () => {
    await render(
      <TravelMap
        travelData={[
          {
            id: '11',
            coord: '50.061,19.938',
            address: 'Nearby route',
            urlTravel: 'https://metravel.by/travels/nearby-route',
            travelId: 301,
          },
        ]}
        compact
        height={400}
      />
    );

    // The popup reads this normalized travelId to avoid a second lookup by slug.
    expect(mockMapMarkers).toHaveBeenCalledWith(
      expect.objectContaining({
        points: [
          expect.objectContaining({
            urlTravel: 'https://metravel.by/travels/nearby-route',
            travelId: 301,
          }),
        ],
      })
    );
  });

  it('passes responsive metravel popup props to travel map markers', async () => {
    await render(
      <TravelMap
        travelData={[{ coord: '53.9, 27.56' }]}
        compact
        height={400}
      />
    );

    expect(createMapPopupComponent).toHaveBeenCalledWith(
      expect.objectContaining({
        userLocation: null,
        compactLayout: true,
      })
    );

    expect(mockMapMarkers).toHaveBeenCalled();
    const props = mockMapMarkers.mock.calls[0]?.[0];
    expect(props).toBeTruthy();
    expect(props.popupProps).toEqual(
      expect.objectContaining({
        autoPan: true,
        closeOnClick: false,
        keepInView: true,
        className: 'metravel-place-popup',
        maxWidth: 300,
        minWidth: 248,
        autoPanPaddingTopLeft: [12, 72],
        autoPanPaddingBottomRight: [12, 72],
      })
    );
    expect(props.popupProps.eventHandlers).toEqual(
      expect.objectContaining({
        popupopen: expect.any(Function),
      })
    );
  });

  it('uses a smaller popup shell on very narrow compact mobile viewports', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({
      width: 360,
      height: 740,
      scale: 1,
      fontScale: 1,
    }));

    await render(
      <TravelMap
        travelData={[{ coord: '53.9, 27.56' }]}
        compact
        height={320}
      />
    );

    expect(mockMapMarkers).toHaveBeenCalled();
    const props = mockMapMarkers.mock.calls[0]?.[0];
    expect(props).toBeTruthy();
    expect(props.popupProps).toEqual(
      expect.objectContaining({
        maxWidth: 236,
        minWidth: 212,
        autoPanPaddingTopLeft: [8, 56],
        autoPanPaddingBottomRight: [8, 104],
      })
    );
  });

  it('applies a pending point highlight when its marker registers later', async () => {
    const coord = '53.9, 27.56';
    await render(
      <TravelMap
        travelData={[{ coord }]}
        highlightedPoint={{ coord, key: 'point-card-click' }}
        compact
        height={400}
      />
    );

    const props = mockMapMarkers.mock.calls.at(-1)?.[0];
    const markerElement = {
      classList: { add: jest.fn(), remove: jest.fn() },
      style: {} as Record<string, string>,
    };
    const marker = {
      getElement: () => markerElement,
      getLatLng: () => ({ lat: 53.9, lng: 27.56 }),
      setZIndexOffset: jest.fn(),
    };

    await act(() => {
      props.onMarkerInstance(coord, marker);
    });

    expect(marker.setZIndexOffset).toHaveBeenCalledWith(1000);
    expect(markerElement.classList.add).toHaveBeenCalledWith(
      'metravel-travel-highlighted-marker'
    );
  });

  it('uses the shared zoom-driven cluster group and preserves popup action for the exact marker ID', async () => {
    const coord = '53.9,27.56';
    const highlightedPoint = { coord, key: 'focus-2', pointId: 2 };
    const onPointSelect = jest.fn();
    await render(
      <TravelMap
        travelData={[
          { coord, id: 1, address: 'Первый' },
          { coord, id: 2, address: 'Второй' },
        ]}
        enableClustering
        selectedPointId={2}
        highlightedPoint={highlightedPoint}
        onPointSelect={onPointSelect}
      />
    );

    expect(mockMapMarkers).not.toHaveBeenCalled();
    const groupProps = mockMarkerClusterGroup.mock.calls.at(-1)?.[0];
    expect(groupProps.points).toEqual([
      expect.objectContaining({ id: '1', coord }),
      expect.objectContaining({ id: '2', coord }),
    ]);
    expect(groupProps.routePointSelection).toEqual({ selectedPointId: 2, highlightedPoint });
    const marker = { openPopup: jest.fn() };
    act(() => groupProps.onMarkerClick(groupProps.points[1], { lat: 53.9, lng: 27.56 }, marker));
    expect(onPointSelect).toHaveBeenCalledWith('2');
    expect(marker.openPopup).toHaveBeenCalledTimes(1);
  });
});
