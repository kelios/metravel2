import { act, render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ImportWizard } from '@/components/UserPoints/ImportWizard';
import { Platform } from 'react-native';
import type { DedupePolicy } from '@/types/userPoints';
import { beginAuthPublication } from '@/utils/authTransition';
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb';
import { deleteAsync, isShareAvailable, shareAsync, writeAsStringAsync } from '@/utils/fileTransfer';
import { userPointDetailsStore } from '@/components/UserPoints/userPointDetailsStore';
import { decodeScopedImportCommit, InvalidScopedImportReceipt, type ScopedImportPreviewResult } from '@/api/pointImportCodec';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';

jest.mock('@/utils/downloadUrlOnWeb', () => ({ downloadBlobOnWeb: jest.fn() }));
jest.mock('@/utils/fileTransfer', () => ({
  resolveCacheDirectory: () => 'file://fixture/',
  isShareAvailable: jest.fn(), shareAsync: jest.fn(), deleteAsync: jest.fn(), writeAsStringAsync: jest.fn(),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('@/api/userPointImportScoped', () => ({
  scopedUserPointImport: {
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
  const mockPreviewImport = require('@/api/userPointImportScoped').scopedUserPointImport.previewImport as jest.Mock;
  const mockImportPoints = require('@/api/userPointImportScoped').scopedUserPointImport.importPoints as jest.Mock;

  const mockAsset = {
    uri: 'file://test.geojson',
    name: 'Saved Places.geojson',
    size: 123,
    mimeType: 'application/geo+json',
  };

  const previewResult: ScopedImportPreviewResult = {
    receiptConfirmed: true,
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
      importId: 'commit-1', source: 'geojson', dedupePolicy: 'merge', totalParsed: 1, created: 1, updated: 0, skipped: 0, errors: [], skippedDuplicates: null, receiptConfirmed: true,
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
    expect(mockPreviewImport).toHaveBeenCalledWith(mockAsset, { owner: OWNER, dedupePolicy: 'merge', assertCurrent: expect.any(Function) });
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
      expect(mockImportPoints).toHaveBeenCalledWith(mockAsset, { owner: OWNER, dedupePolicy: 'merge', assertCurrent: expect.any(Function) });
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

  it('shows a safe preview failure without an unproven server body', async () => {
    mockPreviewImport.mockRejectedValueOnce(new Error('Network down'));

    await renderWithClient();

    const importBtns = screen.getAllByText('Импорт точек');
    await fireEvent.press(importBtns[importBtns.length - 1]);

    expect(await screen.findByText(/Не удалось разобрать файл/)).toBeTruthy();
    expect(screen.queryByText(/Network down/)).toBeNull();
  });
  const openPreview = async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Импорт точек' }));
    await screen.findByText('Предпросмотр данных');
  };

  const issues = Array.from({ length: 6 }, (_, index) => ({
    index, reason: 'error-' + index, name: index === 0 ? null : 'name-' + index,
  }));
  const committed = (created: number, updated: number, skipped: number, total: number, errors: typeof issues = [], dedupePolicy: DedupePolicy = 'merge', duplicates = 0) => {
    const counts = { created, updated, skipped, total_parsed: total, errors };
    return decodeScopedImportCommit({
      ...counts, import_id: 'a1234567-1234-4123-8123-123456789abc', importId: 'a1234567-1234-4123-8123-123456789abc',
      expected_owner: OWNER, dry_run: false, source: 'geojson', totalParsed: total, dedupe_policy: dedupePolicy,
      summary: { ...counts, valid: total - errors.length, duplicates },
    }, OWNER, dedupePolicy);
  };
  const partial = committed(1, 2, 6, 9, issues, 'merge', 2);

  it.each([false, true])('exports all six preview errors locally, including an all-invalid file (%s)', async (allInvalid) => {
    const points = allInvalid ? [] : previewResult.points;
    mockPreviewImport.mockResolvedValueOnce({
      ...previewResult, points,
      summary: { ...previewResult.summary, totalParsed: points.length + issues.length,
        valid: points.length, errors: issues, duplicates: 0, skipped: issues.length },
    });
    jest.mocked(isShareAvailable).mockResolvedValueOnce(true);
    await renderWithClient();
    await openPreview();
    expect(screen.getByTestId('point-import-scroll')).toBeTruthy();
    expect(screen.getByText('Точка №1 — error-0')).toBeTruthy();
    expect(screen.getByText('Точка №6 — name-5 — error-5')).toBeTruthy();
    const commit = screen.getByRole('button', { name: 'Импортировать' });
    if (allInvalid) expect(commit).toBeDisabled();
    else expect(commit).toBeEnabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Сохранить отчёт' }));
    await waitFor(() => expect(shareAsync).toHaveBeenCalledTimes(1));
    expect(writeAsStringAsync).toHaveBeenCalledTimes(1);
    const [uri, contents] = jest.mocked(writeAsStringAsync).mock.calls[0];
    expect(contents.split('\n')).toEqual([
      'Точка №1 — error-0',
      ...issues.slice(1).map(issue => 'Точка №' + (issue.index + 1) + ' — ' + issue.name + ' — ' + issue.reason),
    ]);
    expect(contents).not.toContain('Point 1');
    expect(contents).not.toContain('дубликатов');
    expect(deleteAsync).toHaveBeenCalledWith(uri, { idempotent: true });
    expect(mockImportPoints).not.toHaveBeenCalled();
    expect(screen.getByText('Предпросмотр данных')).toBeTruthy();
    if (allInvalid) expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
    else expect(screen.getByRole('button', { name: 'Импортировать' })).toBeEnabled();
  });

  it('downloads all-invalid preview on web and retires the callback when its file or owner changes', async () => {
    const os = Platform.OS;
    try {
      Platform.OS = 'web';
      const invalid = { ...previewResult, points: [],
        summary: { ...previewResult.summary, totalParsed: issues.length, valid: 0, errors: issues, skipped: issues.length } };
      mockPreviewImport.mockResolvedValue(invalid);
      jest.mocked(downloadBlobOnWeb).mockReturnValueOnce(false).mockReturnValueOnce(true);
      await renderWithClient();
      await openPreview();
      const save = screen.getByRole('button', { name: 'Сохранить отчёт' });
      const stale = save.props.onPress;
      await fireEvent.press(save);
      expect(screen.getByText('Не удалось сохранить отчёт.')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Сохранить отчёт' }));
      expect(screen.queryByText('Не удалось сохранить отчёт.')).toBeNull();
      expect(downloadBlobOnWeb).toHaveBeenCalledWith(expect.any(Blob), 'point-errors.txt');
      expect(shareAsync).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();

      await fireEvent.press(screen.getByRole('button', { name: 'Назад' }));
      mockGetDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [{ ...mockAsset, name: 'Other.geojson' }] });
      await openPreview();
      await act(async () => { await stale(); });
      expect(downloadBlobOnWeb).toHaveBeenCalledTimes(2);
      const oldOwnerSave = screen.getByRole('button', { name: 'Сохранить отчёт' }).props.onPress;
      await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '8' }));
      expect(screen.queryByText(/error-5/)).toBeNull();
      await act(async () => { await oldOwnerSave(); });
      expect(downloadBlobOnWeb).toHaveBeenCalledTimes(2);
      expect(mockImportPoints).not.toHaveBeenCalled();
    } finally { Platform.OS = os; }
  });

  it('does not start a commit or change the file during preview report export, nor reuse its callback after commit', async () => {
    mockPreviewImport.mockResolvedValueOnce({
      ...previewResult,
      summary: { ...previewResult.summary, totalParsed: 1 + issues.length, valid: 1, errors: issues, skipped: issues.length },
    });
    mockImportPoints.mockResolvedValueOnce(committed(1, 0, issues.length, 1 + issues.length, issues));
    let finishWrite!: () => void;
    jest.mocked(isShareAvailable).mockResolvedValueOnce(true);
    jest.mocked(writeAsStringAsync).mockReturnValueOnce(new Promise<void>(resolve => { finishWrite = resolve; }));
    await renderWithClient();
    await openPreview();
    const save = screen.getByRole('button', { name: 'Сохранить отчёт' });
    const retainedSave = save.props.onPress;
    const retainedCommit = screen.getByRole('button', { name: 'Импортировать' }).props.onPress;
    const retainedBack = screen.getByRole('button', { name: 'Назад' }).props.onPress;
    let saving!: Promise<void>;
    await act(async () => { saving = retainedSave(); });
    await waitFor(() => expect(writeAsStringAsync).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Назад' })).toBeDisabled();
    await act(async () => { await retainedCommit(); retainedBack(); });
    expect(mockImportPoints).not.toHaveBeenCalled();
    expect(screen.getByText('Предпросмотр данных')).toBeTruthy();
    await act(async () => { finishWrite(); await saving; });
    await waitFor(() => expect(shareAsync).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByRole('button', { name: 'Импортировать' }));
    await screen.findByText('Импорт завершен!');
    await act(async () => { await retainedSave(); });
    expect(writeAsStringAsync).toHaveBeenCalledTimes(1);
    expect(mockImportPoints).toHaveBeenCalledTimes(1);
  });

  it('reveals every error and saves exactly those rows, not duplicates or a shifted preview name', async () => {
    mockPreviewImport.mockResolvedValueOnce({
      ...previewResult, dedupePolicy: 'merge',
      points: Array(3).fill(previewResult.points[0]),
      summary: { ...previewResult.summary, totalParsed: 9, valid: 3, errors: issues, skipped: 6, duplicates: 2 },
    });
    mockImportPoints.mockResolvedValueOnce(partial);
    await renderWithClient();
    await openPreview();
    expect(screen.getByText(/error-5/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Импортировать'));
    await screen.findByText('Импорт завершен!');
    expect(screen.queryByText(/Пропущено дубликатов/)).toBeNull();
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
      mockImportPoints.mockResolvedValueOnce({ ...partial, dedupePolicy: null, receiptConfirmed: false, skippedDuplicates: null });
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
      mockImportPoints.mockResolvedValueOnce(committed(0, 1, 0, 1));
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
    mockImportPoints.mockResolvedValueOnce({ ...committed(1, 0, 6, 7, [], 'skip'), receiptConfirmed: false, skippedDuplicates: null });
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(screen.queryByText(/дубликатов/)).toBeNull();
    expect(screen.getByText(/Неподтверждённые данные/)).toBeTruthy();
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

  it('retires old preview diagnostics on an unproven commit response and never retries or reads private queries', async () => {
    const { invalidateSpy } = await renderWithClientAndSpy();
    mockPreviewImport.mockResolvedValueOnce({
      ...previewResult, summary: { ...previewResult.summary, totalParsed: 7, valid: 1, skipped: 6, errors: issues },
    });
    mockImportPoints.mockRejectedValueOnce(new InvalidScopedImportReceipt());
    await openPreview();
    const stale = screen.getByRole('button', { name: 'Сохранить отчёт' }).props.onPress;
    const commit = screen.getByRole('button', { name: 'Импортировать' }).props.onPress;
    await fireEvent.press(screen.getByRole('button', { name: 'Импортировать' }));
    expect(await screen.findByText(/Результат не подтверждён/)).toBeTruthy();
    expect(screen.queryByText(/error-5/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Сохранить отчёт' })).toBeNull();
    await act(async () => { await stale(); await commit(); });
    expect(mockImportPoints).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(writeAsStringAsync).not.toHaveBeenCalled();
  });

  it('cannot authorize a server-selected skip policy instead of the requested merge', async () => {
    mockPreviewImport.mockResolvedValueOnce({ ...previewResult, dedupePolicy: 'skip', receiptConfirmed: true });
    await renderWithClient();
    await openPreview();
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Импортировать' }));
    expect(mockImportPoints).not.toHaveBeenCalled();
    expect(mockPreviewImport).toHaveBeenCalledWith(mockAsset, { owner: OWNER, dedupePolicy: 'merge', assertCurrent: expect.any(Function) });
  });

  it('blocks an incomplete preview and never declares a malformed commit successful', async () => {
    mockPreviewImport.mockResolvedValueOnce({ ...previewResult, dedupePolicy: null });
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Назад'));
    await openPreview();
    mockImportPoints.mockResolvedValueOnce({ ...partial, created: null, receiptConfirmed: false });
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(await screen.findByText(/Результат не подтверждён/)).toBeTruthy();
    expect(screen.queryByText('Импорт завершен!')).toBeNull();
    expect(screen.queryByText(/Создано:/)).toBeNull();
    expect(screen.getByText(/error-5/)).toBeTruthy();
  });
});
