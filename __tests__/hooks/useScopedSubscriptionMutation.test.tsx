import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useScopedSubscriptionPage } from '@/hooks/useScopedSubscriptionPage';
import { useSubscriptionsData } from '@/hooks/useSubscriptionsData';
import { useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { fetchScopedSubscriptionPage } from '@/api/scopedSubscriptions';
import { queryKeys } from '@/api/queryKeys';
import { apiClient } from '@/api/client';
import { confirmAction } from '@/utils/confirmAction';
import { showToast } from '@/utils/toast';
import { createQueryWrapper } from '../helpers/testQueryClient';

jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, authReady: true }) }));
jest.mock('@/api/scopedSubscriptions', () => ({ ...jest.requireActual('@/api/scopedSubscriptions'), fetchScopedSubscriptionPage: jest.fn() }));
jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn(), get: jest.fn(), delete: jest.fn(), post: jest.fn() } }));
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn() }));
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }));
jest.mock('@/utils/haptics', () => ({ hapticImpact: jest.fn(), hapticNotification: jest.fn() }));
const read = jest.mocked(fetchScopedSubscriptionPage), remove = jest.mocked(apiClient.delete), add = jest.mocked(apiClient.post);
const confirm = jest.mocked(confirmAction), toast = jest.mocked(showToast);
const verify = (owner: string) => useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: owner });
const page = (present: boolean) => ({
  count: present ? 1 : 0, hasNext: false,
  results: present ? [{ profile: { user: 2, display_name: 'Synthetic author', avatar_url: null }, travels: [], travelsTotal: 0 }] : [],
});
const useModel = (generation: number) => {
  const scoped = useScopedSubscriptionPage({ ordering: generation === 0 ? 'default' : 'name_asc', publishedSince: null, generation }, true);
  const legacy = useSubscriptionsData({ readSubscriptions: false, readSubscribers: false, getSubscriptionActionScope: scoped.getActionScope });
  return { scoped, mutate: legacy.handleUnsubscribe };
};
beforeEach(() => { jest.resetAllMocks(); verify('1'); read.mockResolvedValue(page(true)); confirm.mockResolvedValue(true); });
afterEach(() => { useAuthStore.setState({ isAuthenticated: false, authReady: false, userId: null }); });

it('accepted same-owner DELETE repairs fresh sorting query after view retirement, with no stale toast or undo', async () => {
  const { Wrapper, queryClient } = createQueryWrapper();
  queryClient.setQueryData(queryKeys.subscriptionStatus('1', 2), true);
  queryClient.setQueryData(queryKeys.subscriptionStatus('4', 2), true);
  let finish!: (value: null) => void;
  remove.mockImplementationOnce((_url, _timeout, options) => {
    options?.beforeFetch?.();return new Promise(resolve => { finish = resolve; });
  });
  const { result, rerender } = await renderHook(({ generation }) => useModel(generation), { initialProps: { generation: 0 }, wrapper: Wrapper });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(1));
  let work!: Promise<void>;
  await act(() => { work = result.current.mutate(2); });
  await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  await rerender({ generation: 1 });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(1));
  expect(queryClient.getQueryData(queryKeys.subscriptionStatus('1', 2))).toBe(true);
  read.mockResolvedValue(page(false));
  await act(async () => { finish(null); await work; });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(0));
  expect(queryClient.getQueryData(queryKeys.subscriptionStatus('1', 2))).toBe(false);
  expect(queryClient.getQueryData(queryKeys.subscriptionStatus('4', 2))).toBe(true);
  expect(toast).not.toHaveBeenCalled();
  expect(add).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledTimes(1);
});

it.each(['owner-ABA','new-view-denial'])('suppresses accepted-but-retired receipt after %s', async mode => {
  const { Wrapper, queryClient } = createQueryWrapper();
  queryClient.setQueryData(queryKeys.subscriptionStatus('1', 2), true);
  let finish!: (value: null) => void;
  remove.mockImplementationOnce((_url, _timeout, options) => {
    options?.beforeFetch?.();return new Promise(resolve => { finish = resolve; });
  });
  const { result, rerender } = await renderHook(({ generation }) => useModel(generation), { initialProps: { generation: 0 }, wrapper: Wrapper });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(1));
  let work!: Promise<void>;
  await act(() => { work = result.current.mutate(2); });
  await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  if (mode === 'owner-ABA') {
    await act(() => { const publication = beginAuthPublication()!; verify('4'); publication.finish(true); });
    await act(() => { const publication = beginAuthPublication()!; verify('1'); publication.finish(true); });
    await waitFor(() => expect(result.current.scoped.rows).toHaveLength(1));
  } else {
    read.mockRejectedValueOnce({ status: 403 });
    await rerender({ generation: 1 });
    await waitFor(() => expect(result.current.scoped.pageControls.hasError).toBe(true));
  }
  const calls = read.mock.calls.length;
  await act(async () => { finish(null); await work; });
  expect(queryClient.getQueryData(queryKeys.subscriptionStatus('1', 2))).toBe(true);
  expect(read).toHaveBeenCalledTimes(calls);
  expect(toast).not.toHaveBeenCalled();
  expect(add).not.toHaveBeenCalled();
});

