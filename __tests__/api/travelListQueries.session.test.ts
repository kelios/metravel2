import { Platform } from 'react-native';
import { fetchTravelFacets, fetchTravels, fetchRandomTravels } from '@/api/travelListQueries';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getSecureItem } from '@/utils/secureStorage';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { takeTravelListPreload } from '@/utils/travelListPreload';
import { readPublicStalePayload, savePublicStalePayload } from '@/utils/publicStaleCache';

let mockAuthenticated = false;
let mockOwner: string | null = null;
let mockGeneration = 0;
let mockMark = 0;
let mockTransition = 0;
let mockBlocked = false;
let mockAuthReady = true;
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockGeneration, useAuthStore: { getState: () => ({ isAuthenticated: mockAuthenticated, authReady: mockAuthReady, userId: mockOwner }) } }));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark, subscribeSessionWriteMark: () => () => {} }));
jest.mock('@/utils/authTransition', () => ({ ...jest.requireActual<typeof import('@/utils/authTransition')>('@/utils/authTransition'), getAuthTransitionRevision: () => mockTransition, isAuthTransitionBlocked: () => mockBlocked, subscribeAuthTransition: () => () => {}, authTransitionAbort: () => Object.assign(new Error('Authentication changed'), { name: 'AbortError' }) }));
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }));
jest.mock('@/utils/secureStorage', () => ({ getSecureItem: jest.fn() }));
jest.mock('@/utils/safeJsonParse', () => ({ safeJsonParse: jest.fn() }));
jest.mock('@/utils/travelListPreload', () => ({ takeTravelListPreload: jest.fn() }));
jest.mock('@/utils/publicStaleCache', () => ({
  savePublicStalePayload: jest.fn(), readPublicStalePayload: jest.fn(),
  isRecoverablePublicStaleError: () => true,
}));

const fetchMock = jest.mocked(fetchWithTimeout);
const parseMock = jest.mocked(safeJsonParse);
const originalOS = Platform.OS;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthenticated = false;
  mockOwner = null; mockGeneration = 0; mockMark = 0; mockTransition = 0; mockBlocked = false; mockAuthReady = true;
  Platform.OS = 'ios';
  jest.mocked(getSecureItem).mockResolvedValue('stored-token');
  fetchMock.mockResolvedValue({ ok: true, status: 200 } as Response);
  parseMock.mockResolvedValue({ data: [{ id: 2, userIds: '2', publish: true, moderation: true }], total: 1 });
});
afterEach(() => { Platform.OS = originalOS; });

