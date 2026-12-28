import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { MapRouteExportButtons } from '@/components/MapPage/MapRouteExportButtons';
import { selectDownloadableMapRoute, useRouteStore } from '@/stores/routeStore';
import { saveRouteExportFile } from '@/utils/routeExport';
import { parseRouteFilePreview } from '@/utils/routeFileParser';
import type { RoutePoint, RouteData } from '@/types/route';

let mockOnline = true;
let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));
jest.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline, isInternetReachable: mockOnline }) }));
jest.mock('@/utils/routeExport', () => ({ ...jest.requireActual('@/utils/routeExport'), saveRouteExportFile: jest.fn(async () => true) }));
const points: RoutePoint[] = [
  { id: 's', coordinates: { lat: 50, lng: 19 }, address: 'Start', type: 'start', timestamp: 1 },
  { id: 'e', coordinates: { lat: 50.03, lng: 19.03 }, address: 'End', type: 'end', timestamp: 2 },
];
const route: RouteData = { coordinates: [points[0].coordinates, { lat: 50.005, lng: 19.006 }, { lat: 50.02, lng: 19.011 }, points[1].coordinates], distance: 4000, duration: 600, isOptimal: true };
const built = { points, mode: 'route' as const, transportMode: 'bike' as const, bikeType:'regular' as const, route, routeKey: 'bike:regular-19,50|19.03,50.03', isBuilding: false, error: null };

beforeEach(() => { mockOnline = true; mockFocused = true; jest.clearAllMocks(); useRouteStore.setState(built); });

it('builds actual GPX/KML files from the complete calculated geometry, not selected stops', async () => {
  const { getByTestId } = await render(<MapRouteExportButtons />);
  await fireEvent.press(getByTestId('map-route-export-gpx'));
  await waitFor(() => expect(saveRouteExportFile).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(getByTestId('map-route-export-kml').props.accessibilityState?.disabled).toBeFalsy());
  await fireEvent.press(getByTestId('map-route-export-kml'));
  await waitFor(() => expect(saveRouteExportFile).toHaveBeenCalledTimes(2));
  const files = jest.mocked(saveRouteExportFile).mock.calls.map(call => call[0]);
  expect(files.map(file => file.filename.split('.').pop())).toEqual(['gpx', 'kml']);
  for (const [file, format] of [[files[0], 'gpx'], [files[1], 'kml']] as const) {
    expect(parseRouteFilePreview(file.content, format).linePoints.map(point => point.coord)).toEqual(['50,19', '50.005,19.006', '50.02,19.011', '50.03,19.03']);
  }
});

it('prevents estimated/stale/building/error and offline exports', async () => {
  const { getByTestId, rerender } = await render(<MapRouteExportButtons />);
  for (const change of [{ route: { ...route, isOptimal: false } }, { isBuilding: true }, { error: 'failed' }, { routeKey: null }, { transportMode: 'foot' as const }]) {
    await act(async () => { useRouteStore.setState({ ...built, ...change }); });
    expect(selectDownloadableMapRoute(useRouteStore.getState())).toBeNull();
    await fireEvent.press(getByTestId('map-route-export-gpx'));
  }
  await act(async () => { useRouteStore.setState(built); });
  mockOnline = false; await rerender(<MapRouteExportButtons />);
  await fireEvent.press(getByTestId('map-route-export-kml'));
  expect(saveRouteExportFile).not.toHaveBeenCalled();
});

it('rejects late geometry and disables export when exact bicycle profile changes', async () => {
  await act(async () => { useRouteStore.getState().setBikeType('road'); });
  expect(selectDownloadableMapRoute(useRouteStore.getState())).toBeNull()
  const stale = { routeKey: built.routeKey, rebuildRevision: useRouteStore.getState().rebuildRevision,
    coords: route.coordinates.map(p => [p.lng,p.lat] as [number,number]), distance:4000,duration:600,isOptimal:true,error:null }
  await act(async () => { useRouteStore.getState().publishRouteResult(stale); });
  expect(selectDownloadableMapRoute(useRouteStore.getState())).toBeNull()
  await act(async () => { useRouteStore.getState().publishRouteResult({ ...stale, routeKey:'bike:road-19,50|19.03,50.03' }); });
  expect(selectDownloadableMapRoute(useRouteStore.getState())?.distance).toBe(4000)
})

it.each(['offline', 'changed', 'unmount', 'tab switch'])('ignores a pending file handoff after %s', async reason => {
  let finish!: (ok: boolean) => void;
  jest.mocked(saveRouteExportFile).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const screen = await render(<MapRouteExportButtons />);
  await fireEvent.press(screen.getByTestId('map-route-export-gpx'));
  await waitFor(() => expect(saveRouteExportFile).toHaveBeenCalledTimes(1));
  const isCurrent = jest.mocked(saveRouteExportFile).mock.calls[0][2]!;
  expect(isCurrent()).toBe(true);
  if (reason === 'offline') {
    mockOnline = false;
    await screen.rerender(<MapRouteExportButtons />);
    mockOnline = true;
    await screen.rerender(<MapRouteExportButtons />);
  } else if (reason === 'tab switch') {
    // A previous tab stays mounted with the same route when navigating away.
    mockFocused = false;
    await screen.rerender(<MapRouteExportButtons />);
    expect(isCurrent()).toBe(false);
    mockFocused = true;
    await screen.rerender(<MapRouteExportButtons />);
  } else if (reason === 'changed') {
    await act(async () => { useRouteStore.setState({ route: { ...route } }); });
  } else {
    await screen.unmount();
  }
  expect(isCurrent()).toBe(false);
  await act(async () => { finish(false); });
  if (reason !== 'unmount') {
    expect(screen.queryByText('Не удалось сохранить файл.')).toBeNull();
    expect(screen.getByTestId('map-route-export-kml').props.accessibilityState?.disabled).toBeFalsy();
  }
});

it('reports failure for the current route only and allows retry', async () => {
  jest.mocked(saveRouteExportFile).mockRejectedValueOnce(new Error('share unavailable'));
  const screen = await render(<MapRouteExportButtons />);
  await fireEvent.press(screen.getByTestId('map-route-export-gpx'));
  expect(await screen.findByText('Не удалось сохранить файл.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('map-route-export-kml'));
  await waitFor(() => expect(saveRouteExportFile).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('Не удалось сохранить файл.')).toBeNull();
});
