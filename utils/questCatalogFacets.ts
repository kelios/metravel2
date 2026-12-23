import { enabledQuestTags, isTicketRequiredQuest } from './questTags';

export const QUEST_WALK_MINUTE_LIMITS = [60, 90, 120] as const;
export type QuestWalkMinuteLimit = typeof QUEST_WALK_MINUTE_LIMITS[number];
export type QuestCatalogFacets = { dog: boolean; walkMinutes: QuestWalkMinuteLimit | null };
export const EMPTY_QUEST_CATALOG_FACETS: QuestCatalogFacets = { dog: false, walkMinutes: null };

type QuestFacetMeta = { petFriendly?: boolean; tags?: unknown; durationMin?: number | null };
const WALK_TAGS = new Set(['citywalk', 'public-walk', 'public-art-walk', 'public-park-walk']);
const NON_WALK_TAGS = new Set(['bike', 'velo', 'roadtrip', 'car', 'motorbike', 'driving']);

export function hasDogFriendlyMetadata(quest: QuestFacetMeta): boolean {
    // Paid entry can have more restrictive venue rules than the overall route.
    return quest.petFriendly === true && !isTicketRequiredQuest(quest.tags);
}

export function hasKnownWalkingDuration(quest: QuestFacetMeta, limit: QuestWalkMinuteLimit): boolean {
    const tags = enabledQuestTags(quest.tags).map((tag) => tag.trim().toLowerCase());
    const minutes = quest.durationMin;
    return typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0 && minutes <= limit
        && tags.some((tag) => WALK_TAGS.has(tag)) && !tags.some((tag) => NON_WALK_TAGS.has(tag));
}

export function filterQuestCatalogFacets<T extends QuestFacetMeta>(quests: T[], facets: QuestCatalogFacets): T[] {
    if (!facets.dog && facets.walkMinutes === null) return quests;
    return quests.filter((quest) => (!facets.dog || hasDogFriendlyMetadata(quest))
        && (facets.walkMinutes === null || hasKnownWalkingDuration(quest, facets.walkMinutes)));
}

export function resolveQuestCatalogFacets(params: Record<string, unknown>): QuestCatalogFacets {
    return {
        dog: params.dog === '1',
        walkMinutes: QUEST_WALK_MINUTE_LIMITS.find((limit) => String(limit) === params.walk) ?? null,
    };
}

/** Counts are unknown before the current location and debounced search are ready. */
export function areQuestFacetCountsReady(state: {
    catalogSettled: boolean;
    failed: boolean;
    needsLocation: boolean;
    hasLocation: boolean;
    searchQuery: string;
    searchTerm: string;
}): boolean {
    return state.catalogSettled && !state.failed
        && (!state.needsLocation || state.hasLocation)
        && state.searchQuery.trim().toLowerCase() === state.searchTerm;
}
