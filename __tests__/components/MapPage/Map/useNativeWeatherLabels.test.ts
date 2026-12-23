/**
 * #2661 — native-сторона слоя «Погода»: общий контроллер в RN получает каждый
 * MAP_VIEWPORT, а в WebView уходит только патч `__metravelSetWeatherLabels`.
 */
import { act, renderHook } from '@testing-library/react-native';

import { useNativeWeatherLabels } from '@/components/MapPage/Map/useNativeWeatherLabels';
import { WEATHER_LABELS_CONFIG } from '@/utils/mapWeatherLabels';

jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({ useSafeAreaInsetsSafe: () => ({ top: 47 }) }));
jest.mock('@/config/mapWebLayers', () => ({
  getOwmApiKey: () => 'test-key',
  getActiveOverlayLayers: () => [{ id: 'weather-temp-labels', kind: 'weather-temp-labels', minZoom: 6 }],
  WEATHER_TEMP_LABELS_LAYER_ID: 'weather-temp-labels',
}));

const VIEWPORT = { bbox: { south: 53.75, west: 27.35, north: 54.05, east: 27.8 }, zoom: 11 };
const flush = async () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, WEATHER_LABELS_CONFIG.flushDelayMs + 30));
  });

describe('useNativeWeatherLabels', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ main: { temp: 9 } }) }));
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const setup = async () => {
    const inject = jest.fn();
    const containerSizeRef = { current: { width: 390, height: 844 } };
    const hook = await renderHook(() => useNativeWeatherLabels({ injectMapCommand: inject, containerSizeRef }));
    hook.result.current.onRendererReady();
    const patchCommands = () => inject.mock.calls.map(([script]) => String(script)).filter((s) => s.includes('__metravelSetWeatherLabels'));
    return { inject, hook, patchCommands };
  };

  it('does nothing until the weather overlay is enabled', async () => {
    const { hook, patchCommands } = await setup();
    hook.result.current.onViewport(VIEWPORT);
    hook.result.current.onOverlayToggle('osm-camping', true);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(patchCommands()).toHaveLength(0);
  });

  it('injects only a label patch and does not refetch for the same viewport', async () => {
    const { hook, patchCommands } = await setup();
    hook.result.current.onViewport(VIEWPORT);
    hook.result.current.onOverlayToggle('weather-temp-labels', true);
    await flush();
    await flush();
    const calls = fetchMock.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    expect(patchCommands().length).toBeGreaterThan(0);
    expect(patchCommands()[0]).toContain('"add":[');

    const commands = patchCommands().length;
    hook.result.current.onViewport(VIEWPORT);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(patchCommands()).toHaveLength(commands);
  });

  it('re-sends cached labels to a reloaded WebView without new requests', async () => {
    const { hook, patchCommands } = await setup();
    hook.result.current.onOverlayToggle('weather-temp-labels', true);
    hook.result.current.onViewport(VIEWPORT);
    await flush();
    await flush();
    const calls = fetchMock.mock.calls.length;
    const commands = patchCommands().length;
    hook.result.current.onRendererReset();
    hook.result.current.onRendererReady();
    hook.result.current.onViewport(VIEWPORT);
    expect(patchCommands()).toHaveLength(commands + 1);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it('publishes only matching renderer acknowledgement and clears on disable/reload', async () => {
    const { hook, patchCommands } = await setup();
    hook.result.current.onViewport(VIEWPORT);
    hook.result.current.onOverlayToggle('weather-temp-labels',true);
    await flush(); await flush();
    const revision=Number(/,(\d+)\)$/.exec(patchCommands().at(-1)!)?.[1]);
    expect(revision).toBeGreaterThan(0);
    const provenance={knownCount:1,unknownCount:0,earliest:1766000000,latest:1766000000};
    const reader=hook.result.current.weatherProvenance;
    expect(reader.getSnapshot().knownCount).toBe(0);
    hook.result.current.onRendererProvenance(revision-1,provenance);
    expect(reader.getSnapshot().knownCount).toBe(0);
    hook.result.current.onRendererProvenance(revision,provenance);
    expect(reader.getSnapshot()).toEqual(provenance);
    hook.result.current.onRendererReset();
    hook.result.current.onRendererProvenance(revision,provenance);
    expect(reader.getSnapshot().knownCount).toBe(0);
    hook.result.current.onOverlayToggle('weather-temp-labels',false);
    expect(reader.getSnapshot().knownCount).toBe(0);
  });

  it('ignores pre-move and pre-reload acknowledgements until the current settled revision, without provider refetch', async () => {
    const { hook, patchCommands } = await setup();
    const api = hook.result.current;
    api.onViewport(VIEWPORT);
    api.onOverlayToggle('weather-temp-labels',true);
    await flush(); await flush();
    const calls = fetchMock.mock.calls.length;
    const latestRevision=()=>Number(/,(\d+)\)$/.exec(patchCommands().at(-1)!)?.[1]);
    const first = latestRevision();
    const provenance={knownCount:1,unknownCount:0,earliest:1766000000,latest:1766000000};
    api.onRendererProvenance(first,provenance);
    expect(api.weatherProvenance.getSnapshot()).toEqual(provenance);
    api.onViewport(null);
    api.onRendererProvenance(first,provenance);
    expect(api.weatherProvenance.getSnapshot().knownCount).toBe(0);
    api.onViewport(VIEWPORT);
    const second = latestRevision();
    expect(second).toBeGreaterThan(first);
    api.onRendererProvenance(first,provenance);
    expect(api.weatherProvenance.getSnapshot().knownCount).toBe(0);
    api.onRendererProvenance(second,provenance);
    expect(api.weatherProvenance.getSnapshot()).toEqual(provenance);
    api.onRendererReset();
    api.onRendererReady();
    api.onRendererProvenance(second,provenance);
    expect(api.weatherProvenance.getSnapshot().knownCount).toBe(0);
    api.onViewport(VIEWPORT);
    const third = latestRevision();
    expect(third).toBeGreaterThan(second);
    api.onRendererReady(); // duplicate READY/onLoadEnd for the same document
    expect(latestRevision()).toBe(third);
    api.onRendererProvenance(third,provenance);
    expect(api.weatherProvenance.getSnapshot()).toEqual(provenance);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it('stops requesting after the overlay is turned off', async () => {
    const { hook } = await setup();
    hook.result.current.onOverlayToggle('weather-temp-labels', true);
    hook.result.current.onOverlayToggle('weather-temp-labels', false);
    const calls = fetchMock.mock.calls.length;
    hook.result.current.onViewport({ ...VIEWPORT, bbox: { south: 52, west: 23, north: 52.4, east: 23.5 } });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });
});
