// A list-only import must not initialize detail/offline storage. An accidental
// dependency causes module evaluation to fail, before any network call.
jest.mock('@/services/offline/articleOfflineAdapter', () => {
  throw new Error('article catalogue must not initialize offline detail adapter');
});
jest.mock('@/utils/logger', () => ({ devError: jest.fn() }));
jest.mock('@/utils/safeJsonParse', () => ({ safeJsonParse: jest.fn() }));
jest.mock('@/api/publicFetchWithSession', () => ({ fetchPublicWithSession: jest.fn() }));
jest.mock('@/api/apiOriginConfig', () => ({ getApiOriginConfig: jest.fn(() => ({ baseUrl: 'https://example.test/api' })) }));

import { fetchArticles } from '@/api/articleCatalog';
import { fetchPublicWithSession } from '@/api/publicFetchWithSession';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { getApiOriginConfig } from '@/api/apiOriginConfig';

// Capture module evaluation before the global beforeEach clears mock history.
const originInitCalls = jest.mocked(getApiOriginConfig).mock.calls.length;

it('loads the list without the offline adapter and retains session, abort, timeout and pagination', async () => {
  expect(originInitCalls).toBe(1);
  const signal = new AbortController().signal;
  const response = { ok: true, status: 200 } as Response;
  jest.mocked(fetchPublicWithSession).mockResolvedValue(response);
  jest.mocked(safeJsonParse).mockResolvedValue({ results: [{ id: 7 }], count: 40 });
  expect(await fetchArticles(1, 20, { user_id: '104' }, { signal, throwOnError: true })).toEqual({ data: [{ id: 7 }], total: 40 });
  const [url, init, timeout] = jest.mocked(fetchPublicWithSession).mock.calls[0];
  const parsed = new URL(url);
  expect(parsed.pathname).toBe('/api/articles/');
  expect(parsed.searchParams.get('page')).toBe('2');
  expect(parsed.searchParams.get('perPage')).toBe('20');
  expect(JSON.parse(parsed.searchParams.get('where')!)).toEqual({ user_id: '104', publish: 1, moderation: 1 });
  expect(init).toEqual({ signal });
  expect(timeout).toBe(30000);
  expect(getApiOriginConfig).not.toHaveBeenCalled();
});
