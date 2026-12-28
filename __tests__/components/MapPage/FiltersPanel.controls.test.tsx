/**
 * @jest-environment jsdom
 */
import { render, fireEvent } from '@testing-library/react-native';
import { Platform } from 'react-native';
import FiltersPanel from '@/components/MapPage/FiltersPanel';
import { FiltersProvider } from '@/context/MapFiltersContext';
import type { MapUiApi } from '@/types/mapUi';
import { makeFiltersContext } from '@/__tests__/utils/makeFiltersContext';

const mockPanelRender = jest.fn();
jest.mock('@/components/MapPage/useFiltersPanelModel', () => {
  const actual = jest.requireActual('@/components/MapPage/useFiltersPanelModel').default;
  return { __esModule: true, default: (...args: Parameters<typeof actual>) => {
    mockPanelRender();
    return actual(...args);
  } };
});

// All mocks must be at the top
// #3567: «Откуда едем» в панели ищет город через геокодер; здесь он не нужен.
jest.mock('@/api/addressSearch', () => ({
  ...jest.requireActual('@/api/addressSearch'),
  useAddressSearchQuery: () => ({ data: [], error: null, isFetching: false, isPending: false, isError: false, refetch: jest.fn() }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    primary: '#5d8c7c',
    primaryDark: '#4a7a6a',
    primaryLight: '#8fb5a5',
    primarySoft: '#e8f5e9',
    text: '#1a1a1a',
    textMuted: '#666666',
    textOnPrimary: '#ffffff',
    textOnDark: '#ffffff',
    surface: '#ffffff',
    surfaceSecondary: '#f5f5f5',
    surfaceMuted: '#f5f5f5',
    surfaceLight: '#fafafa',
    mutedBackground: '#f5f5f5',
    backgroundSecondary: '#f5f5f5',
    border: '#e0e0e0',
    borderLight: '#f0f0f0',
    success: '#4caf50',
    danger: '#f44336',
    dangerLight: '#ffebee',
    dangerDark: '#c62828',
    warning: '#ff9800',
    warningLight: '#fff3e0',
    warningDark: '#ef6c00',
    info: '#2196f3',
    infoLight: '#e3f2fd',
    infoDark: '#1565c0',
    overlay: 'rgba(0,0,0,0.6)',
    overlayLight: 'rgba(0,0,0,0.1)',
    background: '#ffffff',
    focusRing: '#5d8c7c',
    boxShadows: jest.requireActual('@/constants/designSystem').getThemedColors(false).boxShadows,
    shadows: {
      light: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
        elevation: 2,
      },
    },
  }),
  globalFocusStyles: {
    focusable: {},
    focused: {},
  },
}));

jest.mock('@/components/MapPage/RoutingStatus', () => {
  const { View, Text } = require('react-native');
  return function MockRoutingStatus() {
    return <View testID="routing-status"><Text>Status</Text></View>;
  };
});

jest.mock('@/components/MapPage/AddressSearch', () => {
  const { TextInput } = require('react-native');
  return function MockAddressSearch({ placeholder, value }: any) {
    return <TextInput testID={`address-search-${placeholder}`} placeholder={placeholder} value={value} />;
  };
});

