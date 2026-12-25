import { i18n, getFixedTranslator } from '@/i18n';
import { SUPPORTED_LOCALES, LOCALE_REGISTRY } from '@/i18n/config';
import { normalizeContentLocaleSelection } from '@/utils/contentLocaleSelection';
import { contentLocaleLabel } from '@/utils/contentLocaleFilter';
import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel';
import { buildTravelQueryParams } from '@/utils/filterQuery';
import { buildFacetCounts, buildTravelFilterGroups } from '@/components/listTravel/utils/filterGroups';
import { applyCatalogStateToSearchParams } from '@/components/listTravel/utils/catalogUrlQuery';
import { sanitizeCatalogFilter } from '@/components/listTravel/planning/catalogPlanning';
import { TRAVEL_LIST_FILTER_PARAM_KEYS } from '@/utils/travelListPreload';

const rows = [{ id: 'ru', count: 15 }, { id: 'be', count: 2 }, { id: 'uk', count: 0 }, { id: 'pl', count: 1 }, { id: 'en', count: 0 }];

it('filters by exact source locale, combines country/transport and round-trips/removes literal URL values', () => {
  const filter = buildListTravelInitialFilter({ content__locale: ['pl', 'ru', 'bogus'], countries: '1', transports: '2' })!;
  expect(filter.content_locale).toEqual(['ru','pl']);
  expect(buildTravelQueryParams(filter)).toMatchObject({ content_locale: ['ru','pl'], countries: [1], transports: [2], publish: 1, moderation: 1 });
  const url = new URLSearchParams('content__locale=ab&countries=1&transports=2');
  applyCatalogStateToSearchParams(url, { filter, search: '' });
  expect(url.get('content_locale')).toBe('ru,pl');
  expect(url.has('content__locale')).toBe(false);
  applyCatalogStateToSearchParams(url, { filter: {}, search: '' });
  expect(url.has('content_locale')).toBe(false);
  expect(TRAVEL_LIST_FILTER_PARAM_KEYS).toContain('content_locale');
  expect(sanitizeCatalogFilter({ content_locale: ['ru','pl','ru','invalid'] }).content_locale).toEqual(['ru','pl']);
});

it('requires all five authoritative facet rows and treats unknown language/invalid codes as Any, not Russian', () => {
  expect(normalizeContentLocaleSelection(['de', null, 'RU'])).toEqual([]);
  expect(contentLocaleLabel(null)).toBeUndefined();
  expect(contentLocaleLabel('unknown')).toBeUndefined();
  const get = (input: unknown[], selected?: string[]) => buildTravelFilterGroups({ facetCounts: buildFacetCounts({ content_locale: input }), showContentLocaleFilter: true, facetCountsCurrent: true, selectedFilters: selected ? { content_locale: selected } : {} }).find(group => group.key === 'content_locale');
  expect(get(rows.slice(0, 3))).toBeUndefined();
  expect(get([...rows.slice(0,4), { id: 'en', count: null }])).toBeUndefined();
  expect(get(rows)?.title).toBe('Язык материала: любой');
  expect(get(rows, ['pl'])?.title).toBe('Язык материала');
  expect(get(rows)?.options.map(option => [option.id, option.count])).toEqual(rows.filter(row => row.count > 0).map(row => [row.id, row.count]));
});

it('shows only languages with actual positive counts, keeping an active zero selection removable', () => {
  const authoritative = (counts: Record<string, number>, selected: string[] = [], current = true, pending = false) =>
    buildTravelFilterGroups({
      facetCounts: buildFacetCounts({ content_locale: SUPPORTED_LOCALES.map(id => ({ id, count: counts[id] ?? 0 })) }),
      selectedFilters: { content_locale: selected }, showContentLocaleFilter: true,
      facetCountsCurrent: current, facetCountsPending: pending,
    }).find(group => group.key === 'content_locale');
  const ids = (group: ReturnType<typeof authoritative>) => group?.options.map(option => [option.id, option.count]);
  expect(ids(authoritative({ ru: 455 }))).toEqual([['ru', 455]]);
  expect(ids(authoritative({ pl: 9, en: 3 }))).toEqual([['pl', 9], ['en', 3]]);
  expect(ids(authoritative({ ru: 455 }, ['uk']))).toEqual([['ru', 455], ['uk', 0]]);
  expect(ids(authoritative({}))).toEqual([]);
  expect(ids(authoritative({}, ['en']))).toEqual([['en', 0]]);
  expect(ids(authoritative({ ru: 455 }, ['uk'], false))).toEqual([['uk', undefined]]);
  expect(ids(authoritative({ ru: 455 }, [], false))).toEqual([]);
  expect(ids(authoritative({ ru: 455 }, [], false, true))).toEqual([]);
});

it('does not make incomplete or malformed locale counts selectable, but preserves an active chip for clearing', () => {
  const get = (input: unknown[], selected: string[] = []) => buildTravelFilterGroups({
    facetCounts: buildFacetCounts({ content_locale: input }), showContentLocaleFilter: true,
    selectedFilters: { content_locale: selected }, facetCountsCurrent: true,
  }).find(group => group.key === 'content_locale');
  expect(get(rows.slice(0, 3))).toBeUndefined();
  expect(get([...rows, {id:'ru',count:10}])).toBeUndefined();
  expect(get(rows.slice(0, 3), ['be'])?.options).toEqual([{id:'be',name:contentLocaleLabel('be'),count:undefined,countIsCurrent:false}]);
  expect(get(rows.slice(0, 3), ['de'])).toBeUndefined();
});

it('resolves all five source language labels in every interface language, without Russian fallback for unknown', async () => {
  const prior = i18n.language;
  try {
    for (const locale of SUPPORTED_LOCALES) {
      await i18n.changeLanguage(locale);
      const translate = getFixedTranslator(locale);
      for (const source of SUPPORTED_LOCALES) {
        expect(contentLocaleLabel(source)).toBe(translate(`common:${LOCALE_REGISTRY[source].displayNameKey}`));
      }
      expect(contentLocaleLabel('RU')).toBeUndefined();
      expect(contentLocaleLabel(null)).toBeUndefined();
    }
  } finally { await i18n.changeLanguage(prior); }
});
