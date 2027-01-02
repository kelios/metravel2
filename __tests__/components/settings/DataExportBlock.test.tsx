// #4705: состояние последнего архива данных живёт на сервере, а не в тосте.
// Набор держит весь путь экран → хук → разбор ответа: подменены только транспорт,
// сессия и сохранение файла.
import { AccessibilityInfo, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockRequest = jest.fn();
const mockDownload = jest.fn();
const mockListeners = new Set<() => void>();
let mockOwner: string | null = '7';
let mockGeneration = 1;
const mockState = () => ({ authReady: true, isAuthenticated: mockOwner !== null, userId: mockOwner });
const mockSubscribe = (listener: () => void) => { mockListeners.add(listener); return () => { mockListeners.delete(listener); }; };
jest.mock('@/stores/authStore', () => {
  const React = require('react');
  const useAuthStore = Object.assign((select: (state: ReturnType<typeof mockState>) => unknown) =>
    React.useSyncExternalStore((listener: () => void) => mockSubscribe(listener), () => select(mockState())), {
    getState: () => mockState(), subscribe: (listener: () => void) => mockSubscribe(listener),
  });
  return { useAuthStore, getAuthSessionGeneration: () => mockGeneration };
});
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1, subscribeSessionWriteMark: (listener: () => void) => mockSubscribe(listener) }));
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision: () => 1, subscribeAuthTransition: (listener: () => void) => mockSubscribe(listener), isAuthTransitionBlocked: () => false }));
jest.mock('@/api/client', () => ({
  ApiError: jest.requireActual('@/api/clientErrors').ApiError,
  apiClient: {
    request: (...args: unknown[]) => mockRequest(...args),
    download: (...args: unknown[]) => mockDownload(...args),
  },
}));
const mockToast = jest.fn();
jest.mock('@/utils/toast', () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
const mockShare = jest.fn();
const mockClear = jest.fn(async (_scope: string) => undefined);
jest.mock('@/utils/routeExport/shareRouteFile', () => ({
  shareRouteFile: (...args: unknown[]) => mockShare(...args),
  clearPrivateShares: (scope: string) => mockClear(scope),
}));
const mockWebDownload = jest.fn();
jest.mock('@/utils/downloadUrlOnWeb', () => ({ downloadBlobOnWeb: (...args: unknown[]) => mockWebDownload(...args) }));

import { ApiError } from '@/api/clientErrors';
import DataExportBlock from '@/components/settings/DataExportBlock';
import { translate as i18nT } from '@/i18n';

const section = (key: string, options?: Record<string, unknown>) =>
  i18nT(`profile:components.settings.DataOwnershipSection.${key}` as Parameters<typeof i18nT>[0], options as never);
const BUILD_FIRST = section('eksportirovat_moi_dannye_5dbf40a3');
const BUILD_NEW = section('exportBuildNew');
const DOWNLOAD = section('exportDownload');
const REFRESH = section('exportRefresh');
const RETRY = section('exportRetry');

const dto = (patch: Record<string, unknown> = {}) => ({
  status: 'ready', requested_at: '2027-01-02T09:00:00Z', ready_at: '2027-01-02T09:00:00Z',
  expires_at: '2027-01-09T09:00:00Z', download_url: 'https://metravel.by/api/user/data-export/41/download/', ...patch,
});
const pending = dto({ status: 'queued', ready_at: null, expires_at: null, download_url: null });
const expired = dto({ status: 'expired', download_url: null });
const none = { status: null, requested_at: null, ready_at: null, expires_at: null, download_url: null };
const file = { blob: new Blob(['{}']), bytes: new ArrayBuffer(2), filename: 'metravel-data-export-41.json', contentType: 'application/json' };

const deferred = <T,>() => {
  let resolve!: (value: T) => void; let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); await new Promise(resolve => setImmediate(resolve)); });
