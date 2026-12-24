import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useTravelDetails } from '@/hooks/useTravelDetails';
import { Platform } from 'react-native';
import { restoreWindowStubs, stubWindowProperties } from '../helpers/windowStubs';
import { TravelLoaderDataContext } from '@/components/travel/details/travelLoaderData';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(),
}));

jest.mock('@tanstack/react-query', () => {
  const actual = jest.requireActual('@tanstack/react-query');
  return {
    ...actual,
    useQuery: jest.fn(),
    useQueryClient: jest.fn(),
  };
});

jest.mock('@/api/travelDetailsQueries', () => ({
  fetchTravel: jest.fn(),
  fetchTravelBySlug: jest.fn(),
}));

jest.mock('@/api/travelsNormalize', () => ({
  normalizeTravelItem: jest.fn((d: any) => d),
}));

const useLocalSearchParams = jest.requireMock('expo-router').useLocalSearchParams as jest.Mock;
const { useQuery } = jest.requireMock('@tanstack/react-query');
const { useQueryClient } = jest.requireMock('@tanstack/react-query');
const { fetchTravel, fetchTravelBySlug } = jest.requireMock('@/api/travelDetailsQueries');

// Captures the queryFn passed to useQuery so tests can invoke it directly.
let capturedQueryFn: ((...args: any[]) => Promise<any>) | null = null;

