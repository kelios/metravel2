import { actualViewedAt } from '@/utils/historyViewedAt';
import { apiClient } from '@/api/client';
import { isAuthoredByBlocked } from '@/api/blockSensitiveQueries';
import type { CardViewTravelDto } from '@/api/user';
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore';
import { getSessionWriteMark } from '@/utils/authTokenStore';

export type HistoryTravelDto = CardViewTravelDto & { viewed_at?: string | null };
export type HistoryFilter = { search: string; dateFrom: string; dateTo: string };
export type HistoryPage = { count: number; rows: HistoryTravelDto[]; hasNext: boolean };
export const HISTORY_PAGE_SIZE = 20;

function localDay(value: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const [, y, m, d] = match;
    const result = new Date(0);
    result.setFullYear(Number(y), Number(m) - 1, Number(d));
    result.setHours(0, 0, 0, 0);
    return Number(y) > 0 && result.getFullYear() === Number(y)
        && result.getMonth() === Number(m) - 1 && result.getDate() === Number(d) ? result : null;
}

/** Calendar dates refer to the current device's local day, including DST shifts. */
export function historyFilterParams(filter: HistoryFilter): URLSearchParams | null {
    const search = filter.search.trim();
    if ([...filter.search].length > 100 || /[\p{C}]/u.test(filter.search)) return null;
    const from = filter.dateFrom ? localDay(filter.dateFrom) : null;
    const to = filter.dateTo ? localDay(filter.dateTo) : null;
    if ((filter.dateFrom && !from) || (filter.dateTo && !to) || (from && to && from > to)) return null;
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (from) params.set('date_from', from.toISOString());
    if (to) {
        to.setDate(to.getDate() + 1);
        to.setHours(0, 0, 0, 0);
        if (to.getFullYear() > 9999) return null;
        // Backend accepts six fractional digits; include the final microsecond.
        params.set('date_to', new Date(to.getTime() - 1).toISOString().replace(/Z$/, '999Z'));
    }
    return params;
}


export function historyRequestScope(owner: string, signal: AbortSignal): () => void {
    const generation = getAuthSessionGeneration();
    const mark = getSessionWriteMark();
    return () => {
        const auth = useAuthStore.getState();
        if (signal.aborted || !auth.authReady || !auth.isAuthenticated || String(auth.userId) !== owner
            || generation !== getAuthSessionGeneration() || mark !== getSessionWriteMark()) {
            throw Object.assign(new Error('History request superseded'), { name: 'AbortError' });
        }
    };
}

export async function fetchViewHistoryPage(owner: string, filter: HistoryFilter, page: number, signal: AbortSignal): Promise<HistoryPage> {
    const params = historyFilterParams(filter);
    if (!params || !Number.isSafeInteger(page) || page < 1 || !/^[1-9]\d*$/.test(owner)) throw new Error('Invalid history filter');
    params.set('perPage', String(HISTORY_PAGE_SIZE));
    params.set('page', String(page));
    const assertScope = historyRequestScope(owner, signal);
    assertScope();
    const response = await apiClient.request<unknown>(`/user/${owner}/history/?${params.toString()}`, { method: 'GET', signal, beforeFetch: assertScope });
    assertScope();
    const data = response as { count?: unknown; results?: unknown; next?: unknown } | null;
    if (!data || !Array.isArray(data.results) || typeof data.count !== 'number' || !Number.isSafeInteger(data.count) || data.count < 0
        || (data.next !== null && (typeof data.next !== 'string' || !data.next.trim())) || data.results.length > HISTORY_PAGE_SIZE) {
        throw new Error('Invalid history page');
    }
    const offset = (page - 1) * HISTORY_PAGE_SIZE;
    if (data.results.length !== Math.max(0, Math.min(HISTORY_PAGE_SIZE, data.count - offset))
        || (offset + data.results.length < data.count) !== (data.next !== null)
        || data.results.some(row => !row || !Number.isSafeInteger(row.id) || row.id <= 0 || !('viewed_at' in row)
            || (row.viewed_at !== null && !actualViewedAt(row.viewed_at)))
        || new Set(data.results.map(row => row.id)).size !== data.results.length) throw new Error('Invalid history page contents');
    // Optimistic blocks can precede server commit. Do not expose a blocked card
    // OR pretend the old server total is authoritative by subtracting one page.
    if (data.results.some(isAuthoredByBlocked)) throw new Error('History visibility changed');
    return { count: data.count, rows: data.results as HistoryTravelDto[], hasNext: data.next !== null };
}
