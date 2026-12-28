import { parseQuestPublicRoute, validateQuestPublicProjection } from '@/utils/questPublicPage';
import { questPrivateSnapshot, questPublicApiResponse, questPublicLocales } from '../fixtures/questPublicProjection';
const { buildQuestWebProjection } = require('@/scripts/lib/questWebProjection');
const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin');
const path = require('node:path');

const catalogues = loadSsgCatalogs(path.resolve(__dirname, '../..')).catalogs;
const snapshot = questPrivateSnapshot();
const pages = buildQuestWebProjection(snapshot, catalogues).pages;
// A fresh copy per call: several cases mutate the response they reject.
const projection = (locale: (typeof questPublicLocales)[number] = 'ru') => questPublicApiResponse(pages, snapshot, locale);

describe('public quest route and selected projection', () => {
  it.each(['/quests/7/fixture-city-walk', '/be/quests/7/fixture-city-walk', '/uk/quests/7/fixture-city-walk',
    '/pl/quests/7/fixture-city-walk', '/en/quests/7/fixture-city-walk', '/quests/minsk', '/quests/country/belarus'])(
    'recognizes existing public contract %s', (route) => expect(parseQuestPublicRoute(route)).not.toBeNull());
  it.each(['/quests', '/quests/scenario', '/quests/offline', '/en/quests/minsk', '/login', '/garbage', '/quests/7/../secret'])(
    'leaves other routes to their existing owners: %s', (route) => expect(parseQuestPublicRoute(route)).toBeNull());

  it.each(questPublicLocales)('retains the %s published groups and derives only valid navigation categories', (locale) => {
    const raw = projection(locale);
    const route = parseQuestPublicRoute(raw.canonical_path)!;
    const sections = validateQuestPublicProjection(raw, route)!.page.sections;
    expect(sections.map(({ kind }) => kind)).toEqual(['route', 'quest-links', 'back']);
    const hub = sections[1].items[0];
    expect(hub.linkKind).toBe('city-quests');
    const sibling = { ...hub, path: (locale === 'ru' ? '' : '/' + locale) + '/quests/7/other' };
    const nearby = { ...hub, path: '/quests/nearby' };
    const custom = (kind?: string) => validateQuestPublicProjection({ ...raw, page: { ...raw.page, sections: [
      { ...sections[1], kind, items: [sibling, nearby, { ...hub, path: '/travels/place' }] },
    ] } }, route)?.page.sections[0].items.map((item) => item.linkKind);
    expect(custom('quest-links')).toEqual(['city-quest', 'city-quests', undefined]);
    expect(custom('nearby-cities')).toEqual([undefined, 'nearby-city-quest', undefined]);
    expect(custom('travels')).toEqual([undefined, undefined, undefined]);
    expect(custom()).toEqual([undefined, undefined, undefined]);
    expect(custom('mystery')).toBeUndefined();
  });

  it('whitelists only public fields from a matching revisioned response', () => {
    const raw = projection('pl');
    raw.page = { ...raw.page, task: 'PRIVATE', hints: ['PRIVATE'] };
    const result = validateQuestPublicProjection(raw, parseQuestPublicRoute(raw.canonical_path)!);
    expect(result?.page.heading).toBe('Quest pl');
    expect(JSON.stringify(result)).not.toContain('PRIVATE');
    expect(result?.versions.map((entry) => entry.locale)).toEqual(['ru', 'be', 'uk', 'pl', 'en']);
  });

  // The backend publishes [ru] for a quest without translations; requiring two
  // versions turned every RU-only quest page into a 503.
  it('accepts a RU-only quest with its single RU version but no other lone locale', () => {
    const raw = projection();
    const route = parseQuestPublicRoute(raw.canonical_path)!;
    const ruOnly = { ...raw, versions: raw.versions.filter((entry: { locale: string }) => entry.locale === 'ru') };
    expect(validateQuestPublicProjection(ruOnly, route)?.versions.map((entry) => entry.locale)).toEqual(['ru']);
    const plOnly = { ...raw, versions: raw.versions.filter((entry: { locale: string }) => entry.locale === 'pl') };
    expect(validateQuestPublicProjection(plOnly, route)).toBeNull();
  });

  it('rejects wrong locale, wrong identity, unavailable revisions and unsafe links', () => {
    const route = parseQuestPublicRoute('/quests/7/fixture-city-walk')!;
    expect(validateQuestPublicProjection(projection('pl'), route)).toBeNull();
    expect(validateQuestPublicProjection({ ...projection(), canonical_path: '/quests/8/fixture-city-walk' }, route)).toBeNull();
    expect(validateQuestPublicProjection({ ...projection(), state: 'temporary_failure' }, route)).toBeNull();
    expect(validateQuestPublicProjection({ ...projection(), corpus_revision: 'unknown' }, route)).toBeNull();
    const unsafe = projection();
    unsafe.page = { ...unsafe.page, sections: [{ heading: '', paragraphs: [], items: [{ title: 'bad', path: 'javascript:bad()', text: '', facts: '', lang: null }] }] };
    expect(validateQuestPublicProjection(unsafe, route)).toBeNull();
  });

  it.each(questPublicLocales)('keeps published %s prose when a related quest URL has a missing slug', (locale) => {
    const raw = projection(locale);
    const prefix = locale === 'ru' ? '' : `/${locale}`;
    const path = `${prefix}/quests/7/null`;
    const item = { title: 'Related quest', path, text: 'A historic site', facts: '', lang: null };
    raw.page = { ...raw.page, sections: [{ heading: '', paragraphs: [], items: [
      item, { ...item, path: raw.canonical_path },
    ] }] };

    const result = validateQuestPublicProjection(raw, parseQuestPublicRoute(raw.canonical_path)!);
    expect(result?.page.sections[0].items).toEqual([
      { ...item, path: null }, { ...item, path: raw.canonical_path },
    ]);
  });

  // #3321: route facts of #3317 — the backend's exact shape passes, absent is unknown, drift is a 503.
  it('keeps backend trip_facts of a detail and rejects their drift', () => {
    const raw = projection();
    const route = parseQuestPublicRoute(raw.canonical_path)!;
    const facts = raw.trip_facts;
    expect(facts).toEqual({ duration_min: 90, distance_m: 1001, start: { lat: 53.9, lng: 27.5 }, is_free: true });
    expect(validateQuestPublicProjection(raw, route)?.trip_facts).toEqual(facts);
    const unknown = { duration_min: null, distance_m: null, start: null, is_free: false };
    expect(validateQuestPublicProjection({ ...raw, trip_facts: unknown }, route)?.trip_facts).toEqual(unknown);
    expect(validateQuestPublicProjection({ ...raw, trip_facts: null }, route)?.trip_facts).toBeNull();
    const { trip_facts: _served, ...older } = raw;
    expect(validateQuestPublicProjection(older, route)?.trip_facts).toBeNull();
    for (const drift of [
      { ...facts, distance_m: 0 }, { ...facts, duration_min: 1.5 }, { ...facts, is_free: 'yes' },
      { ...facts, start: { lat: 91, lng: 0 } }, { ...facts, start: { lat: 1, lng: 2, alt: 3 } },
      { ...facts, extra: 1 }, { duration_min: 1, distance_m: 1, is_free: true }, [facts],
    ]) expect(validateQuestPublicProjection({ ...raw, trip_facts: drift }, route)).toBeNull();
  });

  it('accepts trip_facts only on a detail', () => {
    const page = pages.find((entry: { kind: string }) => entry.kind === 'city');
    const raw = { ...page, schema_version: 2, state: 'available', publication_id: 'b'.repeat(64), corpus_revision: 'c'.repeat(64),
      versions: [], requested_path: '/quests/7' };
    const route = parseQuestPublicRoute('/quests/7')!;
    expect(validateQuestPublicProjection({ ...raw, trip_facts: null }, route)?.trip_facts).toBeNull();
    expect(validateQuestPublicProjection({ ...raw, trip_facts: { duration_min: 60, distance_m: 900, start: null, is_free: true } }, route)).toBeNull();
  });

  it('requires the live backend to explicitly establish a noncanonical city alias', () => {
    const page = pages.find((entry: { kind: string }) => entry.kind === 'city');
    const raw = { ...page, schema_version: 2, state: 'available', publication_id: 'b'.repeat(64), corpus_revision: 'c'.repeat(64), versions: [] };
    const route = parseQuestPublicRoute('/quests/7')!;
    expect(validateQuestPublicProjection(raw, route)).toBeNull();
    expect(validateQuestPublicProjection({ ...raw, requested_path: '/quests/7' }, route)?.canonical_path).toBe(raw.canonical_path);
  });

  it.each(['city_id', 'quest_slug', 'country_code', 'ru_source_path'])(
    'rejects nested private data injected into the landing %s identity slot', (field) => {
      for (const kind of ['city', 'country']) {
        const page = pages.find((entry: { kind: string }) => entry.kind === kind);
        const raw = { ...page, [field]: { task: 'PRIVATE' }, schema_version: 2, state: 'available',
          publication_id: 'b'.repeat(64), corpus_revision: 'c'.repeat(64), versions: [] };
        expect(validateQuestPublicProjection(raw, parseQuestPublicRoute(page.canonical_path)!)).toBeNull();
      }
    },
  );

  it.each(['https://name:secret@example.test/cover.webp', 'javascript:alert(1)', '//example.test/cover.webp'])(
    'rejects an unsafe public metadata image %s', (image) => {
      const raw = projection();
      raw.page = { ...raw.page, meta: { ...raw.page.meta, image } };
      expect(validateQuestPublicProjection(raw, parseQuestPublicRoute(raw.canonical_path)!)).toBeNull();
    },
  );

  // #5430: a long landing list continues in the next section; the bound equals the backend's `MAX_PAGE_SECTIONS`.
  it('accepts as many sections as the backend publishes and no more', () => {
    const raw = projection(), route = parseQuestPublicRoute(raw.canonical_path)!;
    const withSections = (length: number) => validateQuestPublicProjection({ ...raw, page: { ...raw.page,
      sections: Array.from({ length }, () => ({ heading: '', paragraphs: [], items: [] })) } }, route);
    expect(withSections(256)?.page.sections).toHaveLength(256);
    expect(withSections(257)).toBeNull();
  });

  it('rejects control characters while preserving ordinary prose whitespace', () => {
    const raw = projection(), route = parseQuestPublicRoute(raw.canonical_path)!;
    raw.page = { ...raw.page, lead: 'Line one\nLine two\tmore text' };
    expect(validateQuestPublicProjection(raw, route)).not.toBeNull();
    raw.page = { ...raw.page, lead: 'Unexpected\u000bcontrol' };
    expect(validateQuestPublicProjection(raw, route)).toBeNull();
    const unsafePath = projection();
    unsafePath.page = { ...unsafePath.page, sections: [{ heading: '', paragraphs: [],
      items: [{ title: 'Link', path: '/quests/a\u0000b', text: '', facts: '', lang: null }] }] };
    expect(validateQuestPublicProjection(unsafePath, route)).toBeNull();
  });

  it.each(['publication_id', 'corpus_revision', 'source_revision', 'content_revision'])(
    'rejects an array coerced into the %s revision field', (field) => {
      const raw = projection();
      expect(validateQuestPublicProjection({ ...raw, [field]: ['e'.repeat(64)] },
        parseQuestPublicRoute(raw.canonical_path)!)).toBeNull();
    },
  );
});