describe('useTravelDetails', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    resetAuthStoreForTests();
    useAuthStore.setState({ authReady: true });
    capturedQueryFn = null;
    (useQueryClient as jest.Mock).mockReturnValue({ setQueryData: jest.fn() });

    // Default mock: capture queryFn for assertions, return loading state.
    // We don't call queryFn inside the mock to avoid async complexity —
    // instead tests invoke it directly when they need to verify fetch routing.
    (useQuery as jest.Mock).mockImplementation(({ queryFn }: any) => {
      capturedQueryFn = queryFn;
      return {
        data: undefined,
        isLoading: true,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    });
  });

  afterEach(() => {
    // Some tests override Platform.OS; reset to avoid cross-test leaks.
    (Platform.OS as any) = originalPlatform;
    resetAuthStoreForTests();
    jest.useRealTimers();
    restoreWindowStubs();
  });

  it('treats numeric param as id and calls fetchTravel', async () => {
    useLocalSearchParams.mockReturnValue({ param: '123' });
    (fetchTravel as jest.Mock).mockImplementation((id: number) => ({ id }));
    (fetchTravelBySlug as jest.Mock).mockImplementation(() => {
      throw new Error('should not be called for numeric id');
    });

    const { result } = await renderHook(() => useTravelDetails());

    expect(result.current.isId).toBe(true);

    // Invoke the captured queryFn to verify it routes to fetchTravel
    const data = await capturedQueryFn!();
    expect(fetchTravel).toHaveBeenCalledWith(123, { signal: undefined });
    expect(data).toEqual({ id: 123 });
  });

  it('treats non-numeric param as slug and calls fetchTravelBySlug', async () => {
    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (fetchTravelBySlug as jest.Mock).mockImplementation((slug: string) => ({ slug }));
    (fetchTravel as jest.Mock).mockImplementation(() => {
      throw new Error('should not be called for slug');
    });

    const { result } = await renderHook(() => useTravelDetails());

    expect(result.current.isId).toBe(false);
    expect(result.current.slug).toBe('awesome-trip');

    const data = await capturedQueryFn!();
    expect(fetchTravelBySlug).toHaveBeenCalledWith('awesome-trip', { signal: undefined });
    expect(data).toEqual({ slug: 'awesome-trip' });
  });

  it('uses meaningful preloaded travel as initialData on web (no extra await needed)', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: 'awesome-trip',
          name: 'Trip',
          description: '<p>Full text</p>',
          gallery: [],
          travelAddress: [{ id: 1, name: 'Point' }],
          coordsMeTravel: [],
        },
        slug: 'awesome-trip',
        isId: false,
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });

    (useQuery as jest.Mock).mockImplementation(({ queryFn, initialData }: any) => {
      capturedQueryFn = queryFn;
      return {
        data: initialData,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    });

    const { result } = await renderHook(() => useTravelDetails());

    expect(result.current.isId).toBe(false);
    expect(result.current.slug).toBe('awesome-trip');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.travel).toEqual({
      id: 498,
      slug: 'awesome-trip',
      name: 'Trip',
      description: '<p>Full text</p>',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [],
    });

    // Initial data is consumed after React Query receives it, so stale preload
    // cannot leak into the next travel page.
    await waitFor(() => {
      expect((global as any).window.__metravelTravelPreload).toBeUndefined();
    });
  });

  it('does not refetch a fresh static web preload in the background', async () => {
    (Platform.OS as any) = 'web';
    const requestIdleCallback = jest.fn((callback: () => void) => {
      callback();
      return 1;
    });
    const setQueryData = jest.fn();
    (useQueryClient as jest.Mock).mockReturnValue({ setQueryData });
    stubWindowProperties({
      requestIdleCallback,
      cancelIdleCallback: jest.fn(),
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: 'awesome-trip',
          name: 'Trip',
          description: '<p>Static text</p>',
          gallery: [{ id: 7, url: '/gallery/7.webp', caption: '' }],
          travelAddress: [],
          coordsMeTravel: [],
        },
        slug: 'awesome-trip',
        isId: false,
      },
    });
    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (useQuery as jest.Mock).mockImplementation(({ queryFn, initialData }: any) => {
      capturedQueryFn = queryFn;
      return {
        data: initialData,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    });

    await renderHook(() => useTravelDetails());

    expect(requestIdleCallback).not.toHaveBeenCalled();
    expect(fetchTravel).not.toHaveBeenCalled();
    expect(setQueryData).not.toHaveBeenCalled();
  });

  it('hydrates instantly from a partial-media preload and forces a background backfill fetch', async () => {
    (Platform.OS as any) = 'web';
    let capturedConfig: any = null;
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: 'awesome-trip',
          name: 'Trip',
          description: '<p>Full text</p>',
          gallery: [{ id: 7, url: '/gallery/7.webp', caption: '' }],
          travelAddress: [{ id: 1, name: 'Point' }],
          coordsMeTravel: [],
          // Only the hero cover manifest survives the SSG trim (#1479); the
          // full gallery/address/body manifest is fetched in the background.
          media: { cover: { id: 1, dominant_color: '#abc' } },
        },
        slug: 'awesome-trip',
        isId: false,
        mediaPartial: true,
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });

    (fetchTravelBySlug as jest.Mock).mockImplementation((slug: string) => ({
      slug,
      media: { cover: {}, gallery: [{ id: 7 }], article_body: {}, address_images: {} },
    }));
    (fetchTravel as jest.Mock).mockImplementation(() => {
      throw new Error('should not be called for slug');
    });

    (useQuery as jest.Mock).mockImplementation((config: any) => {
      capturedConfig = config;
      capturedQueryFn = config.queryFn;
      return {
        data: config.initialData,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    });

    const { result, unmount } = await renderHook(() => useTravelDetails());

    // (a) First paint hydrates instantly from the partial preload (initialData).
    expect(result.current.isLoading).toBe(false);
    expect(result.current.travel).toMatchObject({ id: 498, slug: 'awesome-trip' });

    // (b) The query is configured to force exactly one background refetch on
    // mount so the full media manifest backfills.
    expect(capturedConfig.refetchOnMount).toBe('always');

    // And the queryFn reaches the network (does NOT re-consume the partial
    // preload), so gallery/address/body manifests upgrade to their full forms.
    const backfilled = await capturedQueryFn!();
    expect(fetchTravelBySlug).toHaveBeenCalledWith('awesome-trip', { signal: undefined });
    expect(backfilled.media.gallery).toEqual([{ id: 7 }]);

    // The marker is consumed after the first mount. Returning to the same route
    // in this document must not schedule a second forced backfill.
    await waitFor(() => {
      expect((global as any).window.__metravelTravelPreload).toBeUndefined();
    });
    await unmount();
    await renderHook(() => useTravelDetails());
    expect(capturedConfig.refetchOnMount).toBe(false);
    expect(fetchTravelBySlug).toHaveBeenCalledTimes(1);
  });

  it('hydrates and backfills a partial preload for a numeric fallback route', async () => {
    (Platform.OS as any) = 'web';
    let capturedConfig: any = null;
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: '',
          name: 'Travel without a slug',
          description: '<p>Full text</p>',
          gallery: [{ id: 7, url: '/gallery/7.webp', caption: '' }],
          travelAddress: [{ id: 1, name: 'Point' }],
          coordsMeTravel: [],
          media: { cover: { id: 1, dominant_color: '#abc' } },
        },
        slug: '498',
        isId: true,
        mediaPartial: true,
      },
    });
    useLocalSearchParams.mockReturnValue({ param: '498' });
    (fetchTravel as jest.Mock).mockResolvedValue({
      id: 498,
      media: { cover: {}, gallery: [{ id: 7 }], article_body: {}, address_images: {} },
    });
    (useQuery as jest.Mock).mockImplementation((config: any) => {
      capturedConfig = config;
      capturedQueryFn = config.queryFn;
      return {
        data: config.initialData,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    });

    const { result } = await renderHook(() => useTravelDetails());

    expect(result.current.isId).toBe(true);
    expect(result.current.travel).toMatchObject({ id: 498, name: 'Travel without a slug' });
    expect(capturedConfig.refetchOnMount).toBe('always');
    await expect(capturedQueryFn!()).resolves.toMatchObject({ id: 498 });
    expect(fetchTravel).toHaveBeenCalledWith(498, { signal: undefined });
    expect(fetchTravelBySlug).not.toHaveBeenCalled();
  });

  it('keeps partial preload content visible when the background media backfill fails', async () => {
    (Platform.OS as any) = 'web';
    const backfillError = new Error('network unavailable');
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: 'awesome-trip',
          name: 'Trip',
          description: '<p>Full text</p>',
          gallery: [{ id: 7, url: '/gallery/7.webp', caption: '' }],
          travelAddress: [{ id: 1, name: 'Point' }],
          coordsMeTravel: [],
          media: { cover: { id: 1, dominant_color: '#abc' } },
        },
        slug: 'awesome-trip',
        isId: false,
        mediaPartial: true,
      },
    });
    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (useQuery as jest.Mock).mockImplementation((config: any) => ({
      data: config.initialData,
      isLoading: false,
      isError: true,
      error: backfillError,
      refetch: jest.fn(),
    }));

    const { result } = await renderHook(() => useTravelDetails());

    expect(result.current.travel).toMatchObject({ id: 498, slug: 'awesome-trip' });
    expect(result.current.isError).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('keeps a query error fatal when a partial marker has no usable preload content', async () => {
    (Platform.OS as any) = 'web';
    const initialError = new Error('travel unavailable');
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {},
        slug: 'awesome-trip',
        isId: false,
        mediaPartial: true,
      },
    });
    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (useQuery as jest.Mock).mockImplementation((config: any) => ({
      data: config.initialData,
      isLoading: false,
      isError: true,
      error: initialError,
      refetch: jest.fn(),
    }));

    const { result } = await renderHook(() => useTravelDetails());

    expect(result.current.travel).toBeUndefined();
    expect(result.current.isError).toBe(true);
    expect(result.current.error).toBe(initialError);
  });

  it('skips preload polling in queryFn once initialData has consumed the preload', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: 'awesome-trip',
          name: 'Trip',
          description: '<p>Full text</p>',
          gallery: [],
          travelAddress: [{ id: 1, name: 'Point' }],
          coordsMeTravel: [],
        },
        slug: 'awesome-trip',
        isId: false,
      },
      __metravelTravelPreloadScriptLoaded: true,
      __metravelTravelPreloadTargetPath: '/travels/awesome-trip',
      __metravelTravelPreloadPending: true,
      __metravelTravelPreloadPromise: new Promise<void>(() => {
        // never resolves; queryFn must not wait for it after initialData
      }),
    });

    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({ slug: 'awesome-trip', from: 'network' });

    (useQuery as jest.Mock).mockImplementation(({ queryFn, initialData }: any) => {
      capturedQueryFn = queryFn;
      return {
        data: initialData,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    });

    await renderHook(() => useTravelDetails());

    await waitFor(() => {
      expect((global as any).window.__metravelTravelPreload).toBeUndefined();
    });

    const result = await Promise.race([
      capturedQueryFn!().then((data) => ({ status: 'resolved', data })),
      new Promise((resolve) => setTimeout(() => resolve({ status: 'timeout' }), 50)),
    ]);

    expect(result).toEqual({
      status: 'resolved',
      data: { slug: 'awesome-trip', from: 'network' },
    });
    expect(fetchTravelBySlug).toHaveBeenCalledWith('awesome-trip', { signal: undefined });
  });

  it('ignores sparse preloaded travel payloads and falls back to fetchTravelBySlug', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          description: '<p>Only detail payload</p>',
          gallery: [{ url: 'https://metravel.by/media/test.jpg' }],
        },
        slug: 'awesome-trip',
        isId: false,
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({
      id: 498,
      slug: 'awesome-trip',
      name: 'Awesome Trip',
      userName: 'Julia',
    });

    await renderHook(() => useTravelDetails());

    const data = await capturedQueryFn!();
    expect(fetchTravelBySlug).toHaveBeenCalledWith('awesome-trip', { signal: undefined });
    expect(data).toEqual({
      id: 498,
      slug: 'awesome-trip',
      name: 'Awesome Trip',
      userName: 'Julia',
    });
    // Sparse non-direct preload is still consumed so it cannot poison future navigations.
    expect((global as any).window.__metravelTravelPreload).toBeUndefined();
  });

  it('reuses direct-api preload payloads even when they miss optional detail arrays', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: 'awesome-trip',
          name: 'Awesome Trip',
          description: '<p>Full text</p>',
        },
        slug: 'awesome-trip',
        isId: false,
        source: 'direct-api',
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({ slug: 'awesome-trip', from: 'network' });

    await renderHook(() => useTravelDetails());

    const data = await capturedQueryFn!();
    expect(fetchTravelBySlug).not.toHaveBeenCalled();
    expect(data).toEqual({
      id: 498,
      slug: 'awesome-trip',
      name: 'Awesome Trip',
      description: '<p>Full text</p>',
    });
    expect((global as any).window.__metravelTravelPreload).toEqual(
      expect.objectContaining({ source: 'direct-api' })
    );
  });

  it('waits briefly for bootstrap preload and uses it when full detail fields arrive', async () => {
    jest.useFakeTimers();
    (Platform.OS as any) = 'web';
    let resolveBootstrap: (() => void) | null = null;

    stubWindowProperties({
      __metravelTravelPreloadScriptLoaded: true,
      __metravelTravelPreloadTargetPath: '/travels/awesome-trip',
      __metravelTravelPreloadPending: true,
      __metravelTravelPreloadPromise: new Promise<void>((resolve) => {
        resolveBootstrap = resolve;
      }),
    });

    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({ slug: 'awesome-trip', from: 'network' });

    await renderHook(() => useTravelDetails());

    const queryPromise = capturedQueryFn!();

    setTimeout(() => {
      stubWindowProperties({ __metravelTravelPreload: {
        data: {
          id: 503,
          slug: 'awesome-trip',
          name: 'Trip',
          description: '<p>Bootstrap detail text</p>',
          gallery: [],
          travelAddress: [{ id: 1, name: 'Point' }],
          coordsMeTravel: [],
        },
        slug: 'awesome-trip',
        isId: false,
      }, __metravelTravelPreloadPending: false });
      resolveBootstrap?.();
    }, 100);

    await act(async () => {
      jest.advanceTimersByTime(120);
      await Promise.resolve();
      await Promise.resolve();
    });

    const data = await queryPromise;
    expect(data).toEqual({
      id: 503,
      slug: 'awesome-trip',
      name: 'Trip',
      description: '<p>Bootstrap detail text</p>',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [],
    });
    expect(fetchTravelBySlug).not.toHaveBeenCalled();

    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('does not block on a stale preload from another page during SPA navigation', async () => {
    (Platform.OS as any) = 'web';

    // Globals left over from an earlier direct load of a DIFFERENT travel.
    // __metravelTravelPreloadScriptLoaded is sticky-true and the bootstrap
    // promise never resolves for the travel we're navigating to now. The query
    // must fetch immediately instead of blocking on that stale promise.
    stubWindowProperties({
      __metravelTravelPreloadScriptLoaded: true,
      __metravelTravelPreloadTargetPath: '/travels/first-loaded-trip',
      __metravelTravelPreloadPending: true,
      __metravelTravelPreloadPromise: new Promise<void>(() => {
        /* never resolves */
      }),
    });

    useLocalSearchParams.mockReturnValue({ param: 'second-trip' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({ slug: 'second-trip', from: 'network' });

    await renderHook(() => useTravelDetails());

    const data = await capturedQueryFn!();

    expect(fetchTravelBySlug).toHaveBeenCalledWith('second-trip', { signal: undefined });
    expect(data).toEqual({ slug: 'second-trip', from: 'network' });
  });

  it('falls back to fetchTravelBySlug when preload has identity but misses detail fields', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 498,
          slug: 'awesome-trip',
          name: 'Trip',
          travelAddress: [],
        },
        slug: 'awesome-trip',
        isId: false,
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'awesome-trip' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({
      id: 777,
      slug: 'awesome-trip',
      name: 'Fetched detail travel',
      description: '',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
    });

    await renderHook(() => useTravelDetails());

    const data = await capturedQueryFn!();
    expect(fetchTravelBySlug).toHaveBeenCalledWith('awesome-trip', { signal: undefined });
    expect(data).toEqual({
      id: 777,
      slug: 'awesome-trip',
      name: 'Fetched detail travel',
      description: '',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
    });
  });

  it('falls back to fetchTravelBySlug when preload has description and gallery but misses map arrays', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 362,
          slug: 'morskoe-oko-v-mae',
          name: 'Морское око в мае.',
          description: '<p>Full text</p>',
          gallery: [{ url: 'https://metravel.by/gallery/362/detail_hd.jpg' }],
        },
        slug: 'morskoe-oko-v-mae',
        isId: false,
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'morskoe-oko-v-mae' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({
      id: 362,
      slug: 'morskoe-oko-v-mae',
      name: 'Морское око в мае.',
      description: '<p>Full text</p>',
      gallery: [{ url: 'https://metravel.by/gallery/362/detail_hd.jpg' }],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [{ id: 1, lat: 49.25, lng: 20.1 }],
    });

    await renderHook(() => useTravelDetails());

    const data = await capturedQueryFn!();
    expect(fetchTravelBySlug).toHaveBeenCalledWith('morskoe-oko-v-mae', { signal: undefined });
    expect(data).toEqual({
      id: 362,
      slug: 'morskoe-oko-v-mae',
      name: 'Морское око в мае.',
      description: '<p>Full text</p>',
      gallery: [{ url: 'https://metravel.by/gallery/362/detail_hd.jpg' }],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [{ id: 1, lat: 49.25, lng: 20.1 }],
    });
  });

  it('falls back to fetchTravelBySlug when preload is structurally complete but content-empty', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 439,
          slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
          name: 'Аккаунты в instagram о путешествиях по Беларуси',
          description: '',
          gallery: [],
          travelAddress: [],
          coordsMeTravel: [],
        },
        slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
        isId: false,
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({
      id: 439,
      slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
      name: 'Аккаунты в instagram о путешествиях по Беларуси',
      description: '<p>Full text</p>',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [{ id: 1, lat: 53.9, lng: 27.56 }],
    });

    await renderHook(() => useTravelDetails());

    const data = await capturedQueryFn!();
    expect(fetchTravelBySlug).toHaveBeenCalledWith(
      'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
      { signal: undefined }
    );
    expect(data).toEqual({
      id: 439,
      slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
      name: 'Аккаунты в instagram о путешествиях по Беларуси',
      description: '<p>Full text</p>',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [{ id: 1, lat: 53.9, lng: 27.56 }],
    });
    expect((global as any).window.__metravelTravelPreload).toBeUndefined();
  });

  it('falls back to fetchTravelBySlug when preload keeps media links but loses embed markup', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperties({
      __metravelTravelPreload: {
        data: {
          id: 439,
          slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
          name: 'Аккаунты в instagram о путешествиях по Беларуси',
          description:
            '<p><a href="https://www.instagram.com/udivitelnaya_belarus/">https://www.instagram.com/udivitelnaya_belarus</a></p>',
          gallery: [],
          travelAddress: [{ id: 1, name: 'Point' }],
          coordsMeTravel: [{ id: 1, lat: 53.9, lng: 27.56 }],
        },
        slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
        isId: false,
      },
    });

    useLocalSearchParams.mockReturnValue({ param: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({
      id: 439,
      slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
      name: 'Аккаунты в instagram о путешествиях по Беларуси',
      description:
        '<p><a href="https://www.instagram.com/udivitelnaya_belarus/">https://www.instagram.com/udivitelnaya_belarus</a></p><iframe src="https://www.instagram.com/p/CRTm_GpnjVR/embed/captioned/"></iframe>',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [{ id: 1, lat: 53.9, lng: 27.56 }],
    });

    await renderHook(() => useTravelDetails());

    const data = await capturedQueryFn!();
    expect(fetchTravelBySlug).toHaveBeenCalledWith(
      'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
      { signal: undefined }
    );
    expect(data).toEqual({
      id: 439,
      slug: 'akkaunty-v-instagram-o-puteshestviyah-po-belarusi',
      name: 'Аккаунты в instagram о путешествиях по Беларуси',
      description:
        '<p><a href="https://www.instagram.com/udivitelnaya_belarus/">https://www.instagram.com/udivitelnaya_belarus</a></p><iframe src="https://www.instagram.com/p/CRTm_GpnjVR/embed/captioned/"></iframe>',
      gallery: [],
      travelAddress: [{ id: 1, name: 'Point' }],
      coordsMeTravel: [{ id: 1, lat: 53.9, lng: 27.56 }],
    });
    expect((global as any).window.__metravelTravelPreload).toBeUndefined();
  });

  it('exposes refetch function from react-query result', async () => {
    const mockRefetch = jest.fn();
    useLocalSearchParams.mockReturnValue({ param: '456' });
    (useQuery as jest.Mock).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch: mockRefetch,
    });

    const { result } = await renderHook(() => useTravelDetails());

    await act(() => {
      result.current.refetch();
    });

    expect(mockRefetch).toHaveBeenCalled();
  });

  it('fetches live author trip date even when the shared SSR media is complete', async () => {
    (Platform.OS as any) = 'web';
    useLocalSearchParams.mockReturnValue({ param: 'demo' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({ id: 9, slug: 'demo', trip_date: '2026-03-14' });
    const loaderPayload = {
      travel: { id: 9, slug: 'demo', name: 'Demo' } as any,
      routeKey: 'demo', mediaPartial: false, serverDescriptionSanitized: false,
    };
    let capturedConfig: any;
    (useQuery as jest.Mock).mockImplementation((config: any) => {
      capturedConfig = config;
      capturedQueryFn = config.queryFn;
      return { data: config.initialData, isLoading: false, isError: false, refetch: jest.fn() };
    });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(TravelLoaderDataContext.Provider, { value: loaderPayload }, children);
    await renderHook(() => useTravelDetails(), { wrapper });
    expect(capturedConfig.refetchOnMount).toBe('always');
    expect(capturedConfig.initialDataUpdatedAt).toBe(0);
    expect(capturedConfig.enabled).toBe(true);
    expect(capturedConfig.initialData).not.toHaveProperty('trip_date');
    await expect(capturedQueryFn!()).resolves.toMatchObject({ trip_date: '2026-03-14' });
    expect(fetchTravelBySlug).toHaveBeenCalledTimes(1);
    expect(fetchTravelBySlug).toHaveBeenCalledWith('demo', { signal: undefined, forceRefresh: true });
  });

  it('keeps the loader "no named author profile" mark through the media backfill (#3326)', async () => {
    (Platform.OS as any) = 'web';
    useLocalSearchParams.mockReturnValue({ param: 'demo' });
    (fetchTravelBySlug as jest.Mock).mockResolvedValue({ id: 9, slug: 'demo', userIds: '4' });
    const loaderPayload = {
      travel: { id: 9, slug: 'demo', name: 'Demo', userIds: '4', authorProfileLinkable: false } as any,
      routeKey: 'demo',
      mediaPartial: true,
      serverDescriptionSanitized: false,
    };
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(TravelLoaderDataContext.Provider, { value: loaderPayload }, children);

    await renderHook(() => useTravelDetails(), { wrapper });

    await expect(capturedQueryFn!()).resolves.toEqual({ id: 9, slug: 'demo', userIds: '4', authorProfileLinkable: false });
  });
});
