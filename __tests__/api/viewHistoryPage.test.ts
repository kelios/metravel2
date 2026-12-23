import { fetchViewHistoryPage, historyFilterParams } from '@/api/viewHistoryPage';
import { actualViewedAt } from '@/utils/historyViewedAt';
import { apiClient } from '@/api/client';

let mockOwner = '42';
let mockEpoch = 1;
let mockMark = 1;
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockEpoch, useAuthStore: { getState: () => ({ authReady: true, isAuthenticated: true, userId: mockOwner }) } }));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark }));
jest.mock('@/api/blockSensitiveQueries', () => ({ isAuthoredByBlocked: (row: { userIds?: string }) => row.userIds === '7' }));
jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn() } }));
const request = apiClient.request as jest.Mock;
const filter = { search: 'Łódź %', dateFrom: '2026-02-01', dateTo: '2026-02-03' };
const rows = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Trip ${i + 1}`, viewed_at: `2026-02-01T12:00:00Z`, updated_at: '2025-01-01T00:00:00Z' }));

beforeEach(() => { request.mockReset(); mockOwner = '42'; mockEpoch = 1; mockMark = 1; });

it('uses actual local calendar-day bounds, including the final microsecond, and rejects invalid periods', () => {
    const params = historyFilterParams(filter)!;
    expect(params.get('date_from')).toBe(new Date(2026, 1, 1).toISOString());
    const last = new Date(new Date(2026, 1, 4).getTime() - 1).toISOString().replace(/Z$/, '999Z');
    expect(params.get('date_to')).toBe(last);
    expect(params.get('search')).toBe('Łódź %');
    expect(historyFilterParams({ ...filter, dateTo: '2026-02-30' })).toBeNull();
    expect(historyFilterParams({ ...filter, dateTo: '2026-01-01' })).toBeNull();
    expect(historyFilterParams({ ...filter, search: 'bad\u0000' })).toBeNull();
    expect(actualViewedAt(null)).toBe(0);
    expect(actualViewedAt('2026-02-01T12:00:00.123456Z')).toBe(Date.parse('2026-02-01T12:00:00.123Z'));
});

it('reads only the requested page, never follows the server next URL or scans all history', async () => {
    request.mockResolvedValueOnce({ count: 30, results: rows.slice(0, 20), next: 'https://untrusted.invalid/' })
        .mockResolvedValueOnce({ count: 30, results: rows.slice(20), next: null });
    const signal = new AbortController().signal;
    expect(await fetchViewHistoryPage('42', filter, 1, signal)).toMatchObject({ count: 30, hasNext: true, rows: rows.slice(0, 20) });
    expect(request).toHaveBeenCalledTimes(1);
    expect(await fetchViewHistoryPage('42', filter, 2, signal)).toMatchObject({ count: 30, hasNext: false, rows: rows.slice(20) });
    expect(request.mock.calls[1][0]).toContain('/user/42/history/?');
    expect(request.mock.calls[1][0]).toContain('page=2');
    expect(request.mock.calls[1][1].signal).toBe(signal);
});

it.each(['owner', 'epoch', 'mark', 'abort'])('rejects a delayed response after %s changes', async change => {
    const controller = new AbortController();
    let resolve!: (value: unknown) => void;
    request.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const pending = fetchViewHistoryPage('42', filter, 1, controller.signal);
    if (change === 'owner') mockOwner = '43';
    if (change === 'epoch') mockEpoch++;
    if (change === 'mark') mockMark++;
    if (change === 'abort') controller.abort();
    expect(() => request.mock.calls[0][1].beforeFetch()).toThrow('superseded');
    resolve({ count: 30, results: rows.slice(0, 20), next: 'next' });
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});

it('fails closed on missing timestamp/metadata rather than showing an empty match', async () => {
    request.mockResolvedValueOnce({ count: 1, results: [{ id: 1, updated_at: '2026-02-01' }], next: null });
    await expect(fetchViewHistoryPage('42', filter, 1, new AbortController().signal)).rejects.toThrow('Invalid history page');
});

it('rejects both stale total and rows when a server race returns a locally blocked author', async () => {
    request.mockResolvedValueOnce({ count: 1, results: [{ ...rows[0], userIds: '7' }], next: null });
    await expect(fetchViewHistoryPage('42', filter, 1, new AbortController().signal)).rejects.toThrow('History visibility changed');
});
