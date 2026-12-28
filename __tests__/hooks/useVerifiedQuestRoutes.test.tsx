import { act, renderHook, waitFor } from '@testing-library/react-native';
import { onlineManager } from '@tanstack/react-query';
import { fetchVerifiedQuestRoutes } from '@/api/verifiedQuestRoutes';
import { useVerifiedQuestRoutes } from '@/hooks/useVerifiedQuestRoutes';
import type { RouteProofMap } from '@/utils/verifiedQuestRoute';

jest.mock('@/api/verifiedQuestRoutes', () => ({ fetchVerifiedQuestRoutes: jest.fn() }));
const send = jest.mocked(fetchVerifiedQuestRoutes);
const rows: RouteProofMap = new Map([[1, { slug: 'walk', cityId: '4', proof: null }]]);
const deferred = () => {
    let finish!: (value: RouteProofMap) => void;
    const promise = new Promise<RouteProofMap>((resolve) => { finish = resolve; });
    return { finish, promise };
};
afterEach(() => { onlineManager.setOnline(true); send.mockReset(); });
it('fresh selection/focus/online epoch, no stale success or offline proof', async () => {
    onlineManager.setOnline(true);
    const old = deferred();
    const fresh = deferred();
    send.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const view = await renderHook(({ enabled, selection }: { enabled: boolean; selection: string }) =>
        useVerifiedQuestRoutes(enabled, selection), { initialProps: { enabled: true, selection: 'all' } });
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await view.rerender({ enabled: true, selection: 'short' });
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await act(async () => old.finish(rows));
    expect(view.result.current.state).toBe('pending');
    expect(view.result.current.rows).toBeUndefined();
    await act(async () => fresh.finish(rows));
    await waitFor(() => expect(view.result.current.state).toBe('ready'));
    await act(async () => { onlineManager.setOnline(false); });
    expect(view.result.current.state).toBe('offline');
    expect(view.result.current.rows).toBeUndefined();
    await view.rerender({ enabled: false, selection: 'short' });
    expect(view.result.current.state).toBe('disabled');
    await view.unmount();
});
it('failed fresh request is unavailable and retry uses a new epoch', async () => {
    onlineManager.setOnline(true);
    send.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(rows);
    const view = await renderHook(() => useVerifiedQuestRoutes(true, 'stepFree'));
    await waitFor(() => expect(view.result.current.state).toBe('failed'));
    expect(view.result.current.rows).toBeUndefined();
    await act(async () => { view.result.current.retry(); });
    await waitFor(() => expect(view.result.current.state).toBe('ready'));
    expect(view.result.current.rows).toEqual(rows);
});

it('does not fetch before explicit opt-in and clearing hides a late proof', async () => {
    onlineManager.setOnline(true);
    const pending = deferred();
    send.mockReturnValueOnce(pending.promise);
    const view = await renderHook(({ enabled }: { enabled: boolean }) => useVerifiedQuestRoutes(enabled, 'all'),
        { initialProps: { enabled: false } });
    expect(view.result.current.state).toBe('disabled');
    expect(send).not.toHaveBeenCalled();
    await view.rerender({ enabled: true });
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await view.rerender({ enabled: false });
    expect(send.mock.calls[0][0]?.aborted).toBe(true);
    await act(async () => pending.finish(rows));
    expect(view.result.current.state).toBe('disabled');
    expect(view.result.current.rows).toBeUndefined();
    await view.unmount();
});
it('keeps the last complete "any confirmed route" answer across a new selection, a failure and offline', async () => {
    onlineManager.setOnline(true);
    const proven = new Map([[1, { slug: 'walk', cityId: '4', proof: { distance_m: 1 } }]]) as unknown as RouteProofMap;
    const first = deferred();
    const next = deferred();
    send.mockReturnValueOnce(first.promise).mockReturnValueOnce(next.promise).mockRejectedValueOnce(new Error('unavailable'));
    const view = await renderHook(({ selection }: { selection: string }) => useVerifiedQuestRoutes(true, selection),
        { initialProps: { selection: 'all' } });
    expect(view.result.current.hasVerified).toBeUndefined();
    await act(async () => first.finish(proven));
    await waitFor(() => expect(view.result.current.hasVerified).toBe(true));
    await view.rerender({ selection: 'short' });
    expect(view.result.current).toMatchObject({ state: 'pending', hasVerified: true });
    await act(async () => next.finish(rows));
    await waitFor(() => expect(view.result.current.hasVerified).toBe(false));
    await view.rerender({ selection: 'bike' });
    await waitFor(() => expect(view.result.current.state).toBe('failed'));
    expect(view.result.current.hasVerified).toBe(false);
    await view.unmount();
});
