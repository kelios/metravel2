import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { redirectSystemPath } from '@/app/+native-intent';
import {
  mapIncomingAppLinkToHref,
  mapNotificationPayloadToHref,
} from '@/utils/incomingAppLinks';

const mockPush = jest.fn();
const mockRemove = jest.fn();
const originalPlatformOS = Platform.OS;
let mockRootNavigationState: { key?: string } | undefined = { key: 'root' };
let urlListener: ((event: unknown) => void) | undefined;

const mockAddListener = jest.fn(
  (_eventName: string, listener: (event: unknown) => void) => {
    urlListener = listener;
    return { remove: mockRemove };
  },
);

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useRootNavigationState: () => mockRootNavigationState,
}));

const mockOpenSiteUrlInSystemBrowser = jest.fn(() => Promise.resolve(true));
const mockConfirmAction = jest.fn(() => Promise.resolve(false));
const mockCopy = jest.fn(() => Promise.resolve(true));
const mockShowToast = jest.fn(() => Promise.resolve());
jest.mock('@/utils/confirmAction', () => ({ confirmAction: (...args: unknown[]) => mockConfirmAction(...args) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: (...args: unknown[]) => mockCopy(...args) }));
jest.mock('@/utils/toast', () => ({ showToast: (...args: unknown[]) => mockShowToast(...args) }));
jest.mock('@/utils/externalLinks', () => ({
  openSiteUrlInSystemBrowser: (...args: unknown[]) => mockOpenSiteUrlInSystemBrowser(...args),
}));

const expoGlobal = globalThis as typeof globalThis & {
  expo?: { modules?: Record<string, unknown> };
};
expoGlobal.expo = {
  ...expoGlobal.expo,
  modules: {
    ...expoGlobal.expo?.modules,
    ExpoLinking: { addListener: mockAddListener },
  },
};

const { useIncomingAppLinks } =
  require('@/hooks/useIncomingAppLinks.native') as typeof import('@/hooks/useIncomingAppLinks.native');

