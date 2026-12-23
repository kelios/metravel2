import { buildGpx, buildKml } from '@/utils/routeExport';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useElevation } from '@/components/map-core/useElevation';
import { buildOpenMeteoElevationQuery, requestOpenMeteoElevation } from '@/utils/openMeteoElevation';
import { addMissingRouteElevation } from '@/utils/routeFileElevation';
import { parseRouteFilePreview, calculateRouteDistanceKm } from '@/utils/routeFileParser';

// Coordinates from the reported Mullerthal KML: no third (altitude) column.
const kml = '<kml><Placemark><LineString><coordinates>6.421165551338548,49.81359681424817 6.4213452593462,49.81374392915242 6.421704675351262,49.813608929611405 6.422305490165834,49.81417488671207</coordinates></LineString></Placemark></kml>';
const originalFetch = global.fetch;
const fetchMock = jest.fn();
beforeEach(() => { global.fetch = fetchMock; fetchMock.mockReset(); });
afterAll(() => { global.fetch = originalFetch; });

it('builds a real KML profile without altering track geometry or distance; deduplicates concurrent requests', async () => {
  const preview = parseRouteFilePreview(kml, 'kml');
  expect(preview.elevationProfile).toEqual([]);
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ elevation: [165, 169, 161, 175] }) });
  const [result, duplicate] = await Promise.all([addMissingRouteElevation(preview), addMissingRouteElevation(preview)]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toContain('latitude=49.81360,49.81374,49.81361,49.81417&longitude=6.42117,6.42135,6.42170,6.42231');
  expect(result.elevationProfile.map((sample) => sample.elevationM)).toEqual([165, 169, 161, 175]);
  expect(duplicate).toEqual(result);
  expect(result.linePoints.map((point) => point.coord)).toEqual(preview.linePoints.map((point) => point.coord));
  expect(result.elevationProfile[3].distanceKm).toBeCloseTo(calculateRouteDistanceKm(preview.linePoints));
  expect(preview.linePoints.every((point) => point.elevation == null)).toBe(true);
});

it('uses recorded elevations including zero and below sea level without requests', async () => {
  const preview = { linePoints: [{ coord: '10,20', elevation: 0 }, { coord: '10.01,20', elevation: -5 }], elevationProfile: [] };
  const result = await addMissingRouteElevation(preview);
  expect(result.elevationProfile.map((sample) => sample.elevationM)).toEqual([0, -5]);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await addMissingRouteElevation(result)).toBe(result);
});

let failureIndex = 0;
it.each([
  { ok: false, status: 429 },
  { ok: true, json: async () => ({ elevation: [null, 200] }) },
  { ok: true, json: async () => ({ elevation: [200] }) },
])('keeps missing elevations honest and allows retry after provider failure: %p', async (response) => {
  const longitude = 21 + failureIndex++;
  const preview = { linePoints: [{ coord: `11,${longitude}` }, { coord: `11.01,${longitude}` }], elevationProfile: [] };
  fetchMock.mockResolvedValueOnce(response).mockResolvedValueOnce({ ok: true, json: async () => ({ elevation: [0, 210] }) });
  expect(await addMissingRouteElevation(preview)).toBe(preview);
  expect((await addMissingRouteElevation(preview)).elevationProfile).toHaveLength(2);
});

it('caps sampling at 60 while keeping both endpoints and full track distance', async () => {
  const preview = { linePoints: Array.from({ length: 500 }, (_, i) => ({ coord: `12,${22 + i * 0.0001}` })), elevationProfile: [] };
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ elevation: Array.from({ length: 60 }, (_, i) => 100 + i) }) });
  const result = await addMissingRouteElevation(preview);
  expect(result.linePoints).toHaveLength(500);
  expect(result.elevationProfile).toHaveLength(60);
  expect(result.elevationProfile[0].distanceKm).toBe(0);
  expect(result.elevationProfile[59].distanceKm).toBeCloseTo(calculateRouteDistanceKm(preview.linePoints));
});


it('round trips a synthesized two-dimensional KML like GPX and allows terrain fallback', async () => {
  const track: [number, number][] = [[19, 50], [19.1, 50.1]];
  const original = JSON.stringify(track);
  const kml = buildKml({ track }).content;
  expect(kml).toContain('<coordinates>19,50 19.1,50.1</coordinates>');
  const preview = parseRouteFilePreview(kml, 'kml');
  const gpxPreview = parseRouteFilePreview(buildGpx({ track }).content, 'gpx');
  expect(preview.linePoints).toEqual(gpxPreview.linePoints);
  expect(preview.elevationProfile).toEqual([]);
  expect(gpxPreview.elevationProfile).toEqual([]);
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ elevation: [203, 199] }) });
  const result = await addMissingRouteElevation(preview);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.elevationProfile.map((sample) => sample.elevationM)).toEqual([203, 199]);
  expect(preview.elevationProfile).toEqual([]);
  expect(JSON.stringify(track)).toBe(original);
});

