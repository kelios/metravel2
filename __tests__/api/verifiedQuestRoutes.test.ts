import { fetchVerifiedQuestRoutes } from '@/api/verifiedQuestRoutes';

jest.mock('@/api/apiConfig', () => ({ API_BASE_URL: 'https://example.test/api', DEFAULT_TIMEOUT: 10000 }));
const originalFetch = global.fetch;
const send = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
beforeEach(() => { global.fetch = send; send.mockReset(); });
afterEach(() => { global.fetch = originalFetch; jest.useRealTimers(); });
const response = (body: unknown, cache = 'private, no-store') => ({
    ok: true, headers: { get: () => cache }, json: async () => body,
} as unknown as Response);
const row = { id: 1, quest_id: 'walk', city_id: '2', verified_route: null };
it('uses guest no-store opt-in and accepts a complete explicitly unknown catalog', async () => {
    send.mockResolvedValue(response({ count: 1, next: null, results: [row] }));
    const rows = await fetchVerifiedQuestRoutes();
    expect(rows.get(1)).toEqual({ cityId: '2', slug: 'walk', proof: null });
    expect(send.mock.calls[0][0]).toContain('verified_route=1');
    expect(send.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store', redirect: 'error' });
    expect(send).toHaveBeenCalledTimes(1);
});
it('fails closed on old backend, stale cache policy, truncated counts and duplicate ids', async () => {
    for (const body of [
        { count: 1, next: null, results: [{ ...row, verified_route: undefined }] },
        { count: 2, next: null, results: [row] },
        { count: 2, next: null, results: [row, row] },
    ]) {
        send.mockResolvedValue(response(body));
        await expect(fetchVerifiedQuestRoutes()).rejects.toThrow();
    }
    for (const invalid of ['public, max-age=100', 'x-no-store', 'private, no-store=1']) {
        send.mockResolvedValue(response({ count: 1, next: null, results: [row] }, invalid));
        await expect(fetchVerifiedQuestRoutes()).rejects.toThrow();
    }
});
const nextPage = 'https://example.test/api/quests/meta/?compact=1&verified_route=1&lang=ru&page_size=1000&page=2';
it('accepts canonical sequential pages and rejects count drift or duplicate identity', async () => {
    const next = { ...row, id: 2, quest_id: 'bike' };
    send.mockResolvedValueOnce(response({ count: 2, next: nextPage, results: [row] }))
        .mockResolvedValueOnce(response({ count: 2, next: null, results: [next] }));
    const rows = await fetchVerifiedQuestRoutes();
    expect(rows.size).toBe(2);
    expect(send.mock.calls[1][0]).toBe(nextPage);
    send.mockResolvedValueOnce(response({ count: 2, next: nextPage, results: [row] }))
        .mockResolvedValueOnce(response({ count: 3, next: null, results: [next] }));
    await expect(fetchVerifiedQuestRoutes()).rejects.toThrow();
    send.mockResolvedValue(response({ count: 2, next: null, results: [row, { ...row, id: 3 }] }));
    await expect(fetchVerifiedQuestRoutes()).rejects.toThrow();
});
it('rejects foreign, wrong-scope, repeated or malformed page hints without following them', async () => {
    for (const bad of [nextPage.replace('example.test', 'evil.test'), nextPage.replace('verified_route=1', 'verified_route=0'),
        nextPage + '&page=2', nextPage.replace('/quests/meta/', '/users/'), nextPage + '#other']) {
        send.mockClear();
        send.mockResolvedValue(response({ count: 2, next: bad, results: [row] }));
        await expect(fetchVerifiedQuestRoutes()).rejects.toThrow();
        expect(send).toHaveBeenCalledTimes(1);
    }
});

it.each(['deadline', 'cancel'] as const)('rejects stalled JSON body after headers on %s and aborts the actual request', async (mode) => {
    jest.useFakeTimers();
    let bodyStarted!: () => void;
    const started = new Promise<void>(resolve => { bodyStarted = resolve; });
    let late!: (value: unknown) => void;
    const json = jest.fn(() => new Promise<unknown>(resolve => { late = resolve; bodyStarted(); }));
    send.mockResolvedValue({ ...response(null), json } as Response);
    const external = new AbortController();
    const result = fetchVerifiedQuestRoutes(external.signal);
    const rejected = expect(result).rejects.toMatchObject({ name: mode === 'deadline' ? 'TimeoutError' : 'AbortError' });
    await started;
    expect(send.mock.calls[0][1]?.signal?.aborted).toBe(false);
    if (mode === 'cancel') external.abort();
    else jest.advanceTimersByTime(10000);
    await rejected;
    expect(send.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    late({ count: 1, next: null, results: [row] });
    await rejected;
});