describe('mapIncomingAppLinkToHref', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['https://metravel.by/travels/test-slug', '/travels/test-slug'],
    ['https://metravel.by/travels/1#map', '/travels/1?nativeSection=map'],
    ['https://metravel.by/travels/test-slug/?source=hello%20world#description', '/travels/test-slug?source=hello%20world&nativeSection=description'],
    ['metravel:///travels/test-slug#comments', '/travels/test-slug?nativeSection=comments'],
    ['https://metravel.by/travels/1?nativeSection=points&source=qr#map', '/travels/1?source=qr&nativeSection=map'],
    ['https://metravel.by/travels/1#unknown-anchor', '/travels/1'],
    ['https://metravel.by/travels/1#map%2fother', '/travels/1'],

    [
      'https://metravel.by/travels/test-slug?from=hello%20world',
      '/travels/test-slug?from=hello%20world',
    ],
    [
      'https://metravel.by/article/42?from=email&campaign=summer#comments',
      '/article/42?from=email&campaign=summer',
    ],
    [
      'https://metravel.by/quests/krakow/krakow-dragon?step=2#clue',
      '/quests/krakow/krakow-dragon?step=2',
    ],
    ['https://metravel.by/map?lat=50.06&lng=19.94', '/map?lat=50.06&lng=19.94'],
    ['https://metravel.by/user/17?tab=travels', '/user/17?tab=travels'],
    ['metravel://travels/test-slug', '/travels/test-slug'],
    ['metravel:///article/42?from=share#comments', '/article/42?from=share'],
    ['metravel://quests/krakow/krakow-dragon', '/quests/krakow/krakow-dragon'],
    ['metravel://map?lat=50.06', '/map?lat=50.06'],
    ['metravel://user/17', '/user/17'],
    ['metravel:///trips/plan/31?edit=1', '/trips/plan/31?edit=1'],
    ['metravel:///search', '/search'],
    ['metravel:///favorites', '/favorites'],
    // #3530 (F-01 QA 1.0.6): «Настройки» с выключателем согласия на телеметрию.
    ['metravel://settings', '/settings'],
    ['metravel:///settings', '/settings'],
    // #1724: семейство /trips полностью отсутствовало в таблице маршрутов,
    // поэтому ссылка на поездку открывала главную.
    ['https://metravel.by/trips', '/trips'],
    ['https://metravel.by/trips/my', '/trips/my'],
    ['https://metravel.by/trips/community', '/trips/community'],
    ['https://metravel.by/trips/31?from=telegram', '/trips/31?from=telegram'],
    ['https://metravel.by/trips/plan/31?edit=1#notes', '/trips/plan/31?edit=1'],
    ['metravel:///trips', '/trips'],
    ['metravel:///trips/my', '/trips/my'],
    // DL-3: напоминание «вернуться к квестам города» ведёт на лендинг города,
    // который раньше отбраковывался как неизвестный трёхсегментный путь.
    ['https://metravel.by/quests', '/quests'],
    ['https://metravel.by/quests/krakow?from=reminder', '/quests/krakow?from=reminder'],
    ['metravel:///quests/krakow', '/quests/krakow'],
  ])('normalizes %s', (url, expected) => {
    expect(mapIncomingAppLinkToHref(url)).toBe(expected);
  });

  it.each([
    'http://metravel.by/travels/test-slug',
    'https://example.com/travels/test-slug',
    'https://metravel.by.evil.example/travels/test-slug',
    'https://user@metravel.by/travels/test-slug',
    'https://metravel.by:443/travels/test-slug',
    'https://metravel.by',
    'https://metravel.by/profile',
    'https://metravel.by/search',
    'https://metravel.by/favorites',
    // Веб-адрес «Настроек» AASA не объявляет: приложение открывает их только изнутри.
    'https://metravel.by/settings',
    // Раздел и начало сценария создания ссылками наружу не раздаются (#1724).
    'https://metravel.by/trips/plan',
    'https://metravel.by/trips/plan/create',
    'https://metravel.by/trips/plan/0',
    'https://metravel.by/trips/plan/31/extra',
    'https://metravel.by/trips/0',
    'https://metravel.by/trips/not-an-id',
    'https://metravel.by/trips/my/extra',
    'https://metravel.by/travels/test-slug/extra',
    'https://metravel.by/article/42/extra',
    'https://metravel.by/quests/krakow/krakow-dragon/extra',
    'https://metravel.by/map/extra',
    'https://metravel.by/user/17/extra',
    'https://metravel.by/travels/../map',
    'https://metravel.by/travels/%2e%2e/map',
    'https://metravel.by/travels/test%2fslug',
    'https://metravel.by/travels/%ZZ',
    'https://metravel.by/travels/test-slug?from=%ZZ',
    'https://metravel.by/travels/test-slug?from=%25ZZ',
    'metravel://travels/test-slug?from=%00',
    'metravel://',
    'metravel:/travels/test-slug',
    'metravel://travels/test-slug/extra',
    'metravel:///trips/plan/0',
    'metravel:///trips/plan/not-an-id',
    'metravel:///trips/plan/31/extra',
    'mailto:test@metravel.by',
    'not a url',
    ' https://metravel.by/travels/test-slug',
    '',
  ])('rejects unsupported URL %s', (url) => {
    expect(mapIncomingAppLinkToHref(url)).toBeNull();
  });

  it('is the Expo Router mapper for both initial and warm iOS lifecycle paths', () => {
    const url = 'https://metravel.by/quests/krakow/krakow-dragon?step=2#clue';

    expect(redirectSystemPath({ path: url, initial: true })).toBe(
      '/quests/krakow/krakow-dragon?step=2',
    );
    expect(redirectSystemPath({ path: url, initial: false })).toBe(
      '/quests/krakow/krakow-dragon?step=2',
    );
    expect(
      redirectSystemPath({
        path: 'https://example.com/travels/test-slug',
        initial: false,
      }),
    ).toBeNull();
  });

  it.each([
    ['metravel:///search', '/search'],
    ['metravel:///map', '/map'],
    ['metravel:///favorites', '/favorites'],
    ['metravel://settings', '/settings'],
    ['metravel:///trips/plan/31', '/trips/plan/31'],
  ])(
    'preserves tracked custom-scheme fallback %s on cold and warm entry',
    (url, expected) => {
      expect(redirectSystemPath({ path: url, initial: true })).toBe(expected);
      expect(redirectSystemPath({ path: url, initial: false })).toBe(expected);
    },
  );

  // #3104: ссылка акции на Android доходит до приложения (App Links), а экрана
  // у неё нет — её открывает системный браузер, а не главная.
  it('hands a safe unsupported site link to the system browser and stays put', () => {
    jest.spyOn(Date, 'now').mockReturnValue(10_000);
    const url = 'https://metravel.by/places/help?utm_source=instagram&utm_campaign=belarus_place_stories#top';

    expect(redirectSystemPath({ path: url, initial: true })).toBeNull();

    expect(mockOpenSiteUrlInSystemBrowser).toHaveBeenCalledTimes(1);
    expect(mockOpenSiteUrlInSystemBrowser).toHaveBeenCalledWith(
      'https://metravel.by/places/help?utm_source=instagram&utm_campaign=belarus_place_stories',
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('opens the same cold and warm link once within the duplicate window, again later', async () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(20_000);
    const url = 'https://metravel.by/become-author';

    expect(redirectSystemPath({ path: url, initial: true })).toBeNull();
    expect(redirectSystemPath({ path: url, initial: false })).toBeNull();
    expect(mockOpenSiteUrlInSystemBrowser).toHaveBeenCalledTimes(1);

    await Promise.resolve(); // The first browser dispatch has settled.
    nowSpy.mockReturnValue(21_001);
    expect(redirectSystemPath({ path: url, initial: false })).toBeNull();
    expect(mockOpenSiteUrlInSystemBrowser).toHaveBeenCalledTimes(2);
  });

  it.each([
    'metravel:///places/help',
    'https://example.com/places/help',
    'https://metravel.by/places/%2e%2e/help',
    'https://metravel.by/travels/test-slug',
  ])('never opens the browser for %s', (url) => {
    redirectSystemPath({ path: url, initial: true });
    expect(mockOpenSiteUrlInSystemBrowser).not.toHaveBeenCalled();
  });
});

