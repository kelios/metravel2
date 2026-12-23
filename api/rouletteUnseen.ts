import { buildRandomTravelsUrl } from './travelListQueries';
import { normalizeTravelItem } from './travelsNormalize';
import { filterPublished } from './travelQueryShared';
import { captureCatalogMatchScope } from '@/utils/catalogMatchScope';
import { getApiRequestCredentials, shouldUseStoredAuthToken, ACCESS_TOKEN_STORAGE_KEY } from '@/utils/authPlatform';
import { getSecureItem } from '@/utils/secureStorage';
import type { Travel } from '@/types/types';

export const ROULETTE_HISTORY_LIMIT = 200;
export const ROULETTE_ROLL_SIZE = 3;
export type UnseenRoll = { results: Travel[]; remaining: number };
export class UnseenRollError extends Error {
  constructor(public readonly kind: 'pool_changed' | 'session_changed' | 'unavailable') {
    super(kind);
  }
}
const invalid = () => new UnseenRollError('unavailable');
const changed = () => new UnseenRollError('session_changed');
const validId = (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function validateExclusions(ids: readonly number[]) {
  if (ids.length > ROULETTE_HISTORY_LIMIT || !ids.every(validId) || new Set(ids).size !== ids.length) throw invalid();
}

export function parseUnseenRoll(payload: unknown, excluded: readonly number[]): UnseenRoll {
  validateExclusions(excluded);
  if (!record(payload) || !Array.isArray(payload.results) || typeof payload.remaining !== 'number' ||
    !Number.isSafeInteger(payload.remaining) || payload.remaining < 0 ||
    payload.results.length !== Math.min(ROULETTE_ROLL_SIZE, payload.remaining)) throw invalid();
  const ids = new Set(excluded);
  for (const item of payload.results) {
    if (!record(item) || !validId(item.id) || ids.has(item.id) || typeof item.name !== 'string' || !item.name.trim()) throw invalid();
    ids.add(item.id);
  }
  const results = payload.results.map(normalizeTravelItem);
  if (filterPublished(results).length !== results.length) throw invalid();
  return { results, remaining: payload.remaining };
}

/** One deliberate click, one network request. No query cache, legacy fallback,
 * silent replay, client-generated remaining, or URLs in error messages. */
export async function fetchUnseenRoulette(
  queryParams: Record<string, unknown>, excluded: readonly number[], owner: string | null, signal: AbortSignal,
  expectedSessionKey: string, active: () => boolean,
): Promise<UnseenRoll> {
  validateExclusions(excluded);
  // A stale event must never acquire today's scope merely by calling this API.
  const scope = (() => {
    try {
      if (!active()) throw changed();
      const captured = captureCatalogMatchScope(expectedSessionKey, signal);
      if (captured.owner !== owner) throw changed();
      return captured;
    } catch { throw changed(); }
  })();
  const assertCurrent = () => {
    try {
      if (!active()) throw changed();
      scope.assertCurrent();
    } catch { throw changed(); }
  };
  assertCurrent();
  const token = owner !== null && shouldUseStoredAuthToken() ? await getSecureItem(ACCESS_TOKEN_STORAGE_KEY) : null;
  assertCurrent();
  if (owner !== null && shouldUseStoredAuthToken() && !token) throw changed();
  const url = new URL(buildRandomTravelsUrl(0, ROULETTE_ROLL_SIZE, '', queryParams));
  url.searchParams.set('mode', 'unseen');
  url.searchParams.set('compact', '1');
  if (excluded.length) url.searchParams.set('exclude_ids', excluded.join(','));
  const headers: Record<string, string> = { ...scope.headers };
  if (token) headers.Authorization = `Token ${token}`;
  try {
    assertCurrent();
    const response = await fetch(url.toString(), {
      ...getApiRequestCredentials(owner === null), headers, signal, cache: 'no-store', redirect: 'error',
    });
    assertCurrent();
    if (response.status === 401) throw changed();
    if (response.status === 409) {
      const error: unknown = await response.json();
      assertCurrent();
      if (record(error) && error.code === 'roulette_pool_changed') throw new UnseenRollError('pool_changed');
      if (record(error) && error.code === 'session_owner_mismatch') throw changed();
      throw invalid();
    }
    if (!response.ok) throw invalid();
    const payload: unknown = await response.json();
    assertCurrent();
    return parseUnseenRoll(payload, excluded);
  } catch (error) {
    if (error instanceof UnseenRollError) throw error;
    assertCurrent();
    throw invalid();
  }
}
