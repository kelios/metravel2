// #2127: удаление путешествия — один канал вопросов и сообщений.
// Web: ConfirmDialog в ListTravelLayout (deleteId), ошибка внутри диалога.
// Native: confirmAction (системный Alert), отказ сервера — тостом; повторное
// «Удалить» после закрытия Alert без выбора снова спрашивает (раньше молчало).
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { useListTravelDelete } from '@/components/listTravel/hooks/useListTravelDelete';
import { showToastMessage } from '@/utils/toast';
import { deleteTravel } from '@/api/travelsApi';
import { useAuthStore } from '@/stores/authStore';
import { ApiError as OwnerMismatchApiError } from '@/api/clientErrors';
import { clearSessionTokens } from '@/utils/authTokenStore';
import * as confirmation from '@/utils/confirmAction';

jest.mock('@/utils/secureStorage', () => ({ ...jest.requireActual('@/utils/secureStorage'), removeSecureItems: jest.fn(async () => undefined) }));

jest.mock('@/utils/toast', () => ({
  ...jest.requireActual('@/utils/toast'),
  showToastMessage: jest.fn(async () => undefined),
}));

jest.mock('@/api/travelsApi', () => ({
  deleteTravel: jest.fn(async () => undefined),
}));

type AlertButton = { text: string; style?: string; onPress?: () => void };

const originalPlatform = Platform.OS;
const setPlatform = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

async function renderDeleteHook() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return await renderHook(() => useListTravelDelete(), { wrapper });
}