describe('mapNotificationPayloadToHref', () => {
  it.each([
    [{ url: '/travels/test-slug' }, '/travels/test-slug'],
    // DL-3: payload возвратного напоминания о квестах города.
    [{ url: '/quests/krakow' }, '/quests/krakow'],
    [{ screen: '/map?lat=50.06&lng=19.94' }, '/map?lat=50.06&lng=19.94'],
    [{ screen: 'quest', city: 'krakow', quest_id: 'krakow-dragon' }, '/quests/krakow/krakow-dragon'],
    [{ screen: 'message', userId: 17 }, '/messages?userId=17'],
    [{ screen: 'message' }, '/messages'],
    [{ screen: 'trip', trip_id: '31' }, '/trips/31'],
  ])('maps a supported notification payload', (payload, expected) => {
    expect(mapNotificationPayloadToHref(payload)).toBe(expected);
  });

  it.each([
    { url: 'https://example.com/travels/test-slug' },
    { url: '//example.com/travels/test-slug' },
    { url: '/travels/../map' },
    { url: '/travels/test%2fslug' },
    { url: '/travels/test%5cslug' },
    { url: '/travels/test\u0000slug' },
    { url: '/trips/0' },
    { screen: '/unknown' },
    { screen: 'quest', city: '../krakow', questId: 'dragon' },
    { screen: 'message', userId: '../17' },
    { screen: 'trip', tripId: 'not-an-id' },
    { screen: 'arbitrary-native-screen' },
  ])('rejects an untrusted or malformed notification payload %#', (payload) => {
    expect(mapNotificationPayloadToHref(payload)).toBeNull();
  });
});

