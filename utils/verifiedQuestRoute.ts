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
