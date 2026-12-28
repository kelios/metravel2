import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { ApiError } from '@/api/clientErrors';
import { inspectCacheEntry, readUriAsText } from '@/utils/fileTransfer';
import { useAuthStore } from '@/stores/authStore';
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition';

import TravelRouteFilesPanel from '@/components/travel/TravelRouteFilesPanel';
import { confirmAction } from '@/utils/confirmAction';
import { deleteTravelRouteFile, listTravelRouteFiles, uploadTravelRouteFile } from '@/api/travelRoutes';

const ORIGINAL_PLATFORM_OS = Platform.OS;

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('@/ui/paper', () => ({
  Button: ({ children, onPress, disabled, testID }: any) => {
    const React = require('react');
    const { Pressable, Text } = require('react-native');
    return (
      <Pressable onPress={onPress} disabled={disabled} testID={testID ?? "route-upload-button"}>
        <Text>{children}</Text>
      </Pressable>
    );
  },
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    primary: '#7a9d8f',
    primarySoft: 'rgba(122, 157, 143, 0.06)',
    primaryText: '#5a7f70',
    surface: '#ffffff',
    text: '#3a3a3a',
    textMuted: '#6a6a6a',
    border: 'rgba(58, 58, 58, 0.06)',
    borderLight: 'rgba(58, 58, 58, 0.04)',
    danger: '#b23b3b',
  }),
}));

jest.mock('@/api/travelRoutes', () => ({
  deleteTravelRouteFile: jest.fn(),
  downloadTravelRouteFileBlob: jest.fn(),
  listTravelRouteFiles: jest.fn(async () => []),
  uploadTravelRouteFile: jest.fn(async () => ({
    id: 1,
    original_name: 'route.gpx',
    ext: 'gpx',
  })),
}));

jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn() }));

jest.mock('@/utils/travelRouteDownload', () => ({
  downloadTravelRouteFile: jest.fn(),
}));

const gpx = '<gpx><trk><trkseg><trkpt lat="52" lon="23"/><trkpt lat="52.1" lon="23.1"/></trkseg></trk></gpx>';
const kml = '<kml><Placemark><Point><coordinates>21,52</coordinates></Point></Placemark></kml>';
jest.mock('@/utils/fileTransfer', () => ({
  inspectCacheEntry: jest.fn(async () => ({ exists: true, isDirectory: false, size: 100 })),
  readUriAsText: jest.fn(),
}));

beforeEach(() => {
  resetAuthTransitionForTests();
  jest.mocked(readUriAsText).mockResolvedValue(gpx);
  const proof = beginAuthPublication()!;
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '77' });
  proof.finish(true);
});

const makeDropEvent = (files: File[]) => {
  const event: any = {
    preventDefault: jest.fn(),
    stopPropagation: jest.fn(),
    dataTransfer: {
      files,
      dropEffect: 'none',
    },
  };
  return event;
};

