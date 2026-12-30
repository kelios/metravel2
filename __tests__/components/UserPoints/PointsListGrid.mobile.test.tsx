import { Platform, StyleSheet } from 'react-native';
import { BottomChromeInsetProvider, webBottomChromeInset } from '@/components/layout/bottomChromeInset';
import { getAllHosts } from '@/__tests__/helpers/hostQueries';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  return { ...RN, Platform: { ...RN.Platform, OS: 'web' } };
});

// Узкая раскладка (телефон): мобильный таб-бар Карта / Список / Фильтры.
let mockViewportWidth = 390;
jest.mock('@/hooks/useResponsive', () => {
  const actual = jest.requireActual('@/hooks/useResponsive');
  return { ...actual, useResponsiveWidth: () => mockViewportWidth };
});

jest.mock('@/components/UserPoints/UserPointsMap', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { UserPointsMap: (props: object) => <View testID="mock-userpoints-map" {...props} /> };
});

// #4449: геокод поиска идёт в свой шлюз; сеть в этих тестах не нужна.
jest.mock('@/api/addressSearch', () => ({
  ...jest.requireActual('@/api/addressSearch'),
  searchAddresses: jest.fn(),
}));

// The suite-wide FlashList mock omits contentContainerStyle.
jest.mock('@shopify/flash-list', () => ({
  FlashList: (props: object) => require('react').createElement('FlashList', props),
}));

const { PointsListGrid } = require('@/components/UserPoints/PointsListGrid');

const baseProps = (overrides: Record<string, unknown>) => ({
  styles: { mapInner: {}, locateFab: {}, locateFabDisabled: {}, mapContainer: {} } as any,
  colors: { text: '#111' },
  viewMode: 'map' as const,
  isLoading: false,
  filteredPoints: [] as any[],
  header: <></>,
  renderItem: () => <></>,
  renderEmpty: () => <></>,
  onRefresh: jest.fn(),
  currentLocation: null,
  onMapPress: jest.fn(),
  showManualAdd: false,
  manualCoords: null,
  manualColor: null,
  isLocating: false,
  onLocateMe: jest.fn(),
  showingRecommendations: false,
  onCloseRecommendations: jest.fn(),
  onRefreshRecommendations: jest.fn(),
  searchQuery: '',
  onSearch: jest.fn(),
  hasFilters: false,
  onResetFilters: jest.fn(),
  ...overrides,
});

// #3133: на телефоне счётчик списка — бейдж сегмента, подпись короткая «Список»;
// «Список (2655)» в подписи не помещалось в треть ширины 320–390 px.
describe('PointsListGrid mobile tab bar', () => {
  it('puts the point count into the segment badge and keeps the short label', async () => {
    const points = [1, 2].map((id) => ({ id, name: `P${id}`, latitude: 53, longitude: 27 }));
    const utils = await render(<PointsListGrid {...(baseProps({ filteredPoints: points }) as any)} />);
    const tab = utils.getByTestId('segmented-list');
    expect(tab.props.accessibilityLabel).toBe('Список (2)');
    expect(utils.getByText('Список')).toBeTruthy();
    expect(utils.queryByText('Список (2)')).toBeNull();
  });

  it('drops the tab icons below the phone breakpoint so the badge fits in a 320 px bar', async () => {
    mockViewportWidth = 320;
    try {
      const points = [1, 2].map((id) => ({ id, name: `P${id}`, latitude: 53, longitude: 27 }));
      const utils = await render(<PointsListGrid {...(baseProps({ filteredPoints: points }) as any)} />);
      expect(utils.queryByTestId('feather-list')).toBeNull();
      expect(utils.queryByTestId('feather-map')).toBeNull();
      expect(utils.getByTestId('segmented-list').props.accessibilityLabel).toBe('Список (2)');
    } finally {
      mockViewportWidth = 390;
    }
  });

  it('keeps the tab icons at 390 px', async () => {
    const utils = await render(<PointsListGrid {...(baseProps({ filteredPoints: [] }) as any)} />);
    expect(utils.getByTestId('feather-list')).toBeTruthy();
  });

  it('shows no badge while the first page loads', async () => {
    const utils = await render(<PointsListGrid {...(baseProps({ isLoading: true }) as any)} />);
    expect(utils.getByTestId('segmented-list').props.accessibilityLabel).toBe('Список');
    expect(utils.queryByText('…')).toBeNull();
  });
});