describe('useIncomingAppLinks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOpenSiteUrlInSystemBrowser.mockResolvedValue(true);
    mockConfirmAction.mockResolvedValue(false);
    mockCopy.mockResolvedValue(true);
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    mockRootNavigationState = { key: 'root' };
    urlListener = undefined;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOS,
    });
  });

  it('leaves iOS lifecycle ownership to Expo Router without a second listener', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });

    await renderHook(() => useIncomingAppLinks());

    expect(mockAddListener).not.toHaveBeenCalled();
  });

  it('reads the native event payload and suppresses an immediate duplicate delivery', async () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    await renderHook(() => useIncomingAppLinks());

    await act(() => {
      urlListener?.({ url: 'https://metravel.by/travels/first' });
      urlListener?.({ url: 'https://metravel.by/travels/first' });
    });

    expect(mockAddListener).toHaveBeenCalledWith(
      'onURLReceived',
      expect.any(Function),
    );
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/travels/first');

    nowSpy.mockReturnValue(2_001);
    await act(() => {
      urlListener?.({ url: 'https://metravel.by/travels/first' });
    });
    expect(mockPush).toHaveBeenCalledTimes(2);
    nowSpy.mockRestore();
  });

  it('keeps the latest warm link pending until root navigation is ready', async () => {
    mockRootNavigationState = undefined;
    const { rerender } = await renderHook(() => useIncomingAppLinks());

    await act(() => {
      urlListener?.({ url: 'metravel://travels/first' });
      urlListener?.({ url: 'metravel://travels/latest' });
    });
    expect(mockPush).not.toHaveBeenCalled();

    mockRootNavigationState = { key: 'root' };
    await rerender({});

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/travels/latest');
  });

  it('opens an unsupported warm site link in the system browser without a router push', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(30_000);
    await renderHook(() => useIncomingAppLinks());

    await act(() => {
      urlListener?.({ url: 'https://metravel.by/places/help?utm_medium=story' });
    });

    expect(mockOpenSiteUrlInSystemBrowser).toHaveBeenCalledWith(
      'https://metravel.by/places/help?utm_medium=story',
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('offers copy for a failed warm browser handoff without routing or retrying (#4542)', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(50_000);
    mockOpenSiteUrlInSystemBrowser.mockResolvedValueOnce(false);
    mockConfirmAction.mockResolvedValueOnce(true);
    await renderHook(() => useIncomingAppLinks());
    const url = 'https://metravel.by/places/help?qa=copy#discarded';
    await act(async () => { urlListener?.({ url }); });
    expect(mockConfirmAction).toHaveBeenCalledTimes(1);
    expect(mockConfirmAction).toHaveBeenCalledWith(expect.objectContaining({ title: expect.any(String), confirmText: expect.any(String) }));
    expect(mockCopy).toHaveBeenCalledWith('https://metravel.by/places/help?qa=copy');
    expect(mockOpenSiteUrlInSystemBrowser).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('handles a cold browser exception, duplicate delivery, close without copying', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(60_000);
    mockOpenSiteUrlInSystemBrowser.mockRejectedValueOnce(new Error('synthetic unavailable'));
    let close!: (result: boolean) => void;
    mockConfirmAction.mockImplementationOnce(() => new Promise(resolve => { close = resolve; }));
    await renderHook(() => useIncomingAppLinks());
    const url='https://metravel.by/places/help?qa=close';
    await act(async () => { expect(redirectSystemPath({path:url,initial:true})).toBeNull(); });
    now.mockReturnValue(62_000);
    await act(async () => { urlListener?.({url}); });
    expect(mockConfirmAction).toHaveBeenCalledTimes(1);
    expect(mockOpenSiteUrlInSystemBrowser).toHaveBeenCalledTimes(1);
    await act(async () => { close(false); });
    expect(mockCopy).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('reports failed clipboard write without claiming it was copied', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(70_000);
    mockOpenSiteUrlInSystemBrowser.mockResolvedValueOnce(false);
    mockConfirmAction.mockResolvedValueOnce(true);
    mockCopy.mockResolvedValueOnce(false);
    await renderHook(() => useIncomingAppLinks());
    await act(async () => { urlListener?.({url:'https://metravel.by/places/help?qa=copy-fails'}); });
    expect(mockCopy).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({type:'error'}));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('ignores malformed or external events and removes the native listener', async () => {
    const { unmount } = await renderHook(() => useIncomingAppLinks());

    await act(() => {
      urlListener?.({ url: 'https://example.com/travels/test' });
      urlListener?.({ url: 'https://metravel.by' });
      urlListener?.(null);
    });
    expect(mockPush).not.toHaveBeenCalled();

    await unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});