describe('TravelRouteFilesPanel drag-and-drop', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (listTravelRouteFiles as jest.Mock).mockResolvedValue([]);
    (uploadTravelRouteFile as jest.Mock).mockResolvedValue({
      id: 1,
      original_name: 'route.gpx',
      ext: 'gpx',
    });
    Object.defineProperty(Platform, 'OS', { value: 'web' });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: ORIGINAL_PLATFORM_OS });
  });

  it('uploads a dropped GPX file through the same route upload API', async () => {
    const file = new File([gpx], 'Парковка 2.gpx', { type: 'application/gpx+xml' });
    (listTravelRouteFiles as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 1, original_name: 'Парковка 2.gpx', ext: 'gpx', size: 5420 }]);
    (uploadTravelRouteFile as jest.Mock).mockResolvedValueOnce({
      id: 1,
      original_name: 'Парковка 2.gpx',
      ext: 'gpx',
      size: 5420,
    });
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    const panel = screen.getByTestId('travel-route-files-panel');
    const dropEvent = makeDropEvent([file]);

    await fireEvent(panel, 'dragOver', dropEvent);
    await fireEvent(panel, 'drop', dropEvent);

    expect(await screen.findByText(/GPX.*Сегментов 1/)).toBeTruthy();
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('route-upload-confirm'));
    expect(await screen.findByText('Прикреплено')).toBeTruthy();
    expect(uploadTravelRouteFile).toHaveBeenCalledWith(640, file, expect.objectContaining({ expectedOwner: '77' }));
    expect(screen.getAllByText('Парковка 2.gpx')).toHaveLength(2);
    expect(dropEvent.preventDefault).toHaveBeenCalled();
    expect(dropEvent.stopPropagation).toHaveBeenCalled();
  });

  it('previews valid files, isolates duplicates and damaged XML, retries only a rejected file', async () => {
    const first = new File([gpx], 'day1.gpx');
    const second = new File([kml], 'day2.kml');
    const broken = new File(['<gpx>'], 'bad.gpx');
    const upload = jest.mocked(uploadTravelRouteFile);
    upload.mockResolvedValueOnce(routeA).mockImplementationOnce(async (_id, _file, scope) => {
      scope.beforeDispatch();
      throw new ApiError(400, 'rejected');
    }).mockResolvedValueOnce(routeB);
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await fireEvent(screen.getByTestId('travel-route-files-panel'), 'drop', makeDropEvent([first, broken, first, second]));
    expect(await screen.findByText(/KML.*Без линии маршрута/)).toBeTruthy();
    expect(screen.getByText(/Файл повреждён/)).toBeTruthy();
    expect(screen.getByText(/Похожий файл/)).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('route-upload-confirm'));
    const retry = await screen.findByTestId('route-upload-retry-3');
    expect(upload.mock.calls.map(call => call[1])).toEqual([first, second]);
    expect(screen.queryByTestId('route-upload-retry-0')).toBeNull();
    await fireEvent.press(retry);
    await waitFor(() => expect(screen.getAllByText('Прикреплено')).toHaveLength(2));
    expect(upload.mock.calls.map(call => call[1])).toEqual([first, second, second]);
  });

  it('stops at cancellation, reconciles a sent request and never deletes or retries earlier successes', async () => {
    const first = new File([gpx], 'day1.gpx');
    const second = new File([kml], 'day2.kml');
    const third = new File([gpx], 'day3.gpx');
    const upload = jest.mocked(uploadTravelRouteFile);
    upload.mockResolvedValueOnce(routeA).mockImplementationOnce((_id, _file, scope) => {
      scope.beforeDispatch();
      scope.onProgress(0.5);
      return new Promise((_resolve, reject) => {
        scope.signal.addEventListener('abort', () => reject(new Error('interrupted')));
      });
    });
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await fireEvent(screen.getByTestId('travel-route-files-panel'), 'drop', makeDropEvent([first, second, third]));
    await fireEvent.press(await screen.findByTestId('route-upload-confirm'));
    expect((await screen.findByRole('progressbar')).props.accessibilityValue.now).toEqual(50);
    expect(upload).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByTestId('route-upload-cancel'));
    expect(await screen.findByText(/Ответ не получен/)).toBeTruthy();
    expect(screen.getByText('Отправка отменена')).toBeTruthy();
    expect(screen.getByText('fixture-A.gpx')).toBeTruthy();
    expect(upload.mock.calls[1][2].signal.aborted).toBe(true);
    expect(screen.queryByTestId('route-upload-retry-1')).toBeNull();
    expect(listTravelRouteFiles).toHaveBeenCalledTimes(3);
    expect(deleteTravelRouteFile).not.toHaveBeenCalled();
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it('dismisses the local selection without a request and checks the inventory before sending', async () => {
    const first = new File([gpx], 'day1.gpx');
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    const panel = screen.getByTestId('travel-route-files-panel');
    await fireEvent(panel, 'drop', makeDropEvent([first]));
    await screen.findByTestId('route-upload-confirm');
    await fireEvent.press(screen.getByTestId('route-upload-cancel'));
    expect(listTravelRouteFiles).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('day1.gpx')).toBeNull();
    await fireEvent(panel, 'drop', makeDropEvent([first]));
    jest.mocked(listTravelRouteFiles).mockResolvedValueOnce([{ ...routeA, original_name: 'day1.gpx', size: first.size }]);
    await fireEvent.press(await screen.findByTestId('route-upload-confirm'));
    expect(await screen.findByText(/Похожий файл/)).toBeTruthy();
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
  });

  it('dismisses the selection while inventory is pending, even if the late check fails', async () => {
    const pending = deferred<typeof routeA[]>();
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await fireEvent(screen.getByTestId('travel-route-files-panel'), 'drop', makeDropEvent([new File([gpx], 'day.gpx')]));
    jest.mocked(listTravelRouteFiles).mockReturnValueOnce(pending.promise);
    await fireEvent.press(await screen.findByTestId('route-upload-confirm'));
    expect(listTravelRouteFiles).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByTestId('route-upload-cancel'));
    expect(screen.queryByText('day.gpx')).toBeNull();
    await act(async () => pending.reject(new Error('inventory failed')));
    expect(screen.queryByText('day.gpx')).toBeNull();
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
  });

  it('flags matching names when a missing remote size has been normalized to zero', async () => {
    jest.mocked(listTravelRouteFiles).mockResolvedValueOnce([{ ...routeA, size: 0 }]);
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await screen.findByText(routeA.original_name);
    await fireEvent(screen.getByTestId('travel-route-files-panel'), 'drop', makeDropEvent([new File([gpx], routeA.original_name)]));
    expect(await screen.findByText(/Похожий файл/)).toBeTruthy();
    expect(screen.queryByTestId('route-upload-confirm')).toBeNull();
  });

  it('aborts on article change and discards late results, stale scope and queued uploads', async () => {
    const pending = deferred<typeof routeA>();
    const upload = jest.mocked(uploadTravelRouteFile);
    upload.mockReturnValueOnce(pending.promise);
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await fireEvent(screen.getByTestId('travel-route-files-panel'), 'drop',
      makeDropEvent([new File([gpx], 'day.gpx'), new File([kml], 'other.kml')]));
    await fireEvent.press(await screen.findByTestId('route-upload-confirm'));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    const scope = upload.mock.calls[0][2];
    await screen.rerender(<TravelRouteFilesPanel travelId={641} allowUpload />);
    expect(scope.signal.aborted).toBe(true);
    expect(() => scope.assertCurrent()).toThrow();
    await act(async () => pending.resolve(routeA));
    expect(screen.queryByText('day.gpx')).toBeNull();
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported dropped files without uploading them', async () => {
    const file = new File(['text'], 'notes.txt', { type: 'text/plain' });
    const screen = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    const panel = screen.getByTestId('travel-route-files-panel');

    await fireEvent(panel, 'drop', makeDropEvent([file]));

    await waitFor(() => {
      expect(screen.getByText('Поддерживаются только файлы .gpx и .kml')).toBeTruthy();
    });
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const routeA = { id: 11, original_name: 'fixture-A.gpx', ext: 'gpx' };
const routeB = { id: 22, original_name: 'fixture-B.gpx', ext: 'gpx' };

describe('TravelRouteFilesPanel travel ownership', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (listTravelRouteFiles as jest.Mock).mockReset();
  });
  it('ignores a previous travel response arriving after the current travel response', async () => {
    const a = deferred<typeof routeA[]>();
    const b = deferred<typeof routeB[]>();
    (listTravelRouteFiles as jest.Mock).mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const onRoutesChange = jest.fn();
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload onRoutesChange={onRoutesChange} />);
    await screen.rerender(<TravelRouteFilesPanel travelId={2} allowUpload onRoutesChange={onRoutesChange} />);
    await act(async () => b.resolve([routeB]));
    expect(screen.getByText('fixture-B.gpx')).toBeTruthy();
    await act(async () => a.resolve([routeA]));
    expect(screen.queryByText('fixture-A.gpx')).toBeNull();
    expect(screen.getByText('fixture-B.gpx')).toBeTruthy();
    expect(onRoutesChange).not.toHaveBeenCalledWith([routeA]);
    expect(deleteTravelRouteFile).not.toHaveBeenCalled();
  });
  it('hides prior loaded rows immediately and ignores a late rejected request', async () => {
    const b = deferred<typeof routeB[]>();
    const c = deferred<typeof routeA[]>();
    (listTravelRouteFiles as jest.Mock).mockResolvedValueOnce([routeA]).mockReturnValueOnce(b.promise).mockReturnValueOnce(c.promise);
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload />);
    expect(await screen.findByText('fixture-A.gpx')).toBeTruthy();
    await screen.rerender(<TravelRouteFilesPanel travelId={2} allowUpload />);
    expect(screen.queryByText('fixture-A.gpx')).toBeNull();
    expect(screen.queryByText('Удалить')).toBeNull();
    await screen.rerender(<TravelRouteFilesPanel travelId={3} allowUpload />);
    await act(async () => c.resolve([routeA]));
    await act(async () => b.reject(new Error('fixture-late-error')));
    expect(screen.queryByText('fixture-late-error')).toBeNull();
    expect(screen.getByText('fixture-A.gpx')).toBeTruthy();
  });
  it('cancels the old confirmation after a travel switch and permits deleting the current fixture', async () => {
    const confirmation = deferred<boolean>();
    (confirmAction as jest.Mock).mockReturnValueOnce(confirmation.promise).mockResolvedValueOnce(true);
    (listTravelRouteFiles as jest.Mock).mockResolvedValueOnce([routeA]).mockResolvedValueOnce([routeB]).mockResolvedValueOnce([]);
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload />);
    expect(await screen.findByText('fixture-A.gpx')).toBeTruthy();
    await fireEvent.press(screen.getByText('Удалить'));
    await screen.rerender(<TravelRouteFilesPanel travelId={2} allowUpload />);
    await act(async () => confirmation.resolve(true));
    expect(deleteTravelRouteFile).not.toHaveBeenCalled();
    expect(await screen.findByText('fixture-B.gpx')).toBeTruthy();
    await fireEvent.press(screen.getByText('Удалить'));
    await waitFor(() => expect(deleteTravelRouteFile).toHaveBeenCalledWith(2, 22));
    expect(deleteTravelRouteFile).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('fixture-B.gpx')).toBeNull());
  });
  it('does not publish a response after unmount', async () => {
    const a = deferred<typeof routeA[]>();
    (listTravelRouteFiles as jest.Mock).mockReturnValueOnce(a.promise);
    const onRoutesChange = jest.fn();
    const screen = await render(<TravelRouteFilesPanel travelId={1} onRoutesChange={onRoutesChange} />);
    await screen.unmount();
    await act(async () => a.resolve([routeA]));
    expect(onRoutesChange).not.toHaveBeenCalledWith([routeA]);
  });
});

