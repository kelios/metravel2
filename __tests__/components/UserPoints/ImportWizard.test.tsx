import { act, render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ImportWizard } from '@/components/UserPoints/ImportWizard';
import { Platform } from 'react-native';
import { beginAuthPublication } from '@/utils/authTransition';
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb';
import { deleteAsync, isShareAvailable, shareAsync, writeAsStringAsync } from '@/utils/fileTransfer';
import { userPointDetailsStore } from '@/components/UserPoints/userPointDetailsStore';
import { decodeImportCommit } from '@/api/pointImportCodec';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import type { ImportPreviewResult } from '@/types/userPoints';

jest.mock('@/utils/downloadUrlOnWeb', () => ({ downloadBlobOnWeb: jest.fn() }));
jest.mock('@/utils/fileTransfer', () => ({
  resolveCacheDirectory: () => 'file://fixture/',
  isShareAvailable: jest.fn(), shareAsync: jest.fn(), deleteAsync: jest.fn(), writeAsStringAsync: jest.fn(),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('@/api/userPoints', () => ({
  userPointsApi: {
    previewImport: jest.fn(),
    importPoints: jest.fn(),
  },
}));

describe('ImportWizard', () => {
  const mockOnComplete = jest.fn();
  const mockOnCancel = jest.fn();

  const renderWithClient = async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    return await render(
      <QueryClientProvider client={client}>
        <ImportWizard onComplete={mockOnComplete} onCancel={mockOnCancel} />
      </QueryClientProvider>
    );
  };

  const renderWithClientAndSpy = async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    const invalidateSpy = jest.spyOn(client, 'invalidateQueries');

    const utils = await render(
      <QueryClientProvider client={client}>
        <ImportWizard onComplete={mockOnComplete} onCancel={mockOnCancel} />
      </QueryClientProvider>
    );

    return { ...utils, client, invalidateSpy };
  };

  const mockGetDocumentAsync = require('expo-document-picker').getDocumentAsync as jest.Mock;
  const mockPreviewImport = require('@/api/userPoints').userPointsApi.previewImport as jest.Mock;
  const mockImportPoints = require('@/api/userPoints').userPointsApi.importPoints as jest.Mock;

  const mockAsset = {
    uri: 'file://test.geojson',
    name: 'Saved Places.geojson',
    size: 123,
    mimeType: 'application/geo+json',
  };

  const previewResult: ImportPreviewResult = {
    importId: 'preview-1',
    dryRun: true,
    source: 'geojson',
    dedupePolicy: 'merge',
    points: [
      {
        name: 'Point 1',
        description: null,
        latitude: 1,
        longitude: 2,
        address: null,
        color: 'brown',
        status: 'planned',
        source: 'geojson',
        originalId: null,
        categoryIds: [],
      },
    ],
    summary: {
      totalParsed: 1,
      valid: 1,
      created: 0,
      updated: 0,
      skipped: 0,
      duplicates: 0,
      warnings: [],
      errors: [],
    },
  };

  // #1831: ключ коллекции несёт владельца, а импорт доступен только вошедшему —
  // без вошедшего набор проверял бы гостевой ключ, по которому мастер не ходит.
  const OWNER = '7';

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: OWNER });
    mockGetDocumentAsync.mockResolvedValue({ canceled: false, assets: [mockAsset] });
    mockPreviewImport.mockResolvedValue(previewResult);
    mockImportPoints.mockResolvedValue({
      importId: 'commit-1', dedupePolicy: 'merge', totalParsed: 1, created: 1, updated: 0, skipped: 0, errors: [],
    });
  });

  it('should render intro step with single import button', async () => {
    await renderWithClient();

    expect(screen.getAllByText('Импорт точек').length).toBeGreaterThan(0);
    expect(screen.getByText('Отмена')).toBeTruthy();
  });

  it('should send the file to the server dry-run preview and move to preview', async () => {
    await renderWithClient();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);

    expect(mockGetDocumentAsync).toHaveBeenCalled();

    expect(await screen.findByText('Предпросмотр данных')).toBeTruthy();
    expect(mockPreviewImport).toHaveBeenCalledWith(mockAsset, { assertCurrent: expect.any(Function) });
    expect(screen.getByText(/Найдено точек:\s*1/)).toBeTruthy();
  });

  it('should allow going back to intro from preview', async () => {
    await renderWithClient();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);
    await screen.findByText('Предпросмотр данных');

    await fireEvent.press(screen.getByText('Назад'));
    expect(screen.getAllByText('Импорт точек').length).toBeGreaterThan(0);
  });

  it('should call onCancel when cancel button is pressed', async () => {
    await renderWithClient();

    const cancelButton = screen.getByText('Отмена');
    await fireEvent.press(cancelButton);

    expect(mockOnCancel).toHaveBeenCalled();
  });

  it('should import after preview via non-dry-run call', async () => {
    await renderWithClient();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);
    await screen.findByText('Предпросмотр данных');

    await fireEvent.press(screen.getByText('Импортировать'));

    await waitFor(() => {
      expect(mockImportPoints).toHaveBeenCalledWith(mockAsset, { dedupePolicy: 'merge', assertCurrent: expect.any(Function) });
    });

    expect(await screen.findByText('Импорт завершен!')).toBeTruthy();
    // #2238: форма числа по правилам языка — «1 точка», не «1 точек».
    expect(screen.getByText(/Создано:\s*1\s*точка/)).toBeTruthy();
  });

  it('should invalidate userPoints query after successful import', async () => {
    const { invalidateSpy } = await renderWithClientAndSpy();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);
    await screen.findByText('Предпросмотр данных');

    await fireEvent.press(screen.getByText('Импортировать'));

    await waitFor(() => {
      expect(mockImportPoints).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.userPointsAll(OWNER) });
    });
  });

  it('should allow closing complete screen', async () => {
    await renderWithClient();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);
    await screen.findByText('Предпросмотр данных');
    await fireEvent.press(screen.getByText('Импортировать'));
    await screen.findByText('Импорт завершен!');

    await fireEvent.press(screen.getByText('Готово'));

    expect(mockOnComplete).toHaveBeenCalled();
  });

  it('should show backend errors when preview returns no points', async () => {
    mockPreviewImport.mockResolvedValueOnce({
      ...previewResult,
      points: [],
      summary: { ...previewResult.summary, totalParsed: 0, valid: 0, errors: [{ reason: 'Unsupported file type', name: null, index: null }] },
    });

    await renderWithClient();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);

    expect(await screen.findByText(/Unsupported file type/)).toBeTruthy();
  });

  it('should surface a thrown preview error', async () => {
    mockPreviewImport.mockRejectedValueOnce(new Error('Network down'));

    await renderWithClient();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);

    expect(await screen.findByText(/Network down/)).toBeTruthy();
  });
  const openPreview = async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Импорт точек' }));
    await screen.findByText('Предпросмотр данных');
  };

  const issues = Array.from({ length: 6 }, (_, index) => ({
    index, reason: 'error-' + index, name: index === 0 ? null : 'name-' + index,
  }));
  const partial = decodeImportCommit({ created: 1, updated: 0, skipped: 8, totalParsed: 9, errors: issues, dedupePolicy: 'skip' });

  it('reveals every error and saves exactly those rows, not duplicates or a shifted preview name', async () => {
    mockPreviewImport.mockResolvedValueOnce({
      ...previewResult, dedupePolicy: 'skip',
      points: Array(3).fill(previewResult.points[0]),
      summary: { ...previewResult.summary, totalParsed: 9, valid: 3, errors: issues, skipped: 8 },
    });
    mockImportPoints.mockResolvedValueOnce(partial);
    await renderWithClient();
    await openPreview();
    expect(screen.getByText(/error-5/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Импортировать'));
    await screen.findByText(/Пропущено дубликатов: 2/);
    expect(screen.getByTestId('point-import-scroll')).toBeTruthy();
    expect(screen.getByText('Точка №1 — error-0')).toBeTruthy();
    expect(screen.getByText('Точка №6 — name-5 — error-5')).toBeTruthy();
    expect(screen.queryByText(/Пропущено: 8/)).toBeNull();
    jest.mocked(isShareAvailable).mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByText('Сохранить отчёт'));
    await waitFor(() => expect(shareAsync).toHaveBeenCalledTimes(1));
    expect(writeAsStringAsync).toHaveBeenCalledTimes(1);
    const [uri, contents] = jest.mocked(writeAsStringAsync).mock.calls[0];
    expect(contents.split('\n')).toHaveLength(6);
    expect(contents).toContain('Точка №6 — name-5 — error-5');
    expect(contents).not.toContain('Point 1');
    expect(deleteAsync).toHaveBeenCalledWith(uri, { idempotent: true });
    expect(mockImportPoints).toHaveBeenCalledTimes(1);
  });

  it('downloads locally on web and retires the report after a new session of the same owner', async () => {
    const os = Platform.OS;
    try {
      Platform.OS = 'web';
      mockImportPoints.mockResolvedValueOnce(decodeImportCommit({ ...partial, dedupePolicy: null }));
      jest.mocked(downloadBlobOnWeb).mockReturnValueOnce(true);
      await renderWithClient();
      await openPreview();
      await fireEvent.press(screen.getByText('Импортировать'));
      const save = await screen.findByRole('button', { name: 'Сохранить отчёт' });
      const stale = save.props.onPress;
      expect(screen.queryByText(/дубликатов/)).toBeNull();
      await fireEvent.press(save);
      expect(downloadBlobOnWeb).toHaveBeenCalledWith(expect.any(Blob), 'point-errors.txt');
      expect(shareAsync).not.toHaveBeenCalled();
      await act(async () => { beginAuthPublication()!.finish(true); });
      expect(screen.queryByText(/error-5/)).toBeNull();
      await act(async () => { await stale(); });
      expect(downloadBlobOnWeb).toHaveBeenCalledTimes(1);
    } finally { Platform.OS = os; }
  });

  it('ignores a picker returning after the user changes', async () => {
    let finish!: (value: unknown) => void;
    mockGetDocumentAsync.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await renderWithClient();
    await act(async () => { void screen.getByRole('button', { name: 'Импорт точек' }).props.onPress(); });
    await act(async () => {
      useAuthStore.setState({ userId: '8' });
      finish({ canceled: false, assets: [mockAsset] });
    });
    expect(mockPreviewImport).not.toHaveBeenCalled();
    expect(screen.queryByText(/geojson/)).toBeNull();
  });

  it('does not re-use stale actions after choosing another file and locks concurrent taps', async () => {
    await renderWithClient();
    await openPreview();
    const stale = screen.getByRole('button', { name: 'Импортировать' }).props.onPress;
    await fireEvent.press(screen.getByText('Назад'));
    const next = { ...mockAsset, name: 'two.kml' };
    mockGetDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [next] });
    await openPreview();
    expect(screen.getByText(/two.kml/)).toBeTruthy();
    await act(async () => { await stale(); });
    expect(mockImportPoints).not.toHaveBeenCalled();
    const active = screen.getByRole('button', { name: 'Импортировать' }).props.onPress;
    await act(async () => { await Promise.all([active(), active()]); });
    expect(mockImportPoints).toHaveBeenCalledTimes(1);
    expect(mockImportPoints.mock.calls[0][0]).toBe(next);
  });

  it('finishes refreshing merged points after Done closes the wizard during the first invalidation', async () => {
    const clear = jest.spyOn(userPointDetailsStore, 'clear');
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    try {
      const { invalidateSpy, unmount } = await renderWithClientAndSpy();
      invalidateSpy.mockImplementationOnce(() => pending);
      mockImportPoints.mockResolvedValueOnce(decodeImportCommit({
        dedupe_policy: 'merge', created: 0, updated: 1, skipped: 0, total_parsed: 1, errors: [],
      }));
      await openPreview();
      let importing!: Promise<void>;
      await act(async () => { importing = screen.getByRole('button', { name: 'Импортировать' }).props.onPress(); });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.userPointsAll(OWNER) });
      await fireEvent.press(screen.getByText('Готово'));
      expect(mockOnComplete).toHaveBeenCalledTimes(1);
      await unmount();
      release();
      await importing;
      expect(clear).toHaveBeenCalledTimes(1);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.userPointsSearchAll(OWNER) });
    } finally { release(); clear.mockRestore(); }
  });

  it('keeps unspecified skipped rows neutral if the server omitted diagnostics', async () => {
    mockImportPoints.mockResolvedValueOnce(decodeImportCommit({
      dedupe_policy: 'skip', created: 1, updated: 0, skipped: 6, total_parsed: 7,
    }));
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(screen.queryByText(/дубликатов/)).toBeNull();
    expect(screen.getByText(/Пропущено: 6/)).toBeTruthy();
  });

  it('does not clear another owner’s details after an awaited invalidation', async () => {
    const clear = jest.spyOn(userPointDetailsStore, 'clear');
    try {
      const { invalidateSpy } = await renderWithClientAndSpy();
      invalidateSpy.mockImplementationOnce(async () => { useAuthStore.setState({ userId: '8' }); });
      await openPreview();
      await fireEvent.press(screen.getByText('Импортировать'));
      expect(clear).not.toHaveBeenCalled();
      expect(invalidateSpy).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Импорт завершен!')).toBeNull();
    } finally { clear.mockRestore(); }
  });

  it('blocks an incomplete preview and never declares a malformed commit successful', async () => {
    mockPreviewImport.mockResolvedValueOnce({ ...previewResult, dedupePolicy: null });
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Назад'));
    await openPreview();
    mockImportPoints.mockResolvedValueOnce({ ...partial, created: null });
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(await screen.findByText(/Результат не подтверждён/)).toBeTruthy();
    expect(screen.queryByText('Импорт завершен!')).toBeNull();
    expect(screen.queryByText(/Создано:/)).toBeNull();
    expect(screen.getByText(/error-5/)).toBeTruthy();
  });
});
