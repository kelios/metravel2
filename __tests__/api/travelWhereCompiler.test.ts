import { compileTravelWhere, buildWhereQueryParams, extractSortQueryParams } from '@/api/travelQueryShared'

it.each(['list','facets'] as const)('compiles exactly ordered catalogue where for %s, preserving extension filters', policy => {
    const source = { countries: ['3', 4, ''], categories: [8, null, false, 'x'],
        year: ' 2026 ', sort: 'distance', lat: 50, lng: 19, sortBy: 'name',
        duration_range: ['2-3'], has_verified_track: false, content_locale: 'pl',
        empty: [], blank: '', absent: null };
    expect(JSON.stringify(compileTravelWhere(source, policy))).toBe(
        '{"publish":1,"moderation":1,"countries":[3,4],"categories":[8],"year":"2026","duration_range":["2-3"],"has_verified_track":false,"content_locale":"pl"}');
    const query = buildWhereQueryParams({ page: 0, perPage: 20, query: '', where: compileTravelWhere(source, policy),
        sortQuery: extractSortQueryParams(source) });
    const parsed = new URLSearchParams(query);
    expect(parsed.get('sort')).toBe('distance');
    expect(parsed.get('lat')).toBe('50');
    expect(parsed.get('lng')).toBe('19');
    expect(parsed.get('page')).toBe('1');
});

it('does not inject public defaults in the existing user-scoped author request', () => {
    expect(compileTravelWhere({ user_id: 3, includeDrafts: true }, 'list')).toEqual({ user_id: 3 });
    expect(JSON.stringify(compileTravelWhere({ user_id: 3, moderation: 0, publish: 0, countries: [2] }, 'facets')))
        .toBe('{"moderation":0,"publish":0,"countries":[2],"user_id":3}');
    expect(compileTravelWhere({ moderation: 0 }, 'list')).toEqual({ publication_status: 'pending_review' });
});

it('random retains only common allowed filters, cannot carry draft visibility or owner scope', () => {
    expect(compileTravelWhere({ user_id: 3, includeDrafts: true, publication_status: 'draft',
        publish: 0, moderation: 0, countries: [2], year: '2025', content_locale: 'pl', categoryTravelAddress: '4' }, 'random'))
        .toEqual({ publish: 1, moderation: 1, countries: [2], year: '2025' });
    expect(JSON.stringify(compileTravelWhere({ countries: [3] }, 'random')))
        .toBe('{"publish":1,"moderation":1,"countries":[3]}');
});
