import { apiClient } from '@/api/client';
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest';
import type { CompactSocialPage } from '@/api/user';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { normalizeTravelPreview } from '@/utils/subscriptionsHelpers';

export type SubscriptionOrdering = 'default' | 'publication_desc' | 'name_asc';
export type SubscriptionFilters = { ordering: SubscriptionOrdering; publishedSince: string | null; generation: number };
export const SUBSCRIPTION_UPDATE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
export const subscriptionCutoff = (now = Date.now()) => new Date(now - SUBSCRIPTION_UPDATE_DAYS * DAY_MS).toISOString();

type ScopedRow = {
  user: number; display_name: string; avatar_url: string | null;
  travels_total: number; travels_preview: unknown[]; latest_published_at: string | null;
};

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const validDate = (date: unknown): date is string => typeof date === 'string' && ISO_WITH_ZONE.test(date) && Number.isFinite(Date.parse(date));
const validRow = (row: unknown): row is ScopedRow => {
  if (!row || typeof row !== 'object') return false;
  const r = row as Partial<ScopedRow>;
  return Number.isSafeInteger(r.user) && Number(r.user) > 0 && typeof r.display_name === 'string'
    && (r.avatar_url === null || typeof r.avatar_url === 'string')
    && Number.isSafeInteger(r.travels_total) && Number(r.travels_total) >= 0 && Array.isArray(r.travels_preview)
    && (r.latest_published_at === null || validDate(r.latest_published_at));
};

/** Explicit route-only private read; server orders and filters before paging.
 * Existing compact/social endpoints do not acquire a new wire contract. */
export async function fetchScopedSubscriptionPage(filters: SubscriptionFilters, page: number, signal: AbortSignal, scope: SettingsOwnerScope): Promise<CompactSocialPage> {
  const beforeFetch = () => {
    if (signal.aborted) throw Object.assign(new Error('Subscription request cancelled'), { name: 'AbortError' });
    scope.beforeFetch();
  };
  beforeFetch();
  const params = new URLSearchParams({ view: 'compact', page: String(page), page_size: '20', ordering: filters.ordering });
  if (filters.publishedSince !== null) params.set('published_since', filters.publishedSince);
  const response = await apiClient.request<{ count: number; next: string | null; results: unknown[] }>(
    `/user/subscriptions/?${params}`,
    { method: 'GET', signal, beforeFetch, scopedMutation: true, cache: 'no-store', headers: expectedOwnerHeaders(scope.owner) },
  );
  beforeFetch();
  if (!response || !Number.isSafeInteger(response.count) || response.count < 0
    || !(response.next === null || (typeof response.next === 'string' && response.next.length > 0))
    || !Array.isArray(response.results) || !response.results.every(validRow)
    || new Set(response.results.map(row => row.user)).size !== response.results.length
    || (filters.publishedSince !== null && response.results.some(row => row.latest_published_at === null || Date.parse(row.latest_published_at) < Date.parse(filters.publishedSince!)))) {
    throw new Error('Invalid scoped subscription page');
  }
  return {
    count: response.count,
    hasNext: response.next !== null,
    results: response.results.map(({ user, display_name, avatar_url, travels_preview, travels_total }) => ({
      profile: { user, display_name, avatar_url },
      travels: travels_preview.map(normalizeTravelPreview),
      travelsTotal: travels_total,
    })),
  };
}