it('does not dispatch retained confirmation after current row disappears, and live successful undo works once', async () => {
  const { Wrapper, queryClient } = createQueryWrapper();
  const { result } = await renderHook(() => useModel(0), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(1));
  let settle!: (value: boolean) => void;
  confirm.mockImplementationOnce(() => new Promise(resolve => { settle = resolve; }));
  let work!: Promise<void>;
  await act(() => { work = result.current.mutate(2); });
  await waitFor(() => expect(settle).toBeDefined());
  read.mockResolvedValue(page(false));
  await act(async () => { await queryClient.invalidateQueries({ queryKey: queryKeys.compactSocialPage('1', 'subscriptions') }); });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(0));
  await act(async () => { settle(true); await work; });
  expect(remove).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
  read.mockResolvedValue(page(true));
  await act(async () => { await queryClient.invalidateQueries({ queryKey: queryKeys.compactSocialPage('1', 'subscriptions') }); });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(1));
  remove.mockImplementationOnce(async (_url, _timeout, options) => {
    options?.beforeFetch?.();read.mockResolvedValue(page(false));return null;
  });
  await act(async () => { await result.current.mutate(2); });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(0));
  const undo = toast.mock.calls.at(-1)?.[0].action?.onPress;
  expect(undo).toEqual(expect.any(Function));
  add.mockImplementationOnce(async (_url, _body, _timeout, options) => {
    options?.beforeFetch?.();read.mockResolvedValue(page(true));return null;
  });
  await act(() => { undo?.(); undo?.(); });
  await waitFor(() => expect(result.current.scoped.rows).toHaveLength(1));
  expect(add).toHaveBeenCalledTimes(1);
});

it('later denial in a new mounted route fences old accepted same-session mutation receipt', async () => {
  const { Wrapper, queryClient } = createQueryWrapper();
  queryClient.setQueryData(queryKeys.subscriptionStatus('1', 2), true);
  let finish!: (value: null) => void;
  remove.mockImplementationOnce((_url, _timeout, options) => {
    options?.beforeFetch?.();return new Promise(resolve => { finish = resolve; });
  });
  const first = await renderHook(() => useModel(0), { wrapper: Wrapper });
  await waitFor(() => expect(first.result.current.scoped.rows).toHaveLength(1));
  let work!: Promise<void>;
  await act(() => { work = first.result.current.mutate(2); });
  await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  await first.unmount();
  read.mockRejectedValueOnce({ status: 403 });
  const next = await renderHook(() => useModel(1), { wrapper: Wrapper });
  await waitFor(() => expect(next.result.current.scoped.pageControls.hasError).toBe(true));
  const calls = read.mock.calls.length;
  await act(async () => { finish(null); await work; });
  expect(queryClient.getQueryData(queryKeys.subscriptionStatus('1', 2))).toBe(true);
  expect(read).toHaveBeenCalledTimes(calls);
  expect(toast).not.toHaveBeenCalled();
  await next.unmount();
});

it('parallel same-session mounted route denial retires warm list and retained confirmation before dispatch', async () => {
  const { Wrapper } = createQueryWrapper();
  const first = await renderHook(() => useModel(0), { wrapper: Wrapper });
  await waitFor(() => expect(first.result.current.scoped.rows).toHaveLength(1));
  const retainedGet = first.result.current.scoped.getActionScope;
  const retained = retainedGet(2)!;
  let settle!: (value: boolean) => void;
  confirm.mockImplementationOnce(() => new Promise(resolve => { settle = resolve; }));
  let work!: Promise<void>;
  await act(() => { work = first.result.current.mutate(2); });
  await waitFor(() => expect(settle).toBeDefined());
  read.mockRejectedValueOnce({ status: 403 });
  const second = await renderHook(() => useModel(1), { wrapper: Wrapper });
  await waitFor(() => expect(second.result.current.scoped.pageControls.hasError).toBe(true));
  await waitFor(() => expect(first.result.current.scoped.rows).toEqual([]));
  expect(first.result.current.scoped.pageControls.hasError).toBe(true);
  expect(retained.isCurrent()).toBe(false);
  expect(retained.receiptIsCurrent()).toBe(false);
  expect(() => retained.beforeFetch()).toThrow('Subscription access retired');
  expect(retainedGet(2)).toBeNull();
  await act(async () => { settle(true); await work; });
  expect(remove).not.toHaveBeenCalled();expect(toast).not.toHaveBeenCalled();
  await first.unmount();await second.unmount();
});

it('parallel mounted denial suppresses previously offered undo, even while original view remains mounted', async () => {
  const { Wrapper } = createQueryWrapper();
  const first = await renderHook(() => useModel(0), { wrapper: Wrapper });
  await waitFor(() => expect(first.result.current.scoped.rows).toHaveLength(1));
  remove.mockImplementationOnce(async (_url, _timeout, options) => {
    options?.beforeFetch?.();read.mockResolvedValue(page(false));return null;
  });
  await act(async () => { await first.result.current.mutate(2); });
  await waitFor(() => expect(first.result.current.scoped.rows).toHaveLength(0));
  const undo = toast.mock.calls.at(-1)?.[0].action?.onPress;
  expect(undo).toEqual(expect.any(Function));
  const notices = toast.mock.calls.length;
  read.mockRejectedValueOnce({ status: 403 });
  const second = await renderHook(() => useModel(1), { wrapper: Wrapper });
  await waitFor(() => expect(second.result.current.scoped.pageControls.hasError).toBe(true));
  await waitFor(() => expect(first.result.current.scoped.pageControls.hasError).toBe(true));
  await act(() => { undo?.(); undo?.(); });
  expect(add).not.toHaveBeenCalled();
  expect(toast).toHaveBeenCalledTimes(notices);
  await first.unmount();await second.unmount();
});