const open = async () => { const view = await render(<DataExportBlock />); await flush(); return view; };
const press = async (label: string) => { await act(async () => { fireEvent.press(screen.getByText(label)); }); await flush(); };
const status = () => String(screen.getByTestId('data-export-status').props.children);
const calls = (method: string) => mockRequest.mock.calls.filter(([, options]) => options.method === method);
const switchOwner = async (owner: string | null) => {
  await act(async () => { mockOwner = owner; mockGeneration++; mockListeners.forEach(listener => listener()); });
  await flush();
};
const errors = () => mockToast.mock.calls.filter(([toast]) => toast.type === 'error').map(([toast]) => toast.text1);
const originalOS = Platform.OS;

beforeEach(() => {
  [mockRequest, mockDownload, mockToast, mockShare, mockClear, mockWebDownload].forEach(mock => mock.mockReset());
  mockListeners.clear();
  mockOwner = '7';
  mockGeneration = 1;
  mockShare.mockResolvedValue(true);
  mockClear.mockResolvedValue(undefined);
  mockWebDownload.mockReturnValue(true);
  mockDownload.mockResolvedValue(file);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => { (Platform as { OS: string }).OS = originalOS; jest.restoreAllMocks(); });

describe('state survives reopening settings', () => {
  it('goes pending → ready → expired from server answers and never creates an archive by looking', async () => {
    mockRequest.mockResolvedValueOnce(pending);
    const first = await open();
    expect(status()).toContain('2027');
    expect(screen.getByText(REFRESH)).toBeTruthy();
    expect(screen.queryByText(DOWNLOAD)).toBeNull();

    mockRequest.mockResolvedValueOnce(dto());
    await press(REFRESH);
    expect(screen.getByText(DOWNLOAD)).toBeTruthy();
    const readyText = status();
    await first.unmount();

    mockRequest.mockResolvedValueOnce(dto());
    const second = await open();
    expect(status()).toBe(readyText);
    expect(screen.getByText(DOWNLOAD)).toBeTruthy();
    await second.unmount();

    mockRequest.mockResolvedValueOnce(expired);
    await open();
    expect(status()).toBe(section('exportStatusExpired', { value1: readyText.match(/\d.*?2027(?:\s*г\.)?/)?.[0] }));
    expect(screen.queryByText(DOWNLOAD)).toBeNull();
    expect(screen.getByText(BUILD_NEW)).toBeTruthy();

    expect(mockRequest.mock.calls.every(([path]) => path === '/user/data-export/latest/')).toBe(true);
    expect(calls('POST')).toHaveLength(0);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('keeps the row from the first frame and explains that nothing was requested yet', async () => {
    const answer = deferred<unknown>();
    mockRequest.mockReturnValueOnce(answer.promise);
    await open();
    expect(status()).toBe(section('exportStatusReading'));
    expect(screen.getByText(BUILD_FIRST)).toBeTruthy();
    await act(async () => { answer.resolve(none); });
    await flush();
    expect(status()).toBe(section('exportStatusNone'));
    expect(screen.queryByText(DOWNLOAD)).toBeNull();
  });

  it.each([
    ['foreign path', dto({ download_url: 'https://metravel.by/api/travels/41/download/' })],
    ['script url', dto({ download_url: 'javascript:alert(1)' })],
    ['ready without a deadline', dto({ expires_at: null })],
    ['unknown status', dto({ status: 'archived' })],
  ])('treats an unusable answer (%s) as a failed read, not as "no archive"', async (_name, answer) => {
    mockRequest.mockResolvedValueOnce(answer);
    await open();
    expect(status()).toBe(section('exportStatusFailed'));
    expect(screen.queryByText(DOWNLOAD)).toBeNull();
    mockRequest.mockResolvedValueOnce(dto());
    await press(RETRY);
    expect(screen.getByText(DOWNLOAD)).toBeTruthy();
  });

  it('keeps the retry button in place while the retry is running', async () => {
    mockRequest.mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'));
    await open();
    const answer = deferred<unknown>();
    mockRequest.mockReturnValueOnce(answer.promise);
    await press(RETRY);
    expect(status()).toBe(section('exportStatusReading'));
    expect(screen.getByText(RETRY)).toBeTruthy();
    await act(async () => { answer.resolve(none); });
    await flush();
    expect(screen.queryByText(RETRY)).toBeNull();
  });

  it('treats a missing endpoint as a failed read', async () => {
    mockRequest.mockRejectedValueOnce(new ApiError(404, 'Not Found'));
    await open();
    expect(status()).toBe(section('exportStatusFailed'));
  });
});

describe('download', () => {
  it('fetches the file with the session and hands it over as a private file', async () => {
    mockRequest.mockResolvedValueOnce(dto({ download_url: 'https://evil.example/api/user/data-export/41/download/' }));
    await open();
    await press(DOWNLOAD);
    // Хост из ответа отброшен: путь собран из id и уходит в собственный API.
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(mockDownload.mock.calls[0][0]).toBe('/user/data-export/41/download/');
    expect(mockDownload.mock.calls[0][1].headers).toEqual({ 'X-MeTravel-Expected-Owner': '7' });
    expect(mockShare).toHaveBeenCalledWith(expect.objectContaining({
      isPrivate: true, bytes: file.bytes, fallbackName: 'metravel-data-export.json',
    }), expect.any(Function));
    expect(errors()).toEqual([]);
  });

  it('saves through the browser on web', async () => {
    (Platform as { OS: string }).OS = 'web';
    mockRequest.mockResolvedValueOnce(dto());
    await open();
    await press(DOWNLOAD);
    expect(mockWebDownload).toHaveBeenCalledWith(file.blob, file.filename);
    expect(mockShare).not.toHaveBeenCalled();
    expect(mockClear).not.toHaveBeenCalled();
  });

  it('shows the expired state when the deadline passed while the screen was open', async () => {
    mockRequest.mockResolvedValueOnce(dto());
    await open();
    mockDownload.mockRejectedValueOnce(new ApiError(404, 'Not Found'));
    mockRequest.mockResolvedValueOnce(expired);
    await press(DOWNLOAD);
    expect(screen.queryByText(DOWNLOAD)).toBeNull();
    expect(errors()).toEqual([]);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(status());
  });

  it('re-reads only once when the server still calls the refused archive ready', async () => {
    mockRequest.mockResolvedValue(dto());
    await open();
    mockDownload.mockRejectedValue(new ApiError(404, 'Not Found'));
    await press(DOWNLOAD);
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(calls('GET')).toHaveLength(2);
    expect(errors()).toEqual([i18nT('profile:hooks.useDataExport.downloadFailed')]);
  });

  it.each([
    ['server error', () => mockDownload.mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'))],
    ['share sheet unavailable', () => mockShare.mockResolvedValueOnce(false)],
  ])('keeps the archive on screen after a failure: %s', async (_name, arrange) => {
    mockRequest.mockResolvedValueOnce(dto());
    await open();
    const before = status();
    arrange();
    await press(DOWNLOAD);
    expect(status()).toBe(before);
    expect(errors()).toEqual([i18nT('profile:hooks.useDataExport.downloadFailed')]);
    await press(DOWNLOAD);
    expect(mockDownload).toHaveBeenCalledTimes(2);
  });

  it('ignores a second press while the file is on its way', async () => {
    mockRequest.mockResolvedValueOnce(dto());
    await open();
    const body = deferred<unknown>();
    mockDownload.mockReturnValueOnce(body.promise);
    await press(DOWNLOAD);
    await press(DOWNLOAD);
    await press(BUILD_NEW);
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(calls('POST')).toHaveLength(0);
    await act(async () => { body.resolve(file); });
    await flush();
  });
});

describe('explicit request', () => {
  it('creates one archive and downloads it', async () => {
    mockRequest.mockResolvedValueOnce(none).mockResolvedValueOnce(dto());
    await open();
    await press(BUILD_FIRST);
    expect(calls('POST')).toHaveLength(1);
    expect(mockRequest.mock.calls[1][1]).toMatchObject({ headers: { 'X-MeTravel-Expected-Owner': '7' }, scopedMutation: true });
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(screen.getByText(BUILD_NEW)).toBeTruthy();
  });

  it('after a lost answer asks the server instead of creating a second archive', async () => {
    mockRequest.mockResolvedValueOnce(none)
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))
      .mockResolvedValueOnce(dto());
    await open();
    await press(BUILD_FIRST);
    expect(calls('POST')).toHaveLength(1);
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(errors()).toEqual([]);
  });

  it('reports a lost request when the server has nothing new', async () => {
    mockRequest.mockResolvedValueOnce(dto())
      .mockRejectedValueOnce(new ApiError(502, 'Bad Gateway'))
      .mockResolvedValueOnce(dto());
    await open();
    await press(BUILD_NEW);
    expect(calls('POST')).toHaveLength(1);
    expect(mockDownload).not.toHaveBeenCalled();
    expect(errors()).toEqual([i18nT('profile:hooks.useDataExport.requestFailed')]);
    expect(screen.getByText(DOWNLOAD)).toBeTruthy();
  });

  it('outlives a slow first read: the late answer does not replace the new archive', async () => {
    const slow = deferred<unknown>();
    mockRequest.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(dto());
    await open();
    await press(BUILD_FIRST);
    await act(async () => { slow.resolve(expired); });
    await flush();
    expect(screen.getByText(DOWNLOAD)).toBeTruthy();
  });
});

describe('session ownership', () => {
  it('removes the archive of the previous owner and reads the new one', async () => {
    mockRequest.mockResolvedValueOnce(dto());
    await open();
    const next = deferred<unknown>();
    mockRequest.mockReturnValueOnce(next.promise);
    await switchOwner('8');
    expect(status()).toBe(section('exportStatusReading'));
    expect(screen.queryByText(DOWNLOAD)).toBeNull();
    expect(mockRequest.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => { next.resolve(none); });
    await flush();
    expect(mockRequest.mock.calls[1][1].headers).toEqual({ 'X-MeTravel-Expected-Owner': '8' });
    expect(status()).toBe(section('exportStatusNone'));
  });

  it('does not save a body that arrived after the owner changed', async () => {
    mockRequest.mockResolvedValueOnce(dto()).mockResolvedValue(none);
    await open();
    const body = deferred<unknown>();
    mockDownload.mockReturnValueOnce(body.promise);
    await press(DOWNLOAD);
    await switchOwner('8');
    await act(async () => { body.resolve(file); });
    await flush();
    expect(mockShare).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('drops the data silently when the server says the session is another one', async () => {
    mockRequest.mockResolvedValueOnce(dto());
    await open();
    mockDownload.mockRejectedValueOnce(new ApiError(409, 'Conflict', { code: 'session_owner_mismatch' }));
    await press(DOWNLOAD);
    expect(screen.queryByText(DOWNLOAD)).toBeNull();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('does not stay on "checking" when the very first read belongs to another session', async () => {
    mockRequest.mockRejectedValueOnce(new ApiError(409, 'Conflict', { code: 'session_owner_mismatch' }));
    await open();
    expect(status()).toBe(section('exportStatusFailed'));
    mockRequest.mockResolvedValueOnce(none);
    await press(RETRY);
    expect(status()).toBe(section('exportStatusNone'));
  });
});

it('sweeps old private copies on opening and does not speak before the person acts', async () => {
  mockRequest.mockResolvedValueOnce(pending);
  await open();
  expect(mockClear).toHaveBeenCalledWith('expired');
  expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
});
