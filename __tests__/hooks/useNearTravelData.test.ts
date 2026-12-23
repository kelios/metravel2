import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { useNearTravelData } from '@/hooks/useNearTravelData';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';

jest.mock('@/utils/fetchWithTimeout', () => ({
  fetchWithTimeout: jest.fn(),
}));

const mockedFetchWithTimeout = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;

const responseWithJson = (payload: unknown): Response => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  text: jest.fn(async () => JSON.stringify(payload)),
} as unknown as Response);

const travelCard = (id: number) => ({
  id,
  title: `Travel ${id}`,
  url: `/travels/travel-${id}`,
  slug: `travel-${id}`,
  countryName: 'Polska',
  cityName: 'Kraków',
  year: 2026,
  rating: 4.8,
  media: {
    cover: {
      id,
      src: `/travel-image/${id}/`,
    },
  },
});

const makeWrapper = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
};

describe('useNearTravelData canonical /near/ adapter path', () => {
  beforeEach(() => {
    mockedFetchWithTimeout.mockReset();
  });

  it('unwraps the canonical envelope, normalizes card fields, and exposes at most six items', async () => {
    mockedFetchWithTimeout.mockResolvedValueOnce(responseWithJson({
      count: 59,
      next: '/api/travels/384/near/?page=2&perPage=6',
      previous: null,
      results: Array.from({ length: 8 }, (_, index) => travelCard(index + 1)),
    }));

    const { result } = await renderHook(
      () => useNearTravelData(384),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isError).toBe(false);
    expect(result.current.travelsNear).toHaveLength(6);
    expect(result.current.settledWithoutNeighbors).toBe(false);
    expect(result.current.displayedTravels).toHaveLength(6);
    expect(result.current.travelsNear[0]).toMatchObject({
      id: 1,
      name: 'Travel 1',
      slug: 'travel-1',
      countryName: 'Polska',
      cityName: 'Kraków',
      year: 2026,
      rating: 4.8,
      travel_image_thumb_url: '/travel-image/1/',
      travel_image_thumb_small_url: '/travel-image/1/',
      media: { cover: { id: 1, src: '/travel-image/1/' } },
    });
    expect(mockedFetchWithTimeout).toHaveBeenCalledWith(
      expect.stringContaining('/travels/384/near/?page=1&perPage=6'),
      expect.objectContaining({ signal: expect.any(Object) }),
      expect.any(Number),
      {},
    );
  });

  it('keeps a valid empty envelope as the empty state', async () => {
    mockedFetchWithTimeout.mockResolvedValueOnce(responseWithJson({
      count: 0,
      next: null,
      previous: null,
      results: [],
    }));

    const { result } = await renderHook(
      () => useNearTravelData(384),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isError).toBe(false);
    expect(result.current.travelsNear).toEqual([]);
    expect(result.current.displayedTravels).toEqual([]);
    expect(result.current.settledWithoutNeighbors).toBe(true);
  });

  it('does not release navigation reserve while the only Nearby observer is disabled or awaits its real GET', async () => {
    let finish!: (response: Response) => void;
    mockedFetchWithTimeout.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { result, rerender } = await renderHook(
      ({ enabled }) => useNearTravelData(998, undefined, enabled),
      { initialProps: { enabled: false }, wrapper: makeWrapper() },
    );
    expect(result.current.settledWithoutNeighbors).toBe(false);
    expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    await act(async () => { rerender({ enabled: true }); });
    await waitFor(() => expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1));
    expect(mockedFetchWithTimeout).toHaveBeenCalledWith(
      expect.stringContaining('/travels/998/near/?page=1&perPage=6'),
      expect.any(Object), expect.any(Number), {},
    );
    expect(result.current.settledWithoutNeighbors).toBe(false);
    await act(async () => finish(responseWithJson({ count: 0, next: null, previous: null, results: [] })));
    await waitFor(() => expect(result.current.settledWithoutNeighbors).toBe(true));
  });

  it('builds a map marker from representative compact-card coordinates', async () => {
    mockedFetchWithTimeout.mockResolvedValueOnce(responseWithJson({
      count: 1,
      next: null,
      previous: null,
      results: [{ ...travelCard(1), lat: 50.061, lng: 19.938 }],
    }));

    const { result } = await renderHook(
      () => useNearTravelData(384),
      { wrapper: makeWrapper() },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.mapPoints).toEqual([
      expect.objectContaining({ id: '1-0', coord: '50.061,19.938', address: 'Travel 1' }),
    ]);
  });

  it('normalizes embedded aliases at the query boundary and requests missing travel ids only once (#5225)', async () => {
    mockedFetchWithTimeout
      .mockResolvedValueOnce(responseWithJson({ count: 4, next: null, previous: null, results: [
        { ...travelCard(1), travel_points: [{ coordinates: [0, 0], title: 'Zero', image: '/point/1', category_name: 'Park', article_url: '/travels/travel-1' }] },
        { ...travelCard(2), points: [null, { coord: '50broken,19' }], travelAddress: [{ coord: '49,18' }] },
        travelCard(3), travelCard(3),
      ] }))
      .mockResolvedValueOnce(responseWithJson({ results: [{ id: 21, travel_id: 2, coord: '49,18', title: 'Fallback' }] }));
    const { result } = await renderHook(() => useNearTravelData(384, undefined, true, { enabled: true, origin: { lat: 50, lng: 19 } }), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.mapPoints).toHaveLength(2));
    expect(result.current.mapPoints[0]).toMatchObject({ id: '1-0', coord: '0,0', address: 'Zero', travelImageThumbUrl: '/point/1', categoryName: 'Park', articleUrl: '/travels/travel-1' });
    expect(result.current.mapPoints[1]).toMatchObject({ id: '21', coord: '49,18', travelId: 2 });
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
    expect(new URL(String(mockedFetchWithTimeout.mock.calls[1][0])).searchParams.get('travel_ids')).toBe('2,3');
  });

  it('keeps the travel id on batch map points for the popup stack (#1960)', async () => {
    mockedFetchWithTimeout
      .mockResolvedValueOnce(responseWithJson({
        count: 1,
        next: null,
        previous: null,
        results: [travelCard(301)],
      }))
      .mockResolvedValueOnce(responseWithJson({ results: [
        {
          id: 11,
          coord: '50.061,19.938',
          title: 'Nearby route',
          travel_id: 301,
          urlTravel: 'https://metravel.by/travels/travel-301',
        },
      ] }));

    const { result } = await renderHook(
      () => useNearTravelData(384, undefined, true, {
        enabled: true,
        origin: { lat: 50.05, lng: 19.94 },
      }),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.mapPoints).toHaveLength(1));
    expect(result.current.mapPoints[0]).toEqual(
      expect.objectContaining({
        urlTravel: 'https://metravel.by/travels/travel-301',
        travelId: 301,
      }),
    );
  });

  it('fetches no points in cards mode and aborts the single map request on close', async () => {
    const origin = { lat: 50.05, lng: 19.94 };
    let finishRequest!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { finishRequest = resolve; });
    mockedFetchWithTimeout
      .mockResolvedValueOnce(responseWithJson({
        count: 6,
        next: null,
        previous: null,
        results: Array.from({ length: 6 }, (_, index) => travelCard(index + 1)),
      }))
      .mockReturnValueOnce(pending);

    const { result, rerender } = await renderHook(
      ({ open }) => useNearTravelData(384, undefined, true, { enabled: open, origin }),
      { wrapper: makeWrapper(), initialProps: { open: false } },
    );
    await waitFor(() => expect(result.current.travelsNear).toHaveLength(6));
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);

    await rerender({ open: true });
    await waitFor(() => expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2));
    const [url, options] = mockedFetchWithTimeout.mock.calls[1];
    expect(new URL(String(url)).searchParams.get('travel_ids')).toBe('1,2,3,4,5,6');
    expect(String(url)).toContain('/nearby-map-points/');
    expect(options?.signal?.aborted).toBe(false);

    await rerender({ open: false });
    expect(options?.signal?.aborted).toBe(true);
    await act(async () => {
      finishRequest(responseWithJson({ results: [{ id: 11, travel_id: 1, lat: 50, lng: 19 }] }));
      await pending;
    });
    expect(result.current.mapPoints).toEqual([]);
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a bare results array', []],
    ['an envelope with malformed results', {
      count: 59,
      next: null,
      previous: null,
      results: null,
    }],
    ['an inconsistent empty envelope', {
      count: 59,
      next: '/api/travels/384/near/?page=2&perPage=6',
      previous: null,
      results: [],
    }],
    ['an envelope with an unsafe nullable card field', {
      count: 1,
      next: null,
      previous: null,
      results: [{ ...travelCard(1), countryName: null }],
    }],
    ['an envelope with a malformed cover source', {
      count: 1,
      next: null,
      previous: null,
      results: [{ ...travelCard(1), media: { cover: { src: 42 } } }],
    }],
  ])('surfaces %s as a query error instead of an empty list', async (_case, payload) => {
    mockedFetchWithTimeout.mockResolvedValueOnce(responseWithJson(payload));

    const { result } = await renderHook(
      () => useNearTravelData(384),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(result.current.error).toMatchObject({
      status: 502,
      data: { code: 'INVALID_NEAR_TRAVELS_RESPONSE' },
    });
    expect(result.current.travelsNear).toEqual([]);
  });

  it('surfaces a transport error instead of an empty list', async () => {
    const transportError = new TypeError('Network request failed');
    mockedFetchWithTimeout.mockRejectedValueOnce(transportError);

    const { result } = await renderHook(
      () => useNearTravelData(384),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(result.current.error).toBe(transportError);
    expect(result.current.travelsNear).toEqual([]);
  });
});
