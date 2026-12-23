import { areQuestFacetCountsReady, filterQuestCatalogFacets, resolveQuestCatalogFacets, EMPTY_QUEST_CATALOG_FACETS } from '@/utils/questCatalogFacets';
import { intersectQuestCatalogResults } from '@/screens/tabs/questCatalogResults';
import { buildQuestCatalogUrlParams } from '@/utils/questCatalogUrlWrite';
import { getQuestCatalogParamsFromNavigationUrl, toCountrySelectionId } from '@/utils/questCatalogSelection';

const q = (id: string, durationMin?: number, tags: string[] = ['citywalk'], petFriendly?: boolean) => ({ id, durationMin, tags, petFriendly });
const short = q('short', 60, ['citywalk'], true);
const medium = q('medium', 90, ['public-walk'], true);
const long = q('long', 120, ['public-art-walk'], true);
const ticketed = q('ticketed', 60, ['citywalk', 'ticket-required'], true);
const unknownDog = q('unknownDog', 60);
const noDog = q('noDog', 60, ['citywalk'], false);
const unknownDuration = q('unknownDuration', undefined, ['citywalk'], true);
const zero = q('zero', 0, ['citywalk'], true);
const car = q('car', 60, ['citywalk', 'roadtrip'], true);
const bike = q('bike', 60, ['bike'], true);
const unknownMode = q('unknownMode', 60, [], true);
const all = [short, medium, long, ticketed, unknownDog, noDog, unknownDuration, zero, car, bike, unknownMode];

it('combines explicit pet permission and known pedestrian duration, excluding ticket entry, unknown, bike and car', () => {
    expect(filterQuestCatalogFacets(all, { dog: true, walkMinutes: 60 })).toEqual([short]);
    expect(filterQuestCatalogFacets(all, { dog: true, walkMinutes: 90 })).toEqual([short, medium]);
    expect(filterQuestCatalogFacets(all, { dog: true, walkMinutes: 120 })).toEqual([short, medium, long]);
    expect(filterQuestCatalogFacets(all, { dog: false, walkMinutes: 60 })).toEqual([short, ticketed, unknownDog, noDog]);
    expect(filterQuestCatalogFacets(all, EMPTY_QUEST_CATALOG_FACETS)).toBe(all);
});

it('preserves place, theme and search intersection and applies independent facets in relevance order', () => {
    const base = intersectQuestCatalogResults({
        placeQuests: [short, medium, ticketed, noDog], sliceQuests: [short, medium, ticketed, long],
        searchQuests: [medium, long, short, ticketed], wholeCatalog: false,
    });
    expect(filterQuestCatalogFacets(base, { dog: true, walkMinutes: 90 })).toEqual([medium, short]);
});

it('writes and reads only canonical validated public facets alongside place and theme', () => {
    const facets = { dog: true, walkMinutes: 90 } as const;
    const params = buildQuestCatalogUrlParams({ selectionId: toCountrySelectionId('PL'), search: 'castle', viewMode: 'map', facets });
    expect(params).toEqual({ country: 'PL', q: 'castle', view: 'map', dog: '1', walk: '90' });
    expect(resolveQuestCatalogFacets(params)).toEqual(facets);
    expect(resolveQuestCatalogFacets({ dog: ['1', '1'], walk: '91' })).toEqual(EMPTY_QUEST_CATALOG_FACETS);
    expect(getQuestCatalogParamsFromNavigationUrl('metravel://quests?dog=1&walk=90&country=PL')).toEqual({ dog: '1', walk: '90', country: 'PL' });
});

it('does not present a count while nearby location or the current debounced search is unknown', () => {
    const ready = { catalogSettled: true, failed: false, needsLocation: false, hasLocation: false, searchQuery: '', searchTerm: '' };
    expect(areQuestFacetCountsReady(ready)).toBe(true);
    expect(areQuestFacetCountsReady({ ...ready, needsLocation: true })).toBe(false);
    expect(areQuestFacetCountsReady({ ...ready, needsLocation: true, hasLocation: true })).toBe(true);
    expect(areQuestFacetCountsReady({ ...ready, searchQuery: 'Krakow' })).toBe(false);
    expect(areQuestFacetCountsReady({ ...ready, searchQuery: ' Krakow ', searchTerm: 'krakow' })).toBe(true);
    expect(areQuestFacetCountsReady({ ...ready, failed: true })).toBe(false);
    expect(areQuestFacetCountsReady({ ...ready, catalogSettled: false })).toBe(false);
});