it.each([
  ['web', 320], ['web', 390], ['android', 390], ['android', 844], ['ios', 844],
] as const)('reserves the dock on %s at %i px', async (os, width) => {
  const original = Platform.OS;
  Platform.OS = os;
  mockViewportWidth = width;
  try {
    const view = await render(
      <BottomChromeInsetProvider measuredHeight={90}>
        <PointsListGrid {...baseProps({})} />
      </BottomChromeInsetProvider>
    );
    for (const [tab, gap] of [['list', DESIGN_TOKENS.spacing.lg], ['filters', 40]] as const) {
      await fireEvent.press(view.getByTestId('segmented-' + tab));
      const host = getAllHosts(view.container, node => Boolean(node.props.contentContainerStyle))[0];
      expect(StyleSheet.flatten(host.props.contentContainerStyle).paddingBottom)
        .toBe(os === 'web' ? webBottomChromeInset(gap) : 90 + gap);
    }
  } finally {
    mockViewportWidth = 390;
    Platform.OS = original;
  }
});

it('sends an explicit location only from the map button, for this visit to the map', async () => {
  const here = { lat: 50, lng: 19 };
  const onLocateMe = jest.fn(async (onLocated?: (location: typeof here) => void) => onLocated?.(here));
  const view = await render(<PointsListGrid {...baseProps({ onLocateMe })} />);
  const map = () => view.getByTestId('mock-userpoints-map').props;
  await view.rerender(<PointsListGrid {...baseProps({ onLocateMe, currentLocation: here })} />);
  expect(map().center).toEqual(here);
  expect(map().locateTarget).toBeUndefined();
  await fireEvent.press(view.getByLabelText('Моё местоположение'));
  expect(map().locateTarget).toMatchObject(here);
  await fireEvent.press(view.getByTestId('segmented-list'));
  await fireEvent.press(view.getByTestId('segmented-map'));
  expect(map().locateTarget).toBeUndefined();
  expect(onLocateMe).toHaveBeenCalledTimes(1);
});

it('releases only the last successful request when the first load ends without points', async () => {
  const here = { lat: 50, lng: 19 };
  const last = { lat: 51, lng: 20 };
  const replies = [here, last];
  const onLocateMe = jest.fn(async (onLocated?: (location: typeof here) => void) => onLocated?.(replies.shift()!));
  const view = await render(<PointsListGrid {...baseProps({ isLoading: true, onLocateMe })} />);
  const map = () => view.getByTestId('mock-userpoints-map').props;
  await fireEvent.press(view.getByLabelText('Моё местоположение'));
  await fireEvent.press(view.getByLabelText('Моё местоположение'));
  expect(map().locateTarget).toBeUndefined();
  await view.rerender(<PointsListGrid {...baseProps({ onLocateMe })} />);
  const delivered = map().locateTarget;
  expect(delivered).toMatchObject(last);
  await view.rerender(<PointsListGrid {...baseProps({ isLoading: true, onLocateMe })} />);
  expect(map().locateTarget).toBe(delivered);
});

it.each(['selection', 'hide'] as const)('drops a late reply after %s', async (action) => {
  const here = { lat: 50, lng: 19 };
  let reply: ((location: typeof here) => void) | undefined;
  const onLocateMe = jest.fn(async (onLocated?: typeof reply) => { reply = onLocated; });
  const view = await render(<PointsListGrid {...baseProps({ onLocateMe })} />);
  await fireEvent.press(view.getByLabelText('Моё местоположение'));
  if (action === 'hide') {
    await fireEvent.press(view.getByTestId('segmented-list'));
    await fireEvent.press(view.getByTestId('segmented-map'));
  } else {
    await view.rerender(<PointsListGrid {...baseProps({ onLocateMe, activePointId: 7 })} />);
  }
  expect(reply).toEqual(expect.any(Function));
  await act(() => { reply?.(here); });
  expect(view.getByTestId('mock-userpoints-map').props.locateTarget).toBeUndefined();
});

it('discards a successful queued locate when the next selection precedes the pins', async () => {
  const here = { lat: 50, lng: 19 };
  const onLocateMe = jest.fn(async (onLocated?: (location: typeof here) => void) => onLocated?.(here));
  const view = await render(<PointsListGrid {...baseProps({ isLoading: true, onLocateMe })} />);
  await fireEvent.press(view.getByLabelText('Моё местоположение'));
  await view.rerender(<PointsListGrid {...baseProps({ isLoading: true, activePointId: 7, onLocateMe })} />);
  await view.rerender(<PointsListGrid {...baseProps({ activePointId: 7, onLocateMe })} />);
  const map = view.getByTestId('mock-userpoints-map').props;
  expect(map.activePointId).toBe(7);
  expect(map.locateTarget).toBeUndefined();
});