jest.mock('@/components/MapPage/RouteBuilder', () => {
  const { View, Text, TextInput } = require('react-native');
  return function MockRouteBuilder({ startAddress, endAddress, routePoints = [], onRemoveRoutePoint, addressDrafts }: any) {
    return (
      <View testID="route-builder">
        <Text>Start: {startAddress}</Text>
        <Text>End: {endAddress}</Text>
        <TextInput testID="test-start-draft" value={addressDrafts?.start.text ?? startAddress} onChangeText={addressDrafts?.start.onChange} />
        <TextInput testID="test-end-draft" value={addressDrafts?.end.text ?? endAddress} onChangeText={addressDrafts?.end.onChange} />
        <View testID="route-points-list">
          {routePoints.map((p: any) => (
            <View key={p.id}>
              <Text>{p.address}</Text>
              <Text testID={`route-point-remove-${p.id}`} onPress={() => onRemoveRoutePoint?.(p.id)}>
                X
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  };
});


jest.mock('@/components/MapPage/ValidationMessage', () => {
  const { View } = require('react-native');
  return function MockValidationMessage() {
    return <View testID="validation-message" />;
  };
});


jest.mock('@/components/ui/CollapsibleBlock', () => {
  const React = require('react');
  const { View, Pressable, Text } = require('react-native');
  return function MockCollapsibleSection({ title, children, defaultOpen = true }: any) {
    const [open, setOpen] = React.useState(defaultOpen);
    return (
      <View testID={`collapsible-${title}`}>
        <Pressable onPress={() => setOpen(!open)} testID={`collapsible-toggle-${title}`}>
          <Text>{title}</Text>
        </Pressable>
        {open && children}
      </View>
    );
  };
});

jest.mock('@/components/MapPage/SegmentedControl', () => {
  const { View, Pressable, Text } = require('react-native');
  return function MockSegmentedControl({ options, value: _value, onChange }: any) {
    return (
      <View testID="segmented-control">
        {options.map((opt: any) => (
          <Pressable key={opt.key} testID={`segmented-${opt.key}`} onPress={() => onChange(opt.key)}>
            <Text>{opt.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  };
});

jest.mock('react-native-vector-icons/MaterialIcons', () => 'Icon');

describe('FiltersPanel Controls', () => {
  const mockFilters = {
    categories: [{ name: 'Природа', count: 10 }],
    radius: [{ id: '60', name: '60 км' }, { id: '100', name: '100 км' }, { id: '200', name: '200 км' }],
    address: '',
  };

  const mockFilterValue = {
    categories: [],
    categoryTravelAddress: [],
    radius: '60',
    address: '',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Route point pills', () => {
    it('renders route points as pills and calls onRemoveRoutePoint when X is pressed', async () => {
      const onRemoveRoutePoint = jest.fn();

      const context = makeFiltersContext({
        filters: mockFilters,
        filterValue: mockFilterValue,
        mode: 'route',
        onRemoveRoutePoint,
        onAddressSelect: undefined as any,
        onAddressClear: undefined as any,
        routePoints: [
          { id: 'p1', coordinates: { lat: 50.0, lng: 19.9 }, address: 'Kraków', type: 'start', timestamp: Date.now() },
          { id: 'p2', coordinates: { lat: 50.1, lng: 20.0 }, address: 'Rynek Główny', type: 'end', timestamp: Date.now() },
        ],
      });

      const { getByTestId, getByText } = await render(
        <FiltersProvider {...context}>
          <FiltersPanel />
        </FiltersProvider>
      );

      expect(getByTestId('route-points-list')).toBeTruthy();
      expect(getByText('Kraków')).toBeTruthy();

      await fireEvent.press(getByTestId('route-point-remove-p1'));
      expect(onRemoveRoutePoint).toHaveBeenCalledWith('p1');
    });
  });

  it('explains a failed category list and offers a retry instead of the empty result (#4820)', async () => {
    const retry = jest.fn();
    const context = makeFiltersContext({
      filters: { ...mockFilters, retryCategoryDictionary: retry } as any,
      filterValue: { ...mockFilterValue, categoryTravelAddress: ['76'] } as any,
      mode: 'radius',
    });
    const { getByText, queryByTestId } = await render(
      <FiltersProvider {...context}>
        <FiltersPanel />
      </FiltersProvider>
    );

    expect(getByText('Категории не загрузились, фильтр по ним пока не работает.')).toBeTruthy();
    expect(queryByTestId('filters-empty-state')).toBeNull();
    await fireEvent.press(getByText('Загрузить ещё раз'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  describe('Transport Mode Controls', () => {
    it('should call setTransportMode when transport button clicked and route is ready', async () => {
      const setTransportMode = jest.fn();
      const context = makeFiltersContext({
        filters: mockFilters,
        filterValue: mockFilterValue,
        mode: 'route',
        setTransportMode,
        routePoints: [
          { id: '1', coordinates: { lat: 53.9, lng: 27.5 }, address: 'Start', type: 'start', timestamp: Date.now() },
          { id: '2', coordinates: { lat: 54.0, lng: 28.0 }, address: 'End', type: 'end', timestamp: Date.now() },
        ],
        startAddress: 'Start Address',
        endAddress: 'End Address',
      });
      const { getByText } = await render(
        <FiltersProvider {...context}>
          <FiltersPanel />
        </FiltersProvider>
      );

      const bikeTabText: any = getByText('Велосипед');
      const bikePressable = bikeTabText.parent;
      await fireEvent.press(bikePressable);

      expect(setTransportMode).toHaveBeenCalledWith('bike');
    });

    it('should call setTransportMode when no route points', async () => {
      const setTransportMode = jest.fn();
      const context = makeFiltersContext({
        filters: mockFilters,
        filterValue: mockFilterValue,
        mode: 'route',
        setTransportMode,
        routePoints: [],
      });
      const { getByText } = await render(
        <FiltersProvider {...context}>
          <FiltersPanel />
        </FiltersProvider>
      );

      const bikeTabText: any = getByText('Велосипед');
      const bikePressable = bikeTabText.parent;
      await fireEvent.press(bikePressable);

      expect(setTransportMode).toHaveBeenCalledWith('bike');
    });
  });

  describe('Mode Switching', () => {
    it('should call setMode when switching to route mode', async () => {
      const setMode = jest.fn();
      const context = makeFiltersContext({
        filters: mockFilters,
        filterValue: mockFilterValue,
        mode: 'radius',
        setMode,
      });
      const { getByTestId } = await render(
        <FiltersProvider {...context}>
          <FiltersPanel />
        </FiltersProvider>
      );

      const routeTab = getByTestId('segmented-route');
      await fireEvent.press(routeTab);

      expect(setMode).toHaveBeenCalledWith('route');
    });

    it('should switch store to radius mode atomically when switching to radius', async () => {
      const { useRouteStore } = require('@/stores/routeStore');
      // Start in route mode
      useRouteStore.getState().setMode('route');

      const context = makeFiltersContext({
        filters: mockFilters,
        filterValue: mockFilterValue,
        mode: 'route',
      });
      const { getByTestId } = await render(
        <FiltersProvider {...context}>
          <FiltersPanel />
        </FiltersProvider>
      );

      const radiusTab = getByTestId('segmented-radius');
      await fireEvent.press(radiusTab);

      // clearRouteAndSetMode is called atomically (single store update)
      expect(useRouteStore.getState().mode).toBe('radius');
    });
  });

  it('updates independent metric and GPS domains without rendering the filter panel model', async () => {
    const base = makeFiltersContext({ isMobile: true, mode: 'radius', onPlaceSelect: undefined });
    const view = await render(<FiltersProvider {...base}><FiltersPanel /></FiltersProvider>);
    const count = mockPanelRender.mock.calls.length;
    expect(count).toBeGreaterThan(0);
    await view.rerender(<FiltersProvider {...base} routeDistance={1400}><FiltersPanel /></FiltersProvider>);
    expect(mockPanelRender.mock.calls.length).toBe(count);
    await view.rerender(<FiltersProvider {...base} routeDistance={1400} userLocation={{ latitude: 52, longitude: 21 }}><FiltersPanel /></FiltersProvider>);
    expect(mockPanelRender.mock.calls.length).toBe(count);
    expect(view.getByTestId('filters-panel')).toBeTruthy();
    await view.rerender(<FiltersProvider {...base} routeDistance={1400} resultsTotal={9}><FiltersPanel /></FiltersProvider>);
    expect(mockPanelRender.mock.calls.length).toBeGreaterThan(count);
  });

  describe('web address drafts', () => {
    let originalPlatform: typeof Platform.OS;
    beforeEach(() => {
      originalPlatform = Platform.OS;
      Platform.OS = 'web';
    });
    afterEach(() => { Platform.OS = originalPlatform; });

    it('withholds the confirmed route summary and recalculation until an address edit is canceled', async () => {
      const onBuildRoute = jest.fn();
      const onRouteAddressDraftChange = jest.fn();
      const context = makeFiltersContext({
        mode: 'route',
        onBuildRoute,
        onRouteAddressDraftChange,
        onAddressSelect: jest.fn(),
        startAddress: 'Confirmed start',
        endAddress: 'Confirmed finish',
        routeDistance: 3400,
        routeDuration: 1200,
        routePoints: [
          { id: '1', coordinates: { lat: 52.1, lng: 23.7 }, address: 'Confirmed start', type: 'start', timestamp: 1 },
          { id: '2', coordinates: { lat: 52.2, lng: 23.8 }, address: 'Confirmed finish', type: 'end', timestamp: 2 },
        ],
      });
      const view = await render(<FiltersProvider {...context}><FiltersPanel /></FiltersProvider>);
      expect(view.getByTestId('route-stats')).toBeTruthy();

      await fireEvent.changeText(view.getByTestId('test-start-draft'), 'New city');
      await fireEvent.changeText(view.getByTestId('test-end-draft'), 'New destination');
      expect(view.getByTestId('route-address-draft')).toBeTruthy();
      expect(onRouteAddressDraftChange.mock.calls).toEqual([[true]]);
      expect(view.queryByTestId('route-stats')).toBeNull();
      expect(view.getByTestId('filters-build-route-button')).toBeDisabled();
      await fireEvent.press(view.getByTestId('filters-build-route-button'));
      expect(onBuildRoute).not.toHaveBeenCalled();

      await fireEvent.press(view.getByTestId('route-cancel-address-draft'));
      expect(onRouteAddressDraftChange.mock.calls).toEqual([[true], [false]]);
      expect(view.queryByTestId('route-address-draft')).toBeNull();
      expect(view.getByTestId('test-start-draft')).toHaveDisplayValue('Confirmed start');
      expect(view.getByTestId('test-end-draft')).toHaveDisplayValue('Confirmed finish');
      expect(view.getByTestId('route-stats')).toBeTruthy();
      expect(onBuildRoute).not.toHaveBeenCalled();
      await fireEvent.press(view.getByTestId('filters-build-route-button'));
      expect(onBuildRoute).toHaveBeenCalledTimes(1);
    });

    it('keeps the finish draft when a different start is confirmed', async () => {
      const context = makeFiltersContext({
        mode: 'route', onAddressSelect: jest.fn(), startAddress: 'Confirmed start', endAddress: 'Confirmed finish',
        routePoints: [
          { id: '1', coordinates: { lat: 52.1, lng: 23.7 }, address: 'Confirmed start', type: 'start', timestamp: 1 },
          { id: '2', coordinates: { lat: 52.2, lng: 23.8 }, address: 'Confirmed finish', type: 'end', timestamp: 2 },
        ],
      });
      const view = await render(<FiltersProvider {...context}><FiltersPanel /></FiltersProvider>);
      await fireEvent.changeText(view.getByTestId('test-start-draft'), 'New city');
      await fireEvent.changeText(view.getByTestId('test-end-draft'), 'New destination');
      await view.rerender(<FiltersProvider {...context} startAddress="Another confirmed start"><FiltersPanel /></FiltersProvider>);

      expect(view.getByTestId('test-start-draft')).toHaveDisplayValue('Another confirmed start');
      expect(view.getByTestId('test-end-draft')).toHaveDisplayValue('New destination');
      expect(view.queryByTestId('route-stats')).toBeNull();
      await fireEvent.press(view.getByTestId('route-cancel-address-draft'));
      expect(view.getByTestId('test-end-draft')).toHaveDisplayValue('Confirmed finish');
    });
  });

  it.each(['ios', 'android'] as const)('leaves the native route controls independent of web drafts on %s', async (os) => {
    const originalPlatform = Platform.OS;
    Platform.OS = os;
    try {
      const onBuildRoute = jest.fn();
      const onRouteAddressDraftChange = jest.fn();
      const context = makeFiltersContext({
        mode: 'route', onAddressSelect: jest.fn(), onBuildRoute, onRouteAddressDraftChange,
        startAddress: 'Confirmed start', endAddress: 'Confirmed finish', routeDistance: 3400, routeDuration: 1200,
        routePoints: [
          { id: '1', coordinates: { lat: 52.1, lng: 23.7 }, address: 'Confirmed start', type: 'start', timestamp: 1 },
          { id: '2', coordinates: { lat: 52.2, lng: 23.8 }, address: 'Confirmed finish', type: 'end', timestamp: 2 },
        ],
      });
      const view = await render(<FiltersProvider {...context}><FiltersPanel /></FiltersProvider>);

      expect(view.getByTestId('test-start-draft').props.onChangeText).toBeUndefined();
      expect(view.queryByTestId('route-address-draft')).toBeNull();
      expect(view.getByTestId('route-stats')).toBeTruthy();
      await fireEvent.press(view.getByTestId('filters-build-route-button'));
      expect(onBuildRoute).toHaveBeenCalledTimes(1);
      expect(onRouteAddressDraftChange).not.toHaveBeenCalled();
    } finally {
      Platform.OS = originalPlatform;
    }
  });

  describe('Map UI API Controls', () => {
    const mockMapUiApi: MapUiApi = {
      zoomIn: jest.fn(),
      zoomOut: jest.fn(),
      centerOnUser: jest.fn(),
      fitToResults: jest.fn(),
      exportGpx: jest.fn(),
      exportKml: jest.fn(),
      setBaseLayer: jest.fn(),
      setOverlayEnabled: jest.fn(),
      capabilities: {
        canCenterOnUser: true,
        canFitToResults: true,
        canExportRoute: true,
      },
    };

    it('should pass mapUiApi to component without errors', async () => {
      // Zoom buttons are inside a collapsed section by default
      // This test verifies the component renders with mapUiApi prop
      const context = makeFiltersContext({
        filters: mockFilters,
        filterValue: mockFilterValue,
        mapUiApi: mockMapUiApi,
      });
      const { getByTestId } = await render(
        <FiltersProvider {...context}>
          <FiltersPanel />
        </FiltersProvider>
      );

      // Component should render without errors
      expect(getByTestId('filters-panel')).toBeTruthy();
    });
  });

  describe('Reset Filters', () => {
    it('should call resetFilters when reset button pressed', async () => {
      const resetFilters = jest.fn();
      const context = makeFiltersContext({
        filters: mockFilters,
        filterValue: mockFilterValue,
        mode: 'radius',
        resetFilters,
      });
      const { getByTestId } = await render(
        <FiltersProvider {...context}>
          <FiltersPanel />
        </FiltersProvider>
      );

      const resetButton = getByTestId('filters-reset-button');
      await fireEvent.press(resetButton);

      expect(resetFilters).toHaveBeenCalled();
    });
  });
});
