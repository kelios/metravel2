import { apiClient } from '@/api/client';
import { fetchScopedSubscriptionPage, subscriptionCutoff } from '@/api/scopedSubscriptions';

jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn() } }));
const request = jest.mocked(apiClient.request);
const filters = { ordering: 'publication_desc' as const, publishedSince: null, generation: 1 };
const row = { user: 2, display_name: 'Author', avatar_url: null, travels_total: 0, travels_preview: [], latest_published_at: null };
const abort = new AbortController();
const scope = () => ({ owner: '1', beforeFetch: jest.fn(), isCurrent: () => true });

beforeEach(() => jest.clearAllMocks());

it('requests exact server order and owner without refresh/replay, preserves nullable publication', async () => {
  const captured = scope();
  request.mockResolvedValueOnce({ count: 1, next: null, results: [row] });
  await expect(fetchScopedSubscriptionPage(filters, 1, abort.signal, captured)).resolves.toMatchObject({ count: 1, results: [{ profile: { user: 2 } }] });
  expect(request).toHaveBeenCalledWith('/user/subscriptions/?view=compact&page=1&page_size=20&ordering=publication_desc', expect.objectContaining({
    method: 'GET', signal: abort.signal, headers: { 'X-MeTravel-Expected-Owner': '1' }, cache: 'no-store', scopedMutation: true, beforeFetch: expect.any(Function),
  }));
  expect(captured.beforeFetch).toHaveBeenCalledTimes(2);
});

it('keeps the fixed UTC cutoff on subsequent pages and rejects missing or out-of-cutoff dates', async () => {
  const publishedSince = subscriptionCutoff(Date.UTC(2026, 11, 25));
  expect(publishedSince).toBe('2026-11-25T00:00:00.000Z');
  const restricted = { ...filters, publishedSince };
  request.mockResolvedValueOnce({ count: 1, next: null, results: [{ ...row, latest_published_at: publishedSince }] });
  await fetchScopedSubscriptionPage(restricted, 2, abort.signal, scope());
  expect(request.mock.calls[0][0]).toContain('page=2&page_size=20&ordering=publication_desc&published_since=2026-11-25T00%3A00%3A00.000Z');
  request.mockResolvedValueOnce({ count: 1, next: null, results: [row] });
  await expect(fetchScopedSubscriptionPage(restricted, 1, abort.signal, scope())).rejects.toThrow('Invalid scoped subscription page');
  request.mockResolvedValueOnce({ count: 1, next: null, results: [{ ...row, latest_published_at: undefined }] });
  await expect(fetchScopedSubscriptionPage(filters, 1, abort.signal, scope())).rejects.toThrow('Invalid scoped subscription page');
});

it('rechecks the original owner after a late response and fails closed before dispatch', async () => {
  const captured = scope();
  captured.beforeFetch.mockImplementationOnce(() => undefined).mockImplementationOnce(() => { throw Object.assign(new Error('retired'), { name: 'AbortError' }); });
  request.mockResolvedValueOnce({ count: 1, next: null, results: [row] });
  await expect(fetchScopedSubscriptionPage(filters, 1, abort.signal, captured)).rejects.toMatchObject({ name: 'AbortError' });
  const denied = scope(); denied.beforeFetch.mockImplementation(() => { throw new Error('owner changed'); });
  await expect(fetchScopedSubscriptionPage(filters, 1, abort.signal, denied)).rejects.toThrow('owner changed');
  expect(request).toHaveBeenCalledTimes(1);
});
