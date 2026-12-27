import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useScopedSubscriptionPage } from '@/hooks/useScopedSubscriptionPage';
import { useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { fetchScopedSubscriptionPage } from '@/api/scopedSubscriptions';
import { createQueryWrapper } from '../helpers/testQueryClient';

jest.mock('@/api/scopedSubscriptions', () => ({ ...jest.requireActual('@/api/scopedSubscriptions'), fetchScopedSubscriptionPage: jest.fn() }));
const read = jest.mocked(fetchScopedSubscriptionPage);
const filters = { ordering: 'publication_desc' as const, publishedSince: null, generation: 0 };
const resultPage = (id: number, hasNext = false) => ({ count: hasNext ? 21 : 1, hasNext, results: [{ profile: { user: id, display_name: 'Author ' + id, avatar_url: null }, travels: [], travelsTotal: 0 }] });
const verify = (owner: string) => useAuthStore.setState({ isAuthenticated: true, userId: owner, authReady: true });
beforeEach(() => { jest.clearAllMocks(); verify('1'); });
afterEach(() => { useAuthStore.setState({ isAuthenticated: false, userId: null, authReady: false }); });

it.each([401,403,409])('retires warm owner rows and action scope on HTTP %s, retries fresh first page', async status => {
  read.mockResolvedValueOnce(resultPage(2, true)).mockRejectedValueOnce({ status }).mockResolvedValueOnce(resultPage(3));
  const { result } = await renderHook(() => useScopedSubscriptionPage(filters, true), { wrapper: createQueryWrapper().Wrapper });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([2]));
  const action = result.current.getActionScope(2)!;
  await act(async () => result.current.pageControls.loadMore());
  await waitFor(() => expect(result.current.pageControls.hasError).toBe(true));
  expect(result.current.rows).toEqual([]);
  expect(result.current.count).toBeNull();
  expect(action.isCurrent()).toBe(false);
  await act(async () => result.current.pageControls.retry());
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([3]));
  expect(read.mock.calls.map(args => args[1])).toEqual([1, 2, 1]);
  expect(action.isCurrent()).toBe(false);
});

it('does not expose a late A response after B or the next A activation', async () => {
  let resolve!: (value: ReturnType<typeof resultPage>) => void;
  read.mockImplementationOnce(() => new Promise(r => { resolve = r; }))
    .mockResolvedValueOnce(resultPage(5)).mockResolvedValueOnce(resultPage(6));
  const { result } = await renderHook(() => useScopedSubscriptionPage(filters, true), { wrapper: createQueryWrapper().Wrapper });
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  const previous = read.mock.calls[0][3];
  await act(async () => { const lease = beginAuthPublication()!; verify('4'); lease.finish(true); });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([5]));
  await act(async () => { const lease = beginAuthPublication()!; verify('1'); lease.finish(true); resolve(resultPage(99)); });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([6]));
  expect(previous.isCurrent()).toBe(false);
  expect(read.mock.calls.map(args => args[3].owner)).toEqual(['1','4','1']);
});

it('retires denied pages across hide/show even with identical filters and loads only fresh page 1', async () => {
  read.mockResolvedValueOnce(resultPage(2, true)).mockRejectedValueOnce({ status: 403 }).mockResolvedValueOnce(resultPage(3));
  const { result, rerender } = await renderHook(({ enabled }) => useScopedSubscriptionPage(filters, enabled), {
    initialProps: { enabled: true }, wrapper: createQueryWrapper().Wrapper,
  });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([2]));
  const action = result.current.getActionScope(2)!;
  await act(() => result.current.pageControls.loadMore());
  await waitFor(() => expect(result.current.pageControls.hasError).toBe(true));
  expect(action.receiptIsCurrent()).toBe(false);
  await rerender({ enabled: false });
  expect(result.current.rows).toEqual([]);
  await rerender({ enabled: true });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([3]));
  expect(read.mock.calls.map(args => args[1])).toEqual([1, 2, 1]);
  expect(action.isCurrent()).toBe(false);
  expect(action.receiptIsCurrent()).toBe(false);
});

it('revalidates latest row membership on retained confirmation and preserves same-session receipt scope across a sort', async () => {
  const { Wrapper, queryClient } = createQueryWrapper();
  read.mockResolvedValue(resultPage(2));
  const { result, rerender } = await renderHook(({ order }) => useScopedSubscriptionPage({ ...filters, ordering: order }, true), {
    initialProps: { order: 'publication_desc' as 'publication_desc' | 'name_asc' }, wrapper: Wrapper,
  });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([2]));
  const retainedGet = result.current.getActionScope;
  const action = retainedGet(2)!;
  action.beforeFetch();
  read.mockResolvedValue(resultPage(3));
  await act(async () => { await queryClient.invalidateQueries({ queryKey: ['compact-social-page', '1', 'subscriptions'] }); });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([3]));
  expect(retainedGet(2)).toBeNull();
  expect(() => action.beforeFetch()).toThrow('Subscription access retired');
  await rerender({ order: 'name_asc' });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([3]));
  expect(action.isCurrent()).toBe(false);
  expect(action.receiptIsCurrent()).toBe(true);
  await act(() => { const transition = beginAuthPublication()!; verify('4'); transition.finish(true); });
  await act(() => { const transition = beginAuthPublication()!; verify('1'); transition.finish(true); });
  expect(action.receiptIsCurrent()).toBe(false);
});

it('later same-session definitive denial fences an already accepted earlier activation receipt', async () => {
  read.mockResolvedValueOnce(resultPage(2)).mockRejectedValueOnce({ status: 403 });
  const { result, rerender } = await renderHook(({ generation }) => useScopedSubscriptionPage({ ...filters, generation }, true), {
    initialProps: { generation: 0 }, wrapper: createQueryWrapper().Wrapper,
  });
  await waitFor(() => expect(result.current.rows.map(r => r.profile.user)).toEqual([2]));
  const action = result.current.getActionScope(2)!;
  await rerender({ generation: 1 });
  await waitFor(() => expect(result.current.pageControls.hasError).toBe(true));
  expect(action.receiptIsCurrent()).toBe(false);
});
