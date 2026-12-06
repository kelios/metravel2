// #3598: старт/финиш проверяются настоящим валидатором дистанции — и при
// добавлении, и при замене; отказ возвращается вызывающему, а не только пишется
// в `error`, который виден лишь в «Итоге маршрута» при двух точках.
import { act } from 'react';
import { useRouteStore } from '@/stores/routeStore';

const MINSK = { lat: 53.9006, lng: 27.559 };
const NEAR_MINSK = { lat: 53.9007, lng: 27.5591 }; // ~13 м
const BORISOV = { lat: 54.2279, lng: 28.505 };
const ZHODINO = { lat: 54.0985, lng: 28.3331 };

const summary = () => useRouteStore.getState().points.map((p) => [p.type, p.address]);

beforeEach(() => {
  useRouteStore.setState({ mode: 'route', points: [], route: null, error: null, isBuilding: false });
});

describe('routeStore endpoint validation (#3598)', () => {
  it('rejects a finish on top of the start, reports why and keeps the route', () => {
    let result: ReturnType<ReturnType<typeof useRouteStore.getState>['setEndpoint']> | undefined;
    act(() => {
      useRouteStore.getState().setEndpoint('start', MINSK, 'Минск');
      result = useRouteStore.getState().setEndpoint('end', NEAR_MINSK, 'Рядом');
    });

    expect(result).toEqual({ ok: false, error: expect.stringContaining('Минск') });
    expect(summary()).toEqual([['start', 'Минск']]);
    expect(useRouteStore.getState().error).toBe((result as { error: string }).error);
  });

  it('canSetEndpoint mirrors setEndpoint: no finish on the start, a distant finish is fine', () => {
    act(() => {
      useRouteStore.getState().setEndpoint('start', MINSK, 'Минск');
    });
    expect(useRouteStore.getState().canSetEndpoint('end', NEAR_MINSK)).toBe(false);
    expect(useRouteStore.getState().canSetEndpoint('end', BORISOV)).toBe(true);
    // Замена самого старта рядом с ним же — допустима: сравнивается с остальными точками.
    expect(useRouteStore.getState().canSetEndpoint('start', NEAR_MINSK)).toBe(true);
  });

  it('replacing the finish with the start location is rejected (updatePoint used to bypass the check)', () => {
    let result: { ok: boolean } | undefined;
    act(() => {
      useRouteStore.getState().setEndpoint('start', MINSK, 'Минск');
      useRouteStore.getState().setEndpoint('end', BORISOV, 'Борисов');
      result = useRouteStore.getState().setEndpoint('end', NEAR_MINSK, 'Рядом');
    });

    expect(result).toEqual({ ok: false, error: expect.any(String) });
    expect(summary()).toEqual([['start', 'Минск'], ['end', 'Борисов']]);
  });

  it('reports a rejected form edit without mutating its previously confirmed route', () => {
    const { setEndpoint } = useRouteStore.getState();
    act(() => {
      setEndpoint('start', MINSK, 'Минск');
      setEndpoint('end', BORISOV, 'Борисов');
    });
    const confirmedState = useRouteStore.getState();
    act(() => {
      expect(setEndpoint('end', NEAR_MINSK, 'Рядом', { preserveRouteOnReject: true }))
        .toEqual({ ok: false, error: expect.any(String) });
    });
    expect(useRouteStore.getState()).toBe(confirmedState);
  });

  it('a successful replacement clears a previous rejection', () => {
    act(() => {
      useRouteStore.getState().setEndpoint('start', MINSK, 'Минск');
      useRouteStore.getState().setEndpoint('end', NEAR_MINSK, 'Рядом');
    });
    expect(useRouteStore.getState().error).toBeTruthy();
    act(() => {
      useRouteStore.getState().setEndpoint('start', ZHODINO, 'Жодино');
    });
    expect(useRouteStore.getState().error).toBeNull();
  });

  it('a rejected third point leaves the previous finish as the finish', () => {
    act(() => {
      useRouteStore.getState().addPoint(MINSK, 'Минск');
      useRouteStore.getState().addPoint(BORISOV, 'Борисов');
    });
    let result: { ok: boolean } | undefined;
    act(() => {
      result = useRouteStore.getState().addPoint({ lat: 54.2280, lng: 28.5051 }, 'Борисов-2');
    });

    expect(result?.ok).toBe(false);
    expect(summary()).toEqual([['start', 'Минск'], ['end', 'Борисов']]);
  });

  it('a third accepted point becomes the finish and the old finish a waypoint', () => {
    act(() => {
      useRouteStore.getState().addPoint(MINSK, 'Минск');
      useRouteStore.getState().addPoint(ZHODINO, 'Жодино');
      useRouteStore.getState().addPoint(BORISOV, 'Борисов');
    });
    expect(summary()).toEqual([['start', 'Минск'], ['waypoint', 'Жодино'], ['end', 'Борисов']]);
  });

  it('drops old waypoints only on an accepted replacement', () => {
    const { addPoint, setEndpoint } = useRouteStore.getState();
    addPoint(MINSK, 'Минск');
    addPoint(ZHODINO, 'Жодино');
    addPoint(BORISOV, 'Борисов');
    const previousPoints = useRouteStore.getState().points;

    expect(setEndpoint('end', NEAR_MINSK, 'Рядом', { clearWaypoints: true }).ok).toBe(false);
    expect(useRouteStore.getState().points).toBe(previousPoints);
    expect(setEndpoint('end', ZHODINO, 'Жодино', { clearWaypoints: true }).ok).toBe(true);
    expect(summary()).toEqual([['start', 'Минск'], ['end', 'Жодино']]);
  });

  it('only replaces the route from the current location if the destination is accepted', () => {
    const { addPoint, startRouteTo } = useRouteStore.getState();
    addPoint(BORISOV, 'Борисов');
    addPoint(ZHODINO, 'Жодино');
    const previousPoints = useRouteStore.getState().points;
    const user = { coordinates: MINSK, address: 'Минск' };

    expect(startRouteTo({ coordinates: NEAR_MINSK, address: 'Рядом' }, user)).toEqual({
      ok: false, error: expect.stringContaining('Минск'),
    });
    expect(useRouteStore.getState().points).toBe(previousPoints);
    expect(startRouteTo({ coordinates: BORISOV, address: 'Борисов' }, user)).toEqual({ ok: true });
    expect(summary()).toEqual([['start', 'Минск'], ['end', 'Борисов']]);
  });
});
