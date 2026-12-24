import { API_BASE_URL, DEFAULT_TIMEOUT } from '@/api/apiConfig';
import { fetchJsonWithTimeout } from '@/utils/fetchWithTimeout';
import type { RouteProofEntry, RouteProofMap } from '@/utils/verifiedQuestRoute';
import { parseVerifiedQuestRoute } from '@/utils/parseVerifiedQuestRoute';

const MAX_PAGES = 20;
const MAX_ROWS = 10000;
const positiveId = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const cityId = (value: unknown) => positiveId(value) || (typeof value === 'string' && /^[1-9]\d*$/.test(value) && positiveId(Number(value)));
const CATALOG_PARAMS = { compact: '1', verified_route: '1', lang: 'ru', page_size: '1000' };
const endpoint = () => `${API_BASE_URL.replace(/\/$/, '')}/quests/meta/`;

function validNextPage(next: unknown, page: number): boolean {
    if (typeof next !== 'string') return false;
    try {
        const expected = new URL(endpoint());
        const url = new URL(next, expected);
        if (url.origin !== expected.origin || url.pathname !== expected.pathname || url.hash || url.username || url.password) return false;
        const params = { ...CATALOG_PARAMS, page: String(page) };
        if (Array.from(url.searchParams.keys()).length !== Object.keys(params).length) return false;
        return Object.entries(params).every(([key, value]) => url.searchParams.getAll(key).length === 1 && url.searchParams.get(key) === value);
    } catch {
        return false;
    }
}

/** Live-only guest projection, separate from persisted catalog and authenticated personal slices. */
export async function fetchVerifiedQuestRoutes(signal?: AbortSignal): Promise<RouteProofMap> {
    const rows = new Map<number, RouteProofEntry>();
    const identities = new Set<string>();
    let total: number | null = null;
    for (let page = 1; page <= MAX_PAGES; page++) {
        const body = await fetchJsonWithTimeout(
            `${endpoint()}?${new URLSearchParams({ ...CATALOG_PARAMS, page: String(page) })}`,
            { credentials: 'omit', cache: 'no-store', redirect: 'error', signal, headers: { Accept: 'application/json' } },
            DEFAULT_TIMEOUT, { retry: false }, (response) => {
                if (!response.ok || !response.headers.get('Cache-Control')?.toLowerCase().split(',').some(value => value.trim() === 'no-store')) throw new Error('Verified route catalog unavailable');
            },
        ) as { count?: unknown; results?: unknown; next?: unknown };
        if (!body || typeof body.count !== 'number' || !Number.isSafeInteger(body.count) || body.count < 0
            || body.count > MAX_ROWS || !Array.isArray(body.results) || body.results.length > 1000
            || (total !== null && total !== body.count)) throw new Error('Incomplete verified route catalog');
        total = body.count;
        for (const raw of body.results) {
            if (!raw || typeof raw !== 'object' || !positiveId(raw.id) || !cityId(raw.city_id)
                || typeof raw.quest_id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,159}$/.test(raw.quest_id)
                || rows.has(raw.id)) throw new Error('Invalid verified route identity');
            const identity = `${raw.city_id}:${raw.quest_id}`;
            if (identities.has(identity)) throw new Error('Duplicate verified route identity');
            identities.add(identity);
            const proof = parseVerifiedQuestRoute(raw.verified_route);
            if (proof === undefined) throw new Error('Unsupported or invalid verified route projection');
            rows.set(raw.id, { cityId: String(raw.city_id), slug: raw.quest_id, proof });
        }
        if (body.next === null) {
            if (rows.size !== total) throw new Error('Incomplete verified route catalog');
            return rows;
        }
        if (!body.results.length || rows.size >= total || !validNextPage(body.next, page + 1)) throw new Error('Incomplete verified route pagination');
        // Never follow a server-supplied URL; only our same-origin fixed endpoint.
    }
    throw new Error('Verified route catalog exceeded page bound');
}
