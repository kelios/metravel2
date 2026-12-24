import { parseVerifiedQuestRoute } from '@/utils/parseVerifiedQuestRoute';
import { EMPTY_QUEST_ROUTE_FILTERS, matchesVerifiedQuestRoute, routeProofForQuest } from '@/utils/verifiedQuestRoute';

const walk = {
    distance_m: 1400, mode: 'walk', source_kind: 'survey', checked_on: '2026-12-01',
    scope: 'full_numbered_route', route_revision: '9007199254740993', stairs: true, steep_slope: null, step_free: null,
};
const bike = { ...walk, distance_m: 39000, mode: 'bike', stairs: false, steep_slope: false, step_free: true };
it('filters independent known facts only, never proximity or unknown as accessibility', () => {
    const short = { ...EMPTY_QUEST_ROUTE_FILTERS, length: 2000 as const };
    const stairs = { ...EMPTY_QUEST_ROUTE_FILTERS, stairs: 'no' as const };
    const stepFree = { ...EMPTY_QUEST_ROUTE_FILTERS, stepFree: 'yes' as const };
    const walkProof = parseVerifiedQuestRoute(walk);
    const bikeProof = parseVerifiedQuestRoute(bike);
    expect(matchesVerifiedQuestRoute(walkProof, short)).toBe(true);
    expect(matchesVerifiedQuestRoute(bikeProof, short)).toBe(false);
    expect(matchesVerifiedQuestRoute(walkProof, stairs)).toBe(false);
    expect(matchesVerifiedQuestRoute(walkProof, stepFree)).toBe(false);
    expect(matchesVerifiedQuestRoute(bikeProof, { ...stairs, stepFree: 'yes' as const })).toBe(true);
    expect(matchesVerifiedQuestRoute(null, stairs)).toBe(false);
    expect(matchesVerifiedQuestRoute(undefined, EMPTY_QUEST_ROUTE_FILTERS)).toBe(true);
});
it('rejects coerced flags, malformed date, invalid distance, missing projection and unknown-only proof', () => {
    for (const patch of [{ stairs: 'false' }, { checked_on: '2026-02-31' }, { distance_m: -1 }, { distance_m: Infinity },
        { distance_m: null, stairs: null }, { scope: 'nearest-point' }, { route_revision: '0' }]) {
        expect(parseVerifiedQuestRoute({ ...walk, ...patch })).toBeUndefined();
    }
    expect(parseVerifiedQuestRoute(undefined)).toBeUndefined();
    expect(parseVerifiedQuestRoute(null)).toBeNull();
});
it('joins only matching numeric id, slug and city and strips arbitrary private fields', () => {
    expect(parseVerifiedQuestRoute({ ...walk, evidence_note: 'private' })).toBeUndefined();
    const proof = parseVerifiedQuestRoute(walk)!;
    const rows = new Map([[1, { slug: 'walk', cityId: '4', proof }]]);
    expect(routeProofForQuest(rows, { numericId: 1, id: 'walk', cityId: '4' })).toEqual(proof);
    expect(routeProofForQuest(rows, { numericId: 1, id: 'other', cityId: '4' })).toBeUndefined();
    expect(routeProofForQuest(rows, { numericId: 1, id: 'walk', cityId: '5' })).toBeUndefined();
});
