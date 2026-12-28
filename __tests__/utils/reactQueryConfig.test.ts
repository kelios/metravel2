import { ApiError } from '@/api/clientErrors';
import { fetchFiltersOptimized } from '@/api/miscOptimized';
import { queryKeys } from '@/api/queryKeys';
import { i18n } from '@/i18n';
import { createOptimizedQueryClient, queryConfigs } from '@/utils/reactQueryConfig';
import { waitFor } from '@testing-library/react-native';
import { onlineManager } from '@tanstack/react-query';
import { Platform } from 'react-native';

jest.mock('@/api/miscOptimized', () => ({ fetchFiltersOptimized: jest.fn() }));

const mockFetchFilters = jest.mocked(fetchFiltersOptimized);

describe('createOptimizedQueryClient', () => {
  const originalIdle = Object.getOwnPropertyDescriptor(window, 'requestIdleCallback');
  const schedule = jest.fn<number, [() => void, { timeout: number }]>();
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    Platform.OS = 'web';
    mockFetchFilters.mockReset();
    schedule.mockReset().mockReturnValue(1);
    Object.defineProperty(window, 'requestIdleCallback', { configurable: true, value: schedule });
  });

  afterEach(() => {
    Platform.OS = originalPlatformOS;
    if (originalIdle) Object.defineProperty(window, 'requestIdleCallback', originalIdle);
    else Reflect.deleteProperty(window, 'requestIdleCallback');
  });

  it('schedules static prefetch by default on web', () => {
    createOptimizedQueryClient();

    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('skips static prefetch when disabled for critical routes', () => {
    createOptimizedQueryClient(undefined, {
      enableStaticPrefetch: false,
    });

    expect(schedule).not.toHaveBeenCalled();
  });

  it('uses the existing dictionary entry only on idle with the exact key, normalized rows and TTL', async () => {
    const currentOnline = onlineManager.isOnline();
    const previousLanguage = i18n.language;
    onlineManager.setOnline(true);
    await i18n.changeLanguage('ru');
    mockFetchFilters.mockResolvedValue({
      categoryTravelAddress: [{ id: 4, name: 'Category' }],
    } as unknown as Awaited<ReturnType<typeof fetchFiltersOptimized>>);
    const client = createOptimizedQueryClient();
    const prefetch = jest.spyOn(client, 'prefetchQuery');
    try {
      expect(schedule).toHaveBeenCalledWith(expect.any(Function), { timeout: 5000 });
      expect(mockFetchFilters).not.toHaveBeenCalled();
      expect(prefetch).not.toHaveBeenCalled();
      expect(schedule).toHaveBeenCalledTimes(1);
      schedule.mock.calls[0][0]();
      await waitFor(() => expect(client.getQueryData(queryKeys.filters('ru'))).toEqual([{ id: '4', name: 'Category' }]));
      expect(prefetch).toHaveBeenCalledTimes(1);
      expect(prefetch).toHaveBeenCalledWith({
        queryKey: queryKeys.filters('ru'), queryFn: expect.any(Function), staleTime: queryConfigs.static.staleTime,
      });
      expect(mockFetchFilters).toHaveBeenCalledTimes(1);
      expect(mockFetchFilters).toHaveBeenCalledWith({ lang: 'ru' });
    } finally {
      client.clear();
      onlineManager.setOnline(currentOnline);
      await i18n.changeLanguage(previousLanguage || 'ru');
    }
  });

  it('keeps idle network errors nonblocking and does not retry or introduce another dictionary call', async () => {
    const currentOnline = onlineManager.isOnline();
    const previousLanguage = i18n.language;
    onlineManager.setOnline(true);
    await i18n.changeLanguage('ru');
    mockFetchFilters.mockRejectedValue(new Error('Failed to fetch'));
    const client = createOptimizedQueryClient();
    try {
      expect(mockFetchFilters).not.toHaveBeenCalled();
      expect(schedule).toHaveBeenCalledTimes(1);
      schedule.mock.calls[0][0]();
      await waitFor(() => expect(client.getQueryState(queryKeys.filters('ru'))?.status).toBe('error'));
      expect(client.getQueryData(queryKeys.filters('ru'))).toBeUndefined();
      expect(mockFetchFilters).toHaveBeenCalledTimes(1);
    } finally {
      client.clear();
      onlineManager.setOnline(currentOnline);
      await i18n.changeLanguage(previousLanguage || 'ru');
    }
  });

  it('never schedules the web idle prefetch on native even when a DOM idle callback exists', () => {
    Platform.OS = 'android';
    const client = createOptimizedQueryClient();
    expect(schedule).not.toHaveBeenCalled();
    expect(mockFetchFilters).not.toHaveBeenCalled();
    client.clear();
  });

  // LC-1: refetch по фокусу включён только на native, где фокус приходит из
  // `AppState`; web сохраняет прежнее поведение (без refetch по фокусу вкладки).
  it('web keeps refetchOnWindowFocus disabled', () => {
    const client = createOptimizedQueryClient(undefined, { enableStaticPrefetch: false });

    expect(client.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(false);
  });

  it('preserves finite browser cache times, including per-query and mutation overrides', () => {
    const client = createOptimizedQueryClient(undefined, { enableStaticPrefetch: false });
    const query = client.getQueryCache().build(client, {
      queryKey: ['browser-cache'], gcTime: 1234,
    });
    const mutation = client.getMutationCache().build(client, { gcTime: 2345 });

    expect(client.getDefaultOptions().queries?.gcTime).toBe(600_000);
    expect(query.gcTime).toBe(1234);
    expect(mutation.gcTime).toBe(2345);
    client.clear();
  });

  it('native enables refetchOnWindowFocus', () => {
    Platform.OS = 'android';
    const client = createOptimizedQueryClient(undefined, { enableStaticPrefetch: false });

    expect(client.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(true);
  });

  it('pauses first requests while the platform is offline', () => {
    const client = createOptimizedQueryClient(undefined, {
      enableStaticPrefetch: false,
    });

    expect(client.getDefaultOptions().queries?.networkMode).toBe('online');
  });

  it('does not retry mutations by default: writes carry no idempotency key', () => {
    const client = createOptimizedQueryClient(undefined, {
      enableStaticPrefetch: false,
    });

    expect(client.getDefaultOptions().mutations?.retry).toBe(false);
  });

  // #2184: правило «сервер ещё считает — не повторять» опознаёт таймаут по имени
  // ошибки и 504 по статусу. По тексту оно работало только в RU и EN: текст
  // таймаута локализован, и в BE/UK/PL брошенный запрос повторялся дважды.
  describe('default retry', () => {
    const defaultRetry = () => {
      const client = createOptimizedQueryClient(undefined, { enableStaticPrefetch: false });
      return client.getDefaultOptions().queries?.retry as (failureCount: number, error: unknown) => boolean;
    };
    const timeoutError = (message: string) => Object.assign(new Error(message), { name: 'TimeoutError' });

    it('does not retry a timeout in any locale', () => {
      const retry = defaultRetry();
      [
        'Превышено время ожидания (10000ms). Попробуйте позже.',
        'Перавышаны час чакання (10000ms). Паспрабуйце пазней.',
        'Перевищено час очікування (10000ms). Спробуйте пізніше.',
        'Przekroczono limit czasu (10000 ms). Spróbuj ponownie później.',
        'Timeout exceeded (10000ms). Please try again later.',
      ].forEach((message) => expect(retry(0, timeoutError(message))).toBe(false));
    });

    it('does not retry a 504: the upstream is still working', () => {
      expect(defaultRetry()(0, new ApiError(504, 'HTTP 504: '))).toBe(false);
    });

    it('keeps the rest of the policy: no retry for network failures and 4xx, two for other errors', () => {
      const retry = defaultRetry();
      expect(retry(0, new TypeError('Failed to fetch'))).toBe(false);
      expect(retry(0, new ApiError(404, 'HTTP 404: Not Found'))).toBe(false);
      expect(retry(0, new ApiError(500, 'HTTP 500: Internal Server Error'))).toBe(true);
      expect(retry(1, new ApiError(500, 'HTTP 500: Internal Server Error'))).toBe(true);
      expect(retry(2, new ApiError(500, 'HTTP 500: Internal Server Error'))).toBe(false);
    });
  });
});
