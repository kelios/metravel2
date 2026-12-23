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
  expect(get(rows)?.options.map(option => [option.id, option.count])).toEqual(rows.map(row => [row.id, row.count]));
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