describe('TravelRouteFilesPanel list failure and retry', () => {
  const emptyLabel = 'Файлы маршрута пока не добавлены.';
  beforeEach(() => {
    jest.clearAllMocks();
    (listTravelRouteFiles as jest.Mock).mockReset();
    Object.defineProperty(Platform, 'OS', { value: 'web' });
  });
  afterEach(() => Object.defineProperty(Platform, 'OS', { value: ORIGINAL_PLATFORM_OS }));

  it('distinguishes 503 from an empty list and allows only one retry before a populated response', async () => {
    const response = deferred<typeof routeA[]>();
    (listTravelRouteFiles as jest.Mock).mockRejectedValueOnce(new Error('503 fixture')).mockReturnValueOnce(response.promise);
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload />);
    expect(await screen.findByText('503 fixture')).toBeTruthy();
    expect(screen.queryByText(emptyLabel)).toBeNull();
    const retry = screen.getByTestId('travel-route-list-retry');
    const onPress = retry.props.onPress;
    await act(async () => { onPress(); onPress(); });
    expect(listTravelRouteFiles).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(emptyLabel)).toBeNull();
    await act(async () => response.resolve([routeA]));
    expect(screen.getByText('fixture-A.gpx')).toBeTruthy();
    expect(screen.queryByText('503 fixture')).toBeNull();
    expect(screen.queryByTestId('travel-route-list-retry')).toBeNull();
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
  });

  it('shows empty only after the actual successful response and preserves an upload validation error during list retry', async () => {
    (listTravelRouteFiles as jest.Mock).mockRejectedValueOnce(new Error('503 fixture')).mockResolvedValueOnce([]);
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload />);
    expect(await screen.findByText('503 fixture')).toBeTruthy();
    await fireEvent(screen.getByTestId('travel-route-files-panel'), 'drop', makeDropEvent([new File(['text'], 'notes.txt')]));
    const uploadError = 'Поддерживаются только файлы .gpx и .kml';
    expect(screen.getByText(uploadError)).toBeTruthy();
    expect(screen.getByText('503 fixture')).toBeTruthy();
    expect(screen.queryByText(emptyLabel)).toBeNull();
    await fireEvent.press(screen.getByTestId('travel-route-list-retry'));
    expect(await screen.findByText(emptyLabel)).toBeTruthy();
    expect(screen.getByText(uploadError)).toBeTruthy();
    expect(screen.queryByText('503 fixture')).toBeNull();
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
  });

  it.each(['', '   '])('uses a localized nonempty list error for an empty rejection message %j', async (message) => {
    (listTravelRouteFiles as jest.Mock).mockRejectedValueOnce(new Error(message)).mockResolvedValueOnce([]);
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload />);
    expect(await screen.findByText('Не удалось загрузить файлы маршрута')).toBeTruthy();
    expect(screen.queryByText(emptyLabel)).toBeNull();
    await fireEvent.press(screen.getByTestId('travel-route-list-retry'));
    expect(await screen.findByText(emptyLabel)).toBeTruthy();
  });

  it.each(['android', 'ios'])('can retry a second failure without claiming empty on %s', async (os) => {
    Object.defineProperty(Platform, 'OS', { value: os });
    (listTravelRouteFiles as jest.Mock).mockRejectedValueOnce(new Error('503 fixture'))
      .mockRejectedValueOnce(new Error('503 retry fixture')).mockResolvedValueOnce([]);
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload />);
    await fireEvent.press(await screen.findByTestId('travel-route-list-retry'));
    expect(await screen.findByText('503 retry fixture')).toBeTruthy();
    expect(screen.queryByText(emptyLabel)).toBeNull();
    await fireEvent.press(screen.getByTestId('travel-route-list-retry'));
    expect(await screen.findByText(emptyLabel)).toBeTruthy();
    expect(listTravelRouteFiles).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId('travel-route-list-retry')).toBeNull();
  });

  it('ignores a pending retry from a previous article after the keyed owner changes', async () => {
    const response = deferred<typeof routeA[]>();
    (listTravelRouteFiles as jest.Mock).mockRejectedValueOnce(new Error('503 fixture')).mockReturnValueOnce(response.promise).mockResolvedValueOnce([routeB]);
    const screen = await render(<TravelRouteFilesPanel travelId={1} allowUpload />);
    await fireEvent.press(await screen.findByTestId('travel-route-list-retry'));
    await screen.rerender(<TravelRouteFilesPanel travelId={2} allowUpload />);
    expect(await screen.findByText('fixture-B.gpx')).toBeTruthy();
    await act(async () => response.reject(new Error('old retry fixture')));
    expect(screen.queryByText('old retry fixture')).toBeNull();
    expect(screen.queryByTestId('travel-route-list-retry')).toBeNull();
    expect(screen.getByText('fixture-B.gpx')).toBeTruthy();
  });
});