describe('useListTravelDelete (#2127)', () => {
  let alertSpy: jest.SpyInstance;
  const prior = useAuthStore.getState();

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '900001' });
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    alertSpy.mockRestore();
    setPlatform(originalPlatform);
    useAuthStore.setState(prior);
  });

  const alertButtons = (call = 0) => alertSpy.mock.calls[call][2] as AlertButton[];

  it('web: вопрос — ConfirmDialog через deleteId, системный Alert не трогается', async () => {
    setPlatform('web');
    const { result } = await renderDeleteHook();

    await act(() => result.current.requestDelete(42));

    expect(result.current.deleteId).toBe(42);
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('retires a retained web confirmation after a successful terminal delete, while allowing a fresh intent', async () => {
    setPlatform('web');
    const { result } = await renderDeleteHook();
    await act(() => result.current.requestDelete(42));
    const retained = result.current.confirmDelete;
    await act(async () => retained());
    await waitFor(() => expect(showToastMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' })));
    expect(result.current.deleteId).toBeNull();
    const retiredScope = jest.mocked(deleteTravel).mock.calls[0][1];
    await waitFor(() => expect(() => retiredScope.beforeFetch()).toThrow('Settings owner changed'));
    await act(async () => retained());
    expect(deleteTravel).toHaveBeenCalledTimes(1);
    await act(() => result.current.requestDelete(43));
    await act(async () => result.current.confirmDelete());
    await waitFor(() => expect(deleteTravel).toHaveBeenCalledTimes(2));
    expect(deleteTravel).toHaveBeenLastCalledWith('43', expect.objectContaining({ owner: '900001' }));
  });

  it('retains the visible web error for one explicit retry but retires the callback after already-deleted settlement', async () => {
    setPlatform('web');
    jest.mocked(deleteTravel).mockRejectedValueOnce(new Error('HTTP 503'))
      .mockRejectedValueOnce(new OwnerMismatchApiError(404, 'Not found'));
    const { result } = await renderDeleteHook();
    await act(() => result.current.requestDelete(42));
    const retained = result.current.confirmDelete;
    await act(async () => retained());
    await waitFor(() => expect(result.current.deleteError).not.toBeNull());
    expect(result.current.deleteId).toBe(42);
    expect(deleteTravel).toHaveBeenCalledTimes(1);
    await act(async () => result.current.confirmDelete());
    await waitFor(() => expect(result.current.deleteId).toBeNull());
    const retiredScope = jest.mocked(deleteTravel).mock.calls[1][1];
    await waitFor(() => expect(() => retiredScope.beforeFetch()).toThrow('Settings owner changed'));
    await act(async () => retained());
    expect(deleteTravel).toHaveBeenCalledTimes(2);
  });

  it('native: «Удалить» в confirmAction удаляет маршрут и показывает тост успеха', async () => {
    setPlatform('ios');
    const { result } = await renderDeleteHook();

    await act(() => result.current.requestDelete(42));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(deleteTravel).not.toHaveBeenCalled();

    await act(async () => {
      alertButtons().find((b) => b.style === 'destructive')?.onPress?.();
    });

    await waitFor(() => expect(deleteTravel).toHaveBeenCalledWith('42', expect.objectContaining({ owner: '900001', beforeFetch: expect.any(Function) })));
    await waitFor(() => expect(showToastMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' })));
  });

  it('native: «Отмена» ничего не удаляет; повторный запрос того же маршрута снова спрашивает', async () => {
    setPlatform('android');
    const { result } = await renderDeleteHook();

    await act(() => result.current.requestDelete(7));
    await act(async () => {
      (alertSpy.mock.calls[0][3] as { onDismiss?: () => void }).onDismiss?.();
    });
    await act(() => result.current.requestDelete(7));

    expect(alertSpy).toHaveBeenCalledTimes(2);
    expect(deleteTravel).not.toHaveBeenCalled();
  });

  it('native: отказ сервера — причина тостом, а не вторым Alert', async () => {
    setPlatform('ios');
    (deleteTravel as jest.Mock).mockRejectedValueOnce(new Error('HTTP 500'));
    const { result } = await renderDeleteHook();

    await act(() => result.current.requestDelete(42));
    await act(async () => {
      alertButtons().find((b) => b.style === 'destructive')?.onPress?.();
    });

    await waitFor(() =>
      expect(showToastMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', position: 'bottom' })),
    );
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(result.current.deleteId).toBeNull();
  });
  it.each(['web', 'ios'])('old confirmation after owner change never issues delete (%s)', async (platform) => {
    setPlatform(platform);
    const { result } = await renderDeleteHook();
    await act(() => result.current.requestDelete(42));
    const oldConfirm = platform === 'web' ? result.current.confirmDelete
      : alertButtons().find(button => button.style === 'destructive')?.onPress;
    expect(oldConfirm).toBeDefined();
    await act(async () => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '900002' }));
    await act(async () => { oldConfirm?.(); });
    expect(deleteTravel).not.toHaveBeenCalled();
    expect(result.current.deleteId).toBeNull();
    expect(showToastMessage).not.toHaveBeenCalled();
  });

  it('ignores a stale response after owner switch and allows a distinct current command', async () => {
    setPlatform('web');
    const { result } = await renderDeleteHook();
    let settle!: (value: null) => void;
    jest.mocked(deleteTravel).mockImplementationOnce(() => new Promise(resolve => { settle = resolve; }));
    await act(() => result.current.requestDelete(42));
    await act(() => result.current.confirmDelete());
    await waitFor(() => expect(deleteTravel).toHaveBeenCalledTimes(1));
    const guard = jest.mocked(deleteTravel).mock.calls[0][1].beforeFetch;
    await act(async () => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '900002' }));
    expect(() => guard()).toThrow('Settings owner changed');
    await act(async () => { settle(null); });
    expect(showToastMessage).not.toHaveBeenCalled();
    await act(() => result.current.requestDelete(43));
    await act(() => result.current.confirmDelete());
    await waitFor(() => expect(deleteTravel).toHaveBeenCalledWith('43', expect.objectContaining({ owner: '900002', beforeFetch: expect.any(Function) })));
  });

  it('same-owner marker-only notification dismisses web confirmation immediately; stale click never dispatches', async () => {
    setPlatform('web');
    const { result } = await renderDeleteHook();
    await act(() => result.current.requestDelete(42));
    const oldConfirm = result.current.confirmDelete;
    expect(result.current.deleteId).toBe(42);
    await act(async () => { await clearSessionTokens(); });
    expect(useAuthStore.getState().userId).toBe('900001');
    expect(result.current.deleteId).toBeNull();
    await act(() => oldConfirm());
    expect(deleteTravel).not.toHaveBeenCalled();
    await act(() => result.current.requestDelete(43));
    expect(result.current.deleteId).toBe(43);
  });

  it('A to B to fresh A cannot resurrect a native confirmation callback', async () => {
    setPlatform('ios');
    const { result } = await renderDeleteHook();
    await act(() => result.current.requestDelete(42));
    const oldConfirm = alertButtons().find(button => button.style === 'destructive')?.onPress;
    await act(() => useAuthStore.getState().applyConfirmedAccountSession({ userId: '900002', userName: 'Fixture B' }));
    await act(() => useAuthStore.getState().applyConfirmedAccountSession({ userId: '900001', userName: 'Fixture A' }));
    await act(async () => { oldConfirm?.(); });
    expect(deleteTravel).not.toHaveBeenCalled();
    await act(() => result.current.requestDelete(43));
    expect(alertSpy).toHaveBeenCalledTimes(2);
  });

  it('rejected native confirmation cannot delete or prevent a later explicit confirmation', async () => {
    setPlatform('ios');
    const confirmSpy = jest.spyOn(confirmation, 'confirmAction').mockRejectedValueOnce(new Error('unsupported dialog'));
    try {
      const { result } = await renderDeleteHook();
      await act(async () => result.current.requestDelete(42));
      expect(deleteTravel).not.toHaveBeenCalled();
      await act(() => result.current.requestDelete(43));
      expect(alertSpy).toHaveBeenCalledTimes(1);
    } finally { confirmSpy.mockRestore(); }
  });

});


test('5358 owner mismatch closes confirmation without deleting or retrying', async () => {
  const prior = useAuthStore.getState();
  const recheck = jest.fn().mockResolvedValue(undefined);
  useAuthStore.setState({ authReady:true, isAuthenticated:true, userId:'900001', checkAuthentication:recheck });
  setPlatform('web');
  jest.mocked(deleteTravel).mockReset().mockRejectedValueOnce(new OwnerMismatchApiError(409,'Session changed',{code:'session_owner_mismatch'}));
  try {
    const { result } = await renderDeleteHook();
    await act(() => result.current.requestDelete(42));
    await act(() => result.current.confirmDelete());
    await waitFor(() => expect(recheck).toHaveBeenCalledTimes(1));
    expect(result.current.deleteId).toBeNull();
    expect(deleteTravel).toHaveBeenCalledTimes(1);
    expect(showToastMessage).not.toHaveBeenCalledWith(expect.objectContaining({type:'success'}));
  } finally { useAuthStore.setState(prior); setPlatform(originalPlatform); }
});
