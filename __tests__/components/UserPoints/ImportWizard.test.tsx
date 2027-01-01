import { projectImport } from '@/components/UserPoints/ImportLocationMap';
import { act, render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ImportWizard } from '@/components/UserPoints/ImportWizard';
import { Platform, View } from 'react-native';
import UserPointsScreen from '@/screens/tabs/UserPointsScreen';
import { PointStatus, type DedupePolicy } from '@/types/userPoints';
import { beginAuthPublication } from '@/utils/authTransition';
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb';
import { deleteAsync, isShareAvailable, shareAsync, writeAsStringAsync } from '@/utils/fileTransfer';
import { userPointDetailsStore } from '@/components/UserPoints/userPointDetailsStore';
import { decodeScopedImportCommit, InvalidScopedImportReceipt, type ScopedImportPreviewResult } from '@/api/pointImportCodec';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';

jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ authReady: true, isAuthenticated: true }) }));
jest.mock('expo-router', () => ({ useIsFocused: () => false }));
jest.mock('@/components/UserPoints/PointsList', () => {
  const { Text } = require('react-native');
  return {
    PointsList: ({ onImportPress }: { onImportPress: () => void }) => <Text onPress={onImportPress}>Открыть</Text>,
  };
});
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
    dedupePolicy: 'skip',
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
    mockGetDocumentAsync.mockReset().mockResolvedValue({ canceled: false, assets: [mockAsset] });
    mockPreviewImport.mockResolvedValue(previewResult);
    mockImportPoints.mockResolvedValue({
      importId: 'commit-1', source: 'geojson', dedupePolicy: 'skip', totalParsed: 1, created: 1, updated: 0, skipped: 0, errors: [], skippedDuplicates: null, receiptConfirmed: true,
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
    expect(mockPreviewImport).toHaveBeenCalledWith(mockAsset, { owner: OWNER, dedupePolicy: 'skip', defaultStatus: PointStatus.PLANNING, assertCurrent: expect.any(Function) });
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
      expect(mockImportPoints).toHaveBeenCalledWith(mockAsset, { owner: OWNER, dedupePolicy: 'skip', defaultStatus: PointStatus.PLANNING, assertCurrent: expect.any(Function) });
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
  const committed = (created: number, updated: number, skipped: number, total: number, errors: typeof issues = [], dedupePolicy: DedupePolicy = 'skip', duplicates = 0) => {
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
    await fireEvent.press(screen.getByText('Точка №6'));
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
    await fireEvent.press(screen.getByText('Посещено'));
    expect(mockPreviewImport).toHaveBeenCalledTimes(1);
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
    const merged = {
      ...previewResult, dedupePolicy: 'merge',
      points: Array(3).fill(previewResult.points[0]),
      summary: { ...previewResult.summary, totalParsed: 9, valid: 3, errors: issues, skipped: 6, duplicates: 2 },
    };
    mockPreviewImport.mockResolvedValueOnce({
      ...merged, dedupePolicy: 'skip', summary: { ...merged.summary, skipped: 8 },
    }).mockResolvedValueOnce(merged);
    mockImportPoints.mockResolvedValueOnce(partial);
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Обновить существующие точки'));
    await fireEvent.press(screen.getByText('Точка №6'));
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
      const summary = { ...previewResult.summary, duplicates: 1 };
      mockPreviewImport.mockResolvedValueOnce({ ...previewResult, summary: { ...summary, skipped: 1 } })
        .mockResolvedValueOnce({ ...previewResult, dedupePolicy: 'merge', summary });
      mockImportPoints.mockResolvedValueOnce(committed(0, 1, 0, 1, [], 'merge', 1));
      await openPreview();
      await fireEvent.press(screen.getByText('Обновить существующие точки'));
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

  it('skips a new collision between a clean preview and commit without asking for an extra choice', async () => {
    mockImportPoints.mockResolvedValueOnce(committed(0, 0, 1, 1, [], 'skip', 1));
    await renderWithClient();
    await openPreview();
    expect(screen.queryByText('Обновить существующие точки')).toBeNull();
    expect(mockImportPoints).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).toHaveBeenCalledWith(mockAsset, expect.objectContaining({ dedupePolicy: 'skip' }));
    expect(await screen.findByText(/Пропущено дубликатов: 1/)).toBeTruthy();
    expect(screen.getByText('Импорт завершен!')).toBeTruthy();
  });

  it('keeps the active radio mounted while a shorter recheck replaces a selected row', async () => {
    const point = previewResult.points[0];
    const mixed = { ...previewResult, points: [point, { ...point, status: 'planning', name: 'Point 2' }],
      summary: { ...previewResult.summary, valid: 2, totalParsed: 2 } };
    let finish!: (value: ScopedImportPreviewResult) => void;
    mockPreviewImport.mockResolvedValueOnce(mixed).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await renderWithClient();
    await openPreview();
    expect(screen.getAllByText('Планирую · Коричневый')).toHaveLength(2);
    await fireEvent.press(screen.getByText('Point 2'));
    const radio = () => screen.getByRole('radio', { name: 'Посещено' });
    const active = radio();
    await act(async () => { void active.props.onPress(); });
    expect(radio() === active).toBe(true);
    expect(screen.queryByText('Point 2')).toBeNull();
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
    await act(async () => { finish({ ...previewResult, points: [{ ...point, status: 'visited' }] }); });
    expect(radio() === active).toBe(true);
    expect(screen.getByText('Посещено · Коричневый')).toBeTruthy();
    await fireEvent.press(screen.getByText('Планирую'));
    const expected = expect.objectContaining({ defaultStatus: PointStatus.PLANNING, dedupePolicy: 'skip' });
    expect(mockPreviewImport).toHaveBeenLastCalledWith(mockAsset, expected);
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).toHaveBeenCalledWith(mockAsset, expected);
  });

  it('cannot authorize a server-selected merge policy instead of the requested skip', async () => {
    mockPreviewImport.mockResolvedValueOnce({ ...previewResult, dedupePolicy: 'merge', receiptConfirmed: true });
    await renderWithClient();
    await openPreview();
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Импортировать' }));
    expect(mockImportPoints).not.toHaveBeenCalled();
    expect(mockPreviewImport).toHaveBeenCalledWith(mockAsset, { owner: OWNER, dedupePolicy: 'skip', defaultStatus: PointStatus.PLANNING, assertCurrent: expect.any(Function) });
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

  const matches = {
    ...previewResult, points: Array(5).fill(previewResult.points[0]),
    summary: { ...previewResult.summary, totalParsed: 5, valid: 5, duplicates: 2, skipped: 2 },
  };

  describe('UserPointsScreen reopening', () => {
    const rn = require('react-native') as typeof import('react-native');
    const originalModal = rn.Modal;
    const open = () => fireEvent.press(screen.getByText('Открыть'));
    afterEach(() => { Object.assign(rn, { Modal: originalModal }); });

    const mount = async (retain: boolean) => {
      // The suite's Modal drops its children on hide. Also simulate a platform retaining them.
      if (retain) Object.assign(rn, { Modal: View });
      await render(<QueryClientProvider client={new QueryClient()}><UserPointsScreen /></QueryClientProvider>);
      await open();
    };

    it.each([true, false])('retires the completed attempt and its callbacks (retained=%s)', async retain => {
      mockPreviewImport.mockResolvedValue(matches);
      mockImportPoints.mockResolvedValueOnce(committed(3, 0, 2, 5, [], 'skip', 2));
      await mount(retain);
      await openPreview();
      await fireEvent.press(screen.getByText('Пропустить совпадения'));
      await open(); // Another request to show an already open wizard must not reset it.
      const submit = screen.getByRole('button', { name: 'Импортировать' }).props.onPress;
      await act(async () => { await Promise.all([submit(), submit()]); });
      expect(await screen.findByText('Импорт завершен!')).toBeTruthy();
      expect(screen.getByText(/Создано:.*3 точки/)).toBeTruthy();
      const done = screen.getByRole('button', { name: 'Готово' }).props.onPress;
      await act(async () => { done(); });
      await open();
      await act(async () => { done(); await submit(); });
      expect(screen.queryByText('Импорт завершен!')).toBeNull();
      expect(mockPreviewImport).toHaveBeenCalledTimes(2);
      const next = { ...mockAsset, name: 'next.geojson' };
      mockGetDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [next] });
      await openPreview();
      expect(mockPreviewImport).toHaveBeenLastCalledWith(next, expect.objectContaining({ owner: OWNER }));
      expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
      expect(mockImportPoints).toHaveBeenCalledTimes(1);
    });

    it('rejects close callbacks from a previous owner within the same opening', async () => {
      await mount(true);
      const cancel = screen.getByRole('button', { name: 'Отмена' }).props.onPress;
      await openPreview();
      await fireEvent.press(screen.getByText('Импортировать'));
      const done = (await screen.findByRole('button', { name: 'Готово' })).props.onPress;
      await act(async () => { useAuthStore.setState({ userId: '8' }); });
      await openPreview();
      expect(mockPreviewImport).toHaveBeenLastCalledWith(mockAsset, expect.objectContaining({ owner: '8' }));
      await act(async () => { cancel(); done(); });
      expect(screen.getByText('Предпросмотр данных')).toBeTruthy();
    });

    it('retires a pending picker and its cancel button before a new file is picked', async () => {
      let finish!: (value: unknown) => void;
      mockGetDocumentAsync.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
      await mount(true);
      await act(async () => { void screen.getByRole('button', { name: 'Импорт точек' }).props.onPress(); });
      const cancel = screen.getByRole('button', { name: 'Отмена' }).props.onPress;
      await act(async () => { cancel(); });
      await open();
      await act(async () => { cancel(); finish({ canceled: false, assets: [mockAsset] }); });
      expect(mockPreviewImport).not.toHaveBeenCalled();
      const next = { ...mockAsset, name: 'second.geojson' };
      mockGetDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [next] });
      await openPreview();
      expect(mockPreviewImport).toHaveBeenCalledTimes(1);
      expect(mockPreviewImport.mock.calls[0][0]).toBe(next);
      expect(mockImportPoints).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['skip', 'Пропустить совпадения', 2],
    ['merge', 'Обновить существующие точки', 0],
    ['duplicate', 'Создать копии', 0],
  ])('requires explicit %s and a matching new dry run', async (dedupePolicy, label, skipped) => {
    mockPreviewImport.mockResolvedValueOnce(matches).mockResolvedValueOnce({
      ...matches, dedupePolicy, summary: { ...matches.summary, skipped },
    });
    await renderWithClient();
    await openPreview();
    expect(screen.getByText(/Новых мест — 3, совпадений по координатам — 2/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(String(label)));
    const expected = { owner: OWNER, dedupePolicy, defaultStatus: PointStatus.PLANNING, assertCurrent: expect.any(Function) };
    expect(mockPreviewImport).toHaveBeenLastCalledWith(mockAsset, expected);
    expect(mockImportPoints).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).toHaveBeenCalledWith(mockAsset, expected);
  });

  it('avoids re-uploading unchanged settings but accepts explicit merge and retries a failed check', async () => {
    mockPreviewImport.mockResolvedValueOnce(matches).mockRejectedValueOnce(new Error()).mockResolvedValueOnce({
      ...matches, dedupePolicy: 'merge', summary: { ...matches.summary, skipped: 0 },
    });
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Планирую'));
    await fireEvent.press(screen.getByLabelText('Цвет Коричневый'));
    expect(mockPreviewImport).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Обновить существующие точки'));
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeDisabled();
    await fireEvent.press(screen.getByText('Обновить существующие точки'));
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeEnabled();
    await fireEvent.press(screen.getByText('Обновить существующие точки'));
    expect(mockPreviewImport).toHaveBeenCalledTimes(3);
    expect(mockImportPoints).not.toHaveBeenCalled();
  });

  it('uses server metadata for both explicit and defaulted points and sends the same defaults', async () => {
    const point = previewResult.points[0];
    const mixed = {
      ...previewResult, points: [{ ...point, status: 'archived', color: 'pink' }, { ...point, status: 'visited', color: 'green' }],
      summary: { ...previewResult.summary, valid: 2, totalParsed: 2 },
    };
    mockPreviewImport.mockResolvedValueOnce(previewResult).mockResolvedValueOnce(previewResult).mockResolvedValueOnce(mixed);
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Посещено'));
    await fireEvent.press(screen.getByLabelText('Цвет Зелёный'));
    const defaults = { owner: OWNER, dedupePolicy: 'skip', defaultStatus: 'visited', defaultColor: 'green', assertCurrent: expect.any(Function) };
    expect(mockPreviewImport).toHaveBeenLastCalledWith(mockAsset, defaults);
    expect(screen.getByText(/Архив.*Розовый/)).toBeTruthy();
    expect(screen.getByText('Посещено · Зелёный')).toBeTruthy();
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).toHaveBeenCalledWith(mockAsset, defaults);
  });

  it('retires old confirmations on a failed or mismatched recheck', async () => {
    mockPreviewImport.mockResolvedValueOnce(matches).mockResolvedValueOnce({
      ...matches, dedupePolicy: 'merge', summary: { ...matches.summary, skipped: 0 },
    }).mockRejectedValueOnce(new Error());
    await renderWithClient();
    await openPreview();
    await fireEvent.press(screen.getByText('Пропустить совпадения'));
    await fireEvent.press(screen.getByText('Импортировать'));
    await fireEvent.press(screen.getByText('Создать копии'));
    await fireEvent.press(screen.getByText('Импортировать'));
    expect(mockImportPoints).not.toHaveBeenCalled();
  });

  it('retires an outstanding preview and its saved write callback on Back', async () => {
    let finish!: (value: ScopedImportPreviewResult) => void;
    mockPreviewImport.mockResolvedValueOnce(previewResult).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await renderWithClient();
    await openPreview();
    const stale = screen.getByRole('button', { name: 'Импортировать' }).props.onPress;
    await act(async () => { void screen.getByRole('radio', { name: 'Посещено' }).props.onPress(); });
    expect(screen.getByRole('button', { name: 'Импортировать', disabled: true })).toBeTruthy();
    await act(async () => { await stale(); });
    await fireEvent.press(screen.getByText('Назад'));
    await act(async () => { finish(previewResult); });
    expect(screen.queryByText('Предпросмотр данных')).toBeNull();
    expect(mockImportPoints).not.toHaveBeenCalled();
  });

  it('inspects distant same-name points beyond the bounded map sample without writing', async () => {
    const points = Array.from({ length: 501 }, (_, i) => ({
      ...previewResult.points[0], latitude: i === 6 ? -35 : 50, address: 'Street ' + i,
    }));
    mockPreviewImport.mockResolvedValueOnce({ ...previewResult, points,
      summary: { ...previewResult.summary, valid: points.length, totalParsed: points.length } });
    await renderWithClient();
    await openPreview();
    expect(screen.getByText(/На карте 100 из 501/)).toBeTruthy();
    expect(screen.getByText(/Street 0/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Следующая страница'));
    await fireEvent.press(screen.getByText('-35° · 2°'));
    expect(screen.getByText(/Street 6/)).toBeTruthy();
    expect(mockImportPoints).not.toHaveBeenCalled();
  });

  it('pages through rejected rows separately from valid coordinates and preserves original indexes', async () => {
    const errors = Array.from({ length: 12 }, (_, i) => ({ index: i === 11 ? null : i + 1, name: null, reason: 'Reason ' + i }));
    mockPreviewImport.mockResolvedValueOnce({ ...previewResult,
      summary: { ...previewResult.summary, totalParsed: 13, skipped: 12, errors } });
    await renderWithClient();
    await openPreview();
    expect(screen.getByText('Точка №2 — Reason 0')).toBeTruthy();
    expect(screen.queryByText('Точка №12')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Следующая страница'));
    expect(screen.getByText('Точка №12 — Reason 10')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ошибка №12'));
    expect(screen.getByText('Reason 11')).toBeTruthy();
    expect(mockImportPoints).not.toHaveBeenCalled();
  });

  it('fits the dateline and projects the full extent including unsampled rows', () => {
    const point = previewResult.points[0];
    const west = { ...point, longitude: 179, latitude: 0 };
    const east = { ...point, longitude: -179, latitude: 0 };
    const map = projectImport([west, east, ...Array(500).fill(west)]);
    expect(map.east - map.west).toBe(2);
    expect(map.project(west).cx).toBeLessThan(map.project(east).cx);
    expect(map.sample).toHaveLength(100);
  });
});