it('sends the signed native session and uses the server-filtered total', async () => {
  mockAuthenticated = true;
  const response = await fetchTravels(0, 10, '', { sort: 'newest' });
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit', headers: { Authorization: 'Token stored-token' } });
  expect(response.data).toHaveLength(1);
  expect(response.total).toBe(1);
  expect(takeTravelListPreload).not.toHaveBeenCalled();
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it('uses cookie auth on web and keeps personalized responses out of public stale storage', async () => {
  Platform.OS = 'web';
  mockAuthenticated = true;
  await fetchTravels(0, 10, '', {});
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
  expect(fetchMock.mock.calls[0][1]?.headers).toBeUndefined();
  expect(getSecureItem).not.toHaveBeenCalled();
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it('keeps guests anonymous even with a leftover token, preserving preload and public stale cache', async () => {
  await fetchTravels(0, 10, '', {});
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit' });
  expect(fetchMock.mock.calls[0][1]?.headers).toBeUndefined();
  expect(getSecureItem).not.toHaveBeenCalled();
  expect(takeTravelListPreload).toHaveBeenCalledTimes(1);
  expect(savePublicStalePayload).toHaveBeenCalledTimes(1);
});

it('makes public random and facet requests participate in the same native session', async () => {
  mockAuthenticated = true;
  await fetchRandomTravels(0, 10, '', {});
  parseMock.mockResolvedValue({ total: 1, facets: { countries: [] } });
  await fetchTravelFacets('', {});
  expect(fetchMock).toHaveBeenCalledTimes(2);
  for (const [, init] of fetchMock.mock.calls) {
    expect(init).toMatchObject({ credentials: 'omit', headers: { Authorization: 'Token stored-token' } });
  }
});

it('keeps guest web random and facets requests anonymous', async () => {
  Platform.OS = 'web';
  await fetchRandomTravels(0, 10, '', {});
  parseMock.mockResolvedValue({ total: 1, facets: {} });
  await fetchTravelFacets('', {});
  for (const [, init] of fetchMock.mock.calls) expect(init).toMatchObject({ credentials: 'omit' });
  expect(getSecureItem).not.toHaveBeenCalled();
});

it('retries an expired public token anonymously without storing the personalized result', async () => {
  mockAuthenticated = true;
  fetchMock.mockResolvedValueOnce({ ok: false, status: 401 } as Response);
  await fetchTravels(0, 10, '', {});
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][1]).toMatchObject({ credentials: 'omit' });
  expect(fetchMock.mock.calls[1][1]?.headers).toBeUndefined();
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it('can still read a guest public stale snapshot offline without persisting a signed response', async () => {
  mockAuthenticated = true;
  fetchMock.mockRejectedValueOnce(new Error('Network request failed'));
  jest.mocked(readPublicStalePayload).mockResolvedValueOnce({ data: [], total: 0 });
  const result = await fetchTravels(0, 10, '', {}, { signal: new AbortController().signal });
  expect(result).toEqual({ data: [], total: 0 });
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it.each([
  ['strict', 12, 12, []],
  ['light', 0, 12, ['month']],
  ['none', 0, 0, []],
] as const)('loads a %s catalog result in one request', async (stage, strictCount, total, removedFilterKeys) => {
  const signal = new AbortController().signal;
  parseMock.mockResolvedValueOnce({
    results: total ? [{ id: 2, publish: true, moderation: true }] : [],
    count: total, stage, strict_count: strictCount, removed_filter_keys: removedFilterKeys,
  });

  const response = await fetchTravels(0, 10, 'Минск', { month: [6] }, { signal, relaxCatalog: true });

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  const params = new URL(String(url)).searchParams;
  expect(init?.signal).toBe(signal);
  expect(params.get('query')).toBe('Минск');
  expect(params.get('relaxation')).toBe('auto');
  expect(params.has('relaxation_stage')).toBe(false);
  expect(JSON.parse(params.get('where')!)).toEqual({ publish: 1, moderation: 1, month: [6] });
  expect(response).toMatchObject({ total, relaxation: { stage, strictCount, removedFilterKeys } });
});

it('pins the selected stage on page two without changing the text or filters', async () => {
  parseMock.mockResolvedValueOnce({
    results: [{ id: 3 }], count: 12, stage: 'light', strict_count: 0, removed_filter_keys: ['month'],
  });
  await fetchTravels(1, 10, 'Минск', { month: [6] }, { relaxCatalog: true, catalogStage: 'light' });

  const params = new URL(String(fetchMock.mock.calls[0][0])).searchParams;
  expect(params.get('page')).toBe('2');
  expect(params.get('relaxation')).toBe('auto');
  expect(params.get('relaxation_stage')).toBe('light');
  expect(params.get('query')).toBe('Минск');
  expect(JSON.parse(params.get('where')!)).toMatchObject({ month: [6] });
});

it('rejects incomplete relaxation metadata on the first page', async () => {
  parseMock.mockResolvedValueOnce({ results: [], count: 0, stage: 'light' });

  await expect(fetchTravels(0, 10, '', {}, { relaxCatalog: true })).rejects.toThrow();
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it('rejects a response that changes the pinned stage', async () => {
  parseMock.mockResolvedValueOnce({
    results: [{ id: 3 }], count: 12, stage: 'strict', strict_count: 12, removed_filter_keys: [],
  });

  await expect(
    fetchTravels(1, 10, '', { month: [6] }, { relaxCatalog: true, catalogStage: 'light' }),
  ).rejects.toThrow();
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it.each([{ user_id: 7 }, { publication_status: 'pending_review' }, { publish: 1, moderation: 0 }])(
  'keeps scoped list %j out of relaxation',
  async (filters) => {
    await fetchTravels(0, 10, '', filters, { relaxCatalog: true });
    const params = new URL(String(fetchMock.mock.calls[0][0])).searchParams;
    expect(params.has('relaxation')).toBe(false);
    expect(JSON.parse(params.get('where')!)).toMatchObject(filters);
  },
);


it('sends identical explicit city radius at top level for list page two and facets, never in where', async () => {
  const radius = { max_distance_km: '50', from: 'Kraków', from_lat: '50.06143', from_lng: '19.93658' };
  const filter = { ...radius, sort: 'distance', lat: radius.from_lat, lng: radius.from_lng, month: [6] };
  await fetchTravels(1, 10, 'castle', filter, { signal: new AbortController().signal });
  parseMock.mockResolvedValueOnce({ total: 1, facets: {} });
  await fetchTravelFacets('castle', radius, { signal: new AbortController().signal });
  const [list, facets] = fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams);
  expect(list.get('page')).toBe('2');
  expect(list.get('lat')).toBe(radius.from_lat);
  expect(list.get('lng')).toBe(radius.from_lng);
  for (const params of [list, facets]) {
    for (const [key, value] of Object.entries(radius)) {
      expect(params.get(key)).toBe(value);
      expect(JSON.parse(params.get('where')!)).not.toHaveProperty(key);
    }
  }
  expect(facets.has('lat')).toBe(false);
  expect(facets.has('lng')).toBe(false);
});

it('attaches only fresh opted-in proof, retains order, and does not preload or persist evidence', async () => {
  const reason = { kind: 'point', point_id: 17, point_name: 'Kraków Castle' };
  const rows = [
    { id: 2, publish: true, moderation: true, match_reason: reason },
    { id: 3, publish: true, moderation: true, match_reason: { kind: 'country', name: 'Poland' } },
  ];
  parseMock.mockResolvedValueOnce({ results: rows, count: 2 });
  const fresh = await fetchTravels(0, 10, 'castle', { include_match_reason: 1 }, { signal: new AbortController().signal });
  expect(fresh.data.map(row => row.id)).toEqual([2, 3]);
  expect(fresh.data[0].match_reason).toEqual(reason);
  expect(fresh.data[1]).not.toHaveProperty('match_reason');
  const [url, init] = fetchMock.mock.calls[0];
  expect(new URL(String(url)).searchParams.get('include_match_reason')).toBe('1');
  expect(JSON.parse(new URL(String(url)).searchParams.get('where')!)).not.toHaveProperty('include_match_reason');
  expect(init?.cache).toBe('no-store');
  expect(takeTravelListPreload).not.toHaveBeenCalled();
  expect(savePublicStalePayload).not.toHaveBeenCalled();

  parseMock.mockResolvedValueOnce({ results: rows, count: 2 });
  const ordinary = await fetchTravels(0, 10, '', { include_match_reason: 1 }, { signal: new AbortController().signal });
  expect(new URL(String(fetchMock.mock.calls[1][0])).searchParams.has('include_match_reason')).toBe(false);
  expect(ordinary.data.every(row => !('match_reason' in row))).toBe(true);
  expect(savePublicStalePayload).toHaveBeenCalledTimes(1);
});

it('ordinary offline fallback never displays stale reason', async () => {
  fetchMock.mockRejectedValueOnce(new Error('Network request failed'));
  const { normalizeTravelItem } = require('@/api/travelsNormalize') as typeof import('@/api/travelsNormalize');
  const row = { ...normalizeTravelItem({ id: 2, publish: true, moderation: true }), match_reason: { kind: 'title' as const } };
  jest.mocked(readPublicStalePayload).mockResolvedValueOnce({ data: [row], total: 1 });
  const result = await fetchTravels(0, 10, 'castle', { include_match_reason: 1 }, { signal: new AbortController().signal });
  expect(result.data[0]).not.toHaveProperty('match_reason');
  expect(String(jest.mocked(readPublicStalePayload).mock.calls[0][0])).not.toContain('include_match_reason');
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});


it('does not turn a malformed authoritative locale, duration or track facet count into zero', async () => {
  parseMock.mockResolvedValueOnce({ total: 3, facets: {
    content_locale: [{ id: 'ru', count: null }],
    duration_range: [{ id: '2-3', count: '0' }],
    has_verified_track: [{ id: 'true', count: undefined }],
    categories: [{ id: 1, count: '2' }],
  } });
  const result = await fetchTravelFacets('', {});
  expect(result.facets).not.toHaveProperty('content_locale');
  expect(result.facets).not.toHaveProperty('duration_range');
  expect(result.facets).not.toHaveProperty('has_verified_track');
  expect(result.facets.categories[0].count).toBe(2);

  parseMock.mockResolvedValueOnce({ total: 0, facets: {
    content_locale: [{ id: 'ru', count: 0 }],
    duration_range: [{ id: 'unknown', count: 0 }],
    has_verified_track: [{ id: 'unknown', count: 0 }],
  } });
  const zero = await fetchTravelFacets('', {});
  expect(zero.facets.content_locale[0].count).toBe(0);
  expect(zero.facets.duration_range[0].count).toBe(0);
  expect(zero.facets.has_verified_track[0].count).toBe(0);
});


it('scopes signed evidence to expected owner, never retries a 401 as guest or persists it', async () => {
  mockAuthenticated = true; mockOwner = '42';
  fetchMock.mockResolvedValueOnce({ ok: false, status: 401 } as Response);
  parseMock.mockResolvedValueOnce({ detail: 'Authentication required' });
  await expect(fetchTravels(0, 10, 'castle', { include_match_reason: 1 })).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][1]).toMatchObject({
    credentials: 'omit', cache: 'no-store',
    headers: { 'X-MeTravel-Expected-Owner': '42', Authorization: 'Token stored-token' },
  });
  expect(fetchMock.mock.calls[0][3]).toMatchObject({ retry: false });
  expect(readPublicStalePayload).not.toHaveBeenCalled();
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it.each(['aba', 'mark', 'transition', 'abort'] as const)('cancels a scoped result after %s during body parsing', async (change) => {
  mockAuthenticated = true; mockOwner = '42';
  let release!: (value: unknown) => void;
  let entered!: () => void;
  const parsing = new Promise<void>(resolve => { entered = resolve });
  parseMock.mockImplementationOnce(() => { entered(); return new Promise<unknown>(resolve => { release = resolve }); });
  const controller = new AbortController();
  const result = fetchTravels(0, 10, 'castle', { include_match_reason: 1 }, { signal: controller.signal });
  await parsing;
  if (change === 'aba') { mockOwner = '43'; mockGeneration++; mockOwner = '42'; mockGeneration++; }
  if (change === 'mark') mockMark++;
  if (change === 'transition') mockTransition++;
  if (change === 'abort') controller.abort();
  release({ results: [{ id: 2, publish: true, moderation: true, match_reason: { kind: 'title' } }], count: 1 });
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(savePublicStalePayload).not.toHaveBeenCalled();
});

it('does not send a new proof request while auth is unverified or a transition is incomplete', async () => {
  mockBlocked = true;
  await expect(fetchTravels(0, 10, 'castle', { include_match_reason: 1 })).rejects.toMatchObject({ name: 'AbortError' });
  mockBlocked = false; mockAuthReady = false;
  await expect(fetchTravels(0, 10, 'castle', { include_match_reason: 1 })).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('verified guest evidence omits credentials and does not read a stored token', async () => {
  await fetchTravels(0, 10, 'castle', { include_match_reason: 1 });
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store', headers: {} });
  expect(getSecureItem).not.toHaveBeenCalled();
  expect(fetchMock.mock.calls[0][3]).toMatchObject({ retry: false });
});
