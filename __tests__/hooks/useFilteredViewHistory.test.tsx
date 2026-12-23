import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useFilteredViewHistory } from '@/hooks/useFilteredViewHistory';
import type { HistoryPage } from '@/api/viewHistoryPage';

const mockFetch = jest.fn();
const mockListeners = new Set<() => void>();
let mockBlocked = false;
jest.mock('@/api/viewHistoryPage', () => ({ fetchViewHistoryPage: (...args: unknown[]) => mockFetch(...args) }));
jest.mock('@/api/blockSensitiveQueries', () => ({
    subscribeAuthorBlock: (fn: () => void) => { mockListeners.add(fn); return () => { mockListeners.delete(fn); }; },
    isAuthoredByBlocked: (row: { userIds?: string }) => mockBlocked && row.userIds === '7',
}));
jest.mock('@/api/activeQueryClient', () => ({ getActiveQueryClient: () => null }));
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => 1 }));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1 }));

const filter = { search: 'route', dateFrom: '', dateTo: '' };
const hiddenPage = { count: 21, rows: [{ id: 1, userIds: '7' }], hasNext: true } as HistoryPage;
const safePage = { count: 1, rows: [{ id: 2, userIds: '8' }], hasNext: false } as HistoryPage;

afterEach(() => { mockFetch.mockReset(); mockListeners.clear(); mockBlocked = false; });

it('aborts and clears a delayed pre-block response, accepting only a fresh authoritative page', async () => {
    let resolveOld!: (page: HistoryPage) => void;
    mockFetch.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; })).mockResolvedValueOnce(safePage);
    const ui = await renderHook(() => useFilteredViewHistory('42', filter, 1, 0));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    const signal = mockFetch.mock.calls[0][3] as AbortSignal;
    await act(async () => { mockBlocked = true; mockListeners.forEach(fn => fn()); resolveOld(hiddenPage); });
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(ui.result.current.data).toEqual(safePage));
    expect(mockFetch).toHaveBeenCalledTimes(2);
});

it('does not present a stale total or blocked cards from an optimistic-block race', async () => {
    mockBlocked = true;
    mockFetch.mockResolvedValue(hiddenPage);
    const ui = await renderHook(() => useFilteredViewHistory('42', filter, 1, 0));
    await waitFor(() => expect(ui.result.current.error).toBe(true));
    expect(ui.result.current.data).toBeUndefined();
});