describe.each(['ios', 'android'] as const)('TravelRouteFilesPanel native picker %s', platform => {
  const failureLabel = 'Не удалось открыть выбор файла. Попробуйте ещё раз.';
  const picker = jest.mocked(DocumentPicker.getDocumentAsync);
  const cancel = { canceled: true, assets: null } as const;
  const picked = { canceled: false, assets: [{ uri: 'file:///synthetic/route.gpx', name: 'route.gpx', mimeType: 'application/gpx+xml' }] } as const;
  type PickerResult = Awaited<ReturnType<typeof DocumentPicker.getDocumentAsync>>;
  const setOwner = (id: string | null) => {
    const proof = beginAuthPublication()!;
    useAuthStore.setState({ authReady: true, isAuthenticated: !!id, userId: id });
    proof.finish(true);
  };
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
    resetAuthTransitionForTests(); setOwner('77'); jest.clearAllMocks();
    picker.mockReset();
    jest.mocked(listTravelRouteFiles).mockResolvedValue([]);
    jest.mocked(uploadTravelRouteFile).mockResolvedValue({ id: 1, original_name: 'route.gpx', ext: 'gpx' } as Awaited<ReturnType<typeof uploadTravelRouteFile>>);
  });
  afterEach(() => {
    resetAuthTransitionForTests();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: ORIGINAL_PLATFORM_OS });
  });

  it('handles provider rejection without raw details, quiet cancel and explicit successful retry', async () => {
    picker.mockRejectedValueOnce(new Error('synthetic provider /secret/path'))
      .mockResolvedValueOnce(cancel as PickerResult).mockResolvedValueOnce(picked as unknown as PickerResult);
    const view = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await fireEvent.press(view.getByTestId('route-upload-button'));
    expect(await view.findByText(failureLabel)).toBeTruthy();
    expect(view.queryByText('synthetic provider /secret/path')).toBeNull();
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId('route-upload-button'));
    expect(view.queryByText(failureLabel)).toBeNull();
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId('route-upload-button'));
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({ multiple: true }));
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
    await fireEvent.press(await view.findByTestId('route-upload-confirm'));
    await waitFor(() => expect(uploadTravelRouteFile).toHaveBeenCalledWith(640, {
      uri: 'file:///synthetic/route.gpx', name: 'route.gpx', type: 'application/gpx+xml',
    }, expect.objectContaining({ expectedOwner: '77' })));
    expect(picker).toHaveBeenCalledTimes(3);
    expect(uploadTravelRouteFile).toHaveBeenCalledTimes(1);
    expect(view.queryByText(failureLabel)).toBeNull();
  });

  it('checks the actual native copy before reading and permits another valid selection in the batch', async () => {
    jest.mocked(inspectCacheEntry).mockResolvedValueOnce({ exists: true, isDirectory: false, modifiedMs: null, size: 20 * 1024 * 1024 + 1 });
    picker.mockResolvedValueOnce({ canceled: false, assets: [
      { uri: 'file:///synthetic/huge.gpx', name: 'huge.gpx', size: 5 }, picked.assets[0],
    ] });
    const view = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await fireEvent.press(view.getByTestId('route-upload-button'));
    expect(await view.findByText('Файл больше 20 МБ.')).toBeTruthy();
    expect(readUriAsText).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByTestId('route-upload-confirm'));
    await waitFor(() => expect(uploadTravelRouteFile).toHaveBeenCalledTimes(1));
    expect(jest.mocked(uploadTravelRouteFile).mock.calls[0][1].name).toBe('route.gpx');
  });

  it('coalesces same-event retained callbacks while chooser is pending; old owner A/B/A result cannot attach', async () => {
    const a = deferred<PickerResult>();
    picker.mockReturnValueOnce(a.promise).mockResolvedValueOnce(picked as unknown as PickerResult);
    const view = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    const old = view.getByTestId('route-upload-button').props.onPress;
    let inFlight!: Promise<void>;
    await act(async () => { inFlight = old(); void old(); await Promise.resolve(); });
    expect(picker).toHaveBeenCalledTimes(1);
    await act(async () => { setOwner('88'); });
    await act(async () => { setOwner('77'); });
    await act(async () => { a.resolve(picked as unknown as PickerResult); await inFlight; });
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
    expect(view.queryByText(failureLabel)).toBeNull();
    await act(async () => { await old(); });
    expect(picker).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByTestId('route-upload-button'));
    await fireEvent.press(await view.findByTestId('route-upload-confirm'));
    await waitFor(() => expect(uploadTravelRouteFile).toHaveBeenCalledTimes(1));
  });

  it('ignores late provider rejection and valid choices after article ABA/unmount and permission-to-upload retirement', async () => {
    const rejection = deferred<PickerResult>(), late = deferred<PickerResult>(), unmounted = deferred<PickerResult>();
    picker.mockReturnValueOnce(rejection.promise).mockReturnValueOnce(late.promise).mockReturnValueOnce(unmounted.promise);
    const view = await render(<TravelRouteFilesPanel travelId={640} allowUpload />);
    let pending!: Promise<void>;
    await act(async () => { pending = view.getByTestId('route-upload-button').props.onPress(); await Promise.resolve(); });
    await view.rerender(<TravelRouteFilesPanel travelId={641} allowUpload />);
    await view.rerender(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await act(async () => { rejection.reject(new Error('retired provider')); await pending; });
    expect(view.queryByText(failureLabel)).toBeNull();
    await act(async () => { pending = view.getByTestId('route-upload-button').props.onPress(); await Promise.resolve(); });
    await view.rerender(<TravelRouteFilesPanel travelId={640} allowUpload={false} />);
    await view.rerender(<TravelRouteFilesPanel travelId={640} allowUpload />);
    await act(async () => { late.resolve(picked as unknown as PickerResult); await pending; });
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
    await act(async () => { pending = view.getByTestId('route-upload-button').props.onPress(); await Promise.resolve(); });
    await view.unmount();
    await act(async () => { unmounted.resolve(picked as unknown as PickerResult); await pending; });
    expect(uploadTravelRouteFile).not.toHaveBeenCalled();
    expect(picker).toHaveBeenCalledTimes(3);
  });
});
