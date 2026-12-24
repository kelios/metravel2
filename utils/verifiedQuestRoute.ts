/** Dated editorial facts, not coordinate estimates or accessibility promises. */
export type VerifiedQuestRoute = {
    distance_m: number | null;
    mode: 'walk' | 'bike' | 'mixed';
    source_kind: 'survey' | 'verified_trace' | 'official_route';
    checked_on: string;
    scope: 'full_numbered_route';
    route_revision: string;
    stairs: boolean | null;
    steep_slope: boolean | null;
    step_free: boolean | null;
};

export const ROUTE_DISTANCE_LIMITS = [2000, 5000, 10000, 30000] as const;
export type RouteDistanceLimit = typeof ROUTE_DISTANCE_LIMITS[number];
export type VerifiedRouteChoice = 'any' | 'yes' | 'no';
export type QuestRouteFilters = {
    length: RouteDistanceLimit | 'long' | null;
    mode: 'any' | VerifiedQuestRoute['mode'];
    stairs: VerifiedRouteChoice;
    steepSlope: VerifiedRouteChoice;
    stepFree: VerifiedRouteChoice;
};
export const EMPTY_QUEST_ROUTE_FILTERS: QuestRouteFilters = {
    length: null, mode: 'any', stairs: 'any', steepSlope: 'any', stepFree: 'any',
};
export const hasQuestRouteFilters = (filters: QuestRouteFilters) =>
    filters.length !== null || filters.mode !== 'any' || filters.stairs !== 'any' ||
    filters.steepSlope !== 'any' || filters.stepFree !== 'any';

const ROW_KEYS = ['distance_m', 'mode', 'source_kind', 'checked_on', 'scope', 'route_revision', 'stairs', 'steep_slope', 'step_free'];

export function parseVerifiedQuestRoute(value: unknown): VerifiedQuestRoute | null | undefined {
    if (value === null) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const row = value as Record<string, unknown>;
    const keys = Object.keys(row);
    if (keys.length !== ROW_KEYS.length || ROW_KEYS.some(key => !keys.includes(key))) return undefined;
    const date = row.checked_on;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    const timestamp = Date.parse(date + 'T00:00:00Z');
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return undefined;
    const distance = row.distance_m;
    if (distance !== null && (typeof distance !== 'number' || !Number.isSafeInteger(distance) || distance < 0 || distance > 10_000_000)) return undefined;
    if (row.mode !== 'walk' && row.mode !== 'bike' && row.mode !== 'mixed') return undefined;
    if (row.source_kind !== 'survey' && row.source_kind !== 'verified_trace' && row.source_kind !== 'official_route') return undefined;
    if (row.scope !== 'full_numbered_route' || typeof row.route_revision !== 'string' || !/^[1-9]\d{0,18}$/.test(row.route_revision)) return undefined;
    const flag = (item: unknown): item is boolean | null => item === null || typeof item === 'boolean';
    if (!flag(row.stairs) || !flag(row.steep_slope) || !flag(row.step_free)) return undefined;
    if (distance === null && row.stairs === null && row.steep_slope === null && row.step_free === null) return undefined;
    return {
        distance_m: distance, mode: row.mode, source_kind: row.source_kind, checked_on: date,
        scope: row.scope, route_revision: row.route_revision, stairs: row.stairs, steep_slope: row.steep_slope, step_free: row.step_free,
    };
}

export function matchesVerifiedQuestRoute(proof: VerifiedQuestRoute | null | undefined, filters: QuestRouteFilters): boolean {
    if (!hasQuestRouteFilters(filters)) return true;
    if (!proof) return false;
    if (filters.mode !== 'any' && proof.mode !== filters.mode) return false;
    if (filters.length !== null && (proof.distance_m === null || (filters.length === 'long'
        ? proof.distance_m < 20_000 : proof.distance_m > filters.length))) return false;
    const matchesChoice = (value: boolean | null, choice: VerifiedRouteChoice) =>
        choice === 'any' || value === (choice === 'yes');
    return matchesChoice(proof.stairs, filters.stairs)
        && matchesChoice(proof.steep_slope, filters.steepSlope)
        && matchesChoice(proof.step_free, filters.stepFree);
}

export type RouteProofEntry = { slug: string; cityId: string; proof: VerifiedQuestRoute | null };
export type RouteProofMap = ReadonlyMap<number, RouteProofEntry>;
export function routeProofForQuest(rows: RouteProofMap | undefined, quest: { numericId: number; id: string; cityId: string }) {
    const row = rows?.get(quest.numericId);
    return row && row.slug === quest.id && row.cityId === String(quest.cityId) ? row.proof : undefined;
}