it('preserves actual KML source altitudes including sea level and below sea level', async () => {
  const source = '<kml><Placemark><LineString><coordinates>19,50,0 19.1,50.1,123 19.2,50.2,-4</coordinates></LineString></Placemark></kml>';
  const preview = parseRouteFilePreview(source, 'kml');
  expect(preview.elevationProfile.map((sample) => sample.elevationM)).toEqual([0, 123, -4]);
  expect(await addMissingRouteElevation(preview)).toBe(preview);
  expect(fetchMock).not.toHaveBeenCalled();
});


it('shares the same sampled network request between file and actual planner, keeping original indices and distance (#5223)', async () => {
  const preview = { linePoints: [{ coord: '48,18' }, { coord: '48.01,18.01' }, { coord: '48.02,18.02' }], elevationProfile: [] };
  const coords: [number, number][] = [[18, 48], [18.01, 48.01], [18.02, 48.02]];
  let resolve!: (response: unknown) => void;
  fetchMock.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  const file = addMissingRouteElevation(preview);
  const onResult = jest.fn();
  const hook = await renderHook(() => useElevation({ coords, coordsKey: 'fixture-5223', enabled: true, transportMode: 'foot' }, onResult));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  await act(async () => { resolve({ ok: true, json: async () => ({ elevation: [10, 20, 15] }) }); });
  const result = await file;
  await waitFor(() => expect(onResult).toHaveBeenLastCalledWith(10, 5, [{ index: 0, elevationM: 10 }, { index: 1, elevationM: 20 }, { index: 2, elevationM: 15 }]));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.elevationProfile.map(sample => sample.elevationM)).toEqual([10, 20, 15]);
  expect(result.elevationProfile[2].distanceKm).toBeCloseTo(calculateRouteDistanceKm(preview.linePoints));
  await hook.unmount();
});

it('detaches an actual planner caller without aborting the file consumer of the same sampled request', async () => {
  const preview = { linePoints: [{ coord: '49,18' }, { coord: '49.01,18.01' }], elevationProfile: [] };
  const coords: [number, number][] = [[18, 49], [18.01, 49.01]];
  let resolve!: (response: unknown) => void;
  fetchMock.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  const file = addMissingRouteElevation(preview);
  const onResult = jest.fn();
  const hook = await renderHook(() => useElevation({ coords, coordsKey: 'fixture-detach-5223', enabled: true, transportMode: 'bike' }, onResult));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  const transportSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
  await hook.unmount();
  expect(transportSignal.aborted).toBe(false);
  resolve({ ok: true, json: async () => ({ elevation: [0, 7] }) });
  expect((await file).elevationProfile.map(sample => sample.elevationM)).toEqual([0, 7]);
  expect(onResult).toHaveBeenCalledTimes(1); // only the initial clearing, no late update
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('checks raw provider cardinality/type and aborts only after the final attached caller leaves', async () => {
  const query = buildOpenMeteoElevationQuery([[47, 18], [47.01, 18.01]])!;
  let resolve!: (response: unknown) => void;
  fetchMock.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  const a = new AbortController(), b = new AbortController();
  const first = requestOpenMeteoElevation(query, { signal: a.signal });
  const second = requestOpenMeteoElevation(query, { signal: b.signal, allowNewRequest: () => false });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  const transport = fetchMock.mock.calls[0][1].signal as AbortSignal;
  a.abort(); expect(await first).toEqual({ kind: 'unavailable' }); expect(transport.aborted).toBe(false);
  b.abort(); expect(await second).toEqual({ kind: 'unavailable' }); expect(transport.aborted).toBe(true);
  resolve({ ok: true, json: async () => ({ elevation: [10, 15] }) });
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ elevation: [10, '15'] }) });
  expect(await requestOpenMeteoElevation(query)).toEqual({ kind: 'unavailable' });
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ elevation: [10, 15, 20] }) });
  expect(await requestOpenMeteoElevation(query)).toEqual({ kind: 'unavailable' });
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ elevation: [10, 15] }) });
  expect(await requestOpenMeteoElevation(query)).toEqual({ kind: 'ready', elevations: [10, 15] });
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

it('reuses raw elevations but never cached indices from a different invalid-hole layout (#5223)', async () => {
  const a: [number, number] = [18, 46];
  const b: [number, number] = [18.01, 46.01];
  const invalid: [number, number] = [NaN, NaN];
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ elevation: [12, 22] }) });
  // Seed the same raw coordinates through the real file consumer so the test
  // is independent of the planner's existing new-request throttle.
  await addMissingRouteElevation({ linePoints: [{ coord: '46,18' }, { coord: '46.01,18.01' }], elevationProfile: [] });
  const first = jest.fn();
  const second = jest.fn();
  const hookA = await renderHook(() => useElevation({ coords: [a, invalid, b], coordsKey: 'fixture-holes-a', transportMode: 'foot', enabled: true }, first));
  await waitFor(() => expect(first).toHaveBeenLastCalledWith(10, 0, [{ index: 0, elevationM: 12 }, { index: 2, elevationM: 22 }]));
  const hookB = await renderHook(() => useElevation({ coords: [invalid, a, b], coordsKey: 'fixture-holes-b', transportMode: 'foot', enabled: true }, second));
  await waitFor(() => expect(second).toHaveBeenLastCalledWith(10, 0, [{ index: 1, elevationM: 12 }, { index: 2, elevationM: 22 }]));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await hookA.unmount();
  await hookB.unmount();
});
