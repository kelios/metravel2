const path = require('node:path');
const { projectQuestWeb } = require('@/scripts/lib/questWebProjection');
const { STREAM_LIMITS } = require('@/scripts/lib/questWebProjectionOutput');
const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin');
import { questPrivateSnapshot } from '../fixtures/questPublicProjection';

const catalogs = loadSsgCatalogs(path.resolve(__dirname, '../..')).catalogs;
const QUESTS = 620;
const CITIES = 310;

type Page = { kind: string; locale: string; canonical_path: string; quest_slug?: string;
  page: { sections: { heading: string; paragraphs: string[]; items: { path: string | null }[] }[] } };

/** Own words per quest: copies of one story would fail the cohort's own-text floor. */
function story(seed: number) {
  let state = seed;
  return Array.from({ length: 5 }, () => Array.from({ length: 18 }, () => Array.from({ length: 8 }, () => {
    state = (state * 48271) % 2147483647;
    return String.fromCharCode(97 + state % 26);
  }).join('')).join(' ') + '.').join(' ');
}

/** RU-only catalog of one country: the size, not the languages, is under test. */
function largeCatalog() {
  const source = questPrivateSnapshot();
  const quest = source.catalog[0], record = source.source_snapshot.quests[0];
  const bundle = source.bundles.ru['7/fixture-city-walk'];
  const catalog: unknown[] = [], quests: unknown[] = [];
  const bundles: Record<string, unknown> = {};
  for (let index = 0; index < QUESTS; index += 1) {
    const cityId = 1000 + index % CITIES, slug = `town${cityId}-walk-${index}`, id = index + 1;
    const cityName = `Город ${cityId}`, title = `Прогулка ${index}`;
    catalog.push({ ...quest, id, quest_id: slug, city_id: String(cityId), city_name: cityName, city_name_canonical: cityName, title });
    quests.push({ ...record, quest_pk: id, city_id: cityId, quest_slug: slug, locales: { ru: record.locales.ru } });
    bundles[`${cityId}/${slug}`] = { ...bundle, id, quest_id: slug, title, city: { ...bundle.city, id: cityId, name: cityName, name_canonical: cityName },
      steps: bundle.steps.slice(0, 5).map((step, position) => ({ ...step, title: `Место ${index}-${position}`, story: story(7919 + index * 97 + position * 700001) })) };
  }
  return { header: { ...source, catalog, source_snapshot: { ...source.source_snapshot, quests } },
    // One parse per read, as the CLI reads a private bundle.
    bundles: (locale: string) => {
      const lazy = {};
      if (locale !== 'ru') return lazy;
      for (const [key, value] of Object.entries(bundles)) {
        Object.defineProperty(lazy, key, { enumerable: true, get: () => JSON.parse(JSON.stringify(value)) });
      }
      return lazy;
    } };
}

describe('a catalog of any number of quests (#5294)', () => {
  const pages: Page[] = [];
  const discovery = projectQuestWeb(largeCatalog(), catalogs, (page: Page) => pages.push(page));

  it('publishes every quest past the former bound of 500 without cutting the catalog', () => {
    expect(pages.filter((page) => page.kind === 'detail')).toHaveLength(QUESTS);
    expect(pages.filter((page) => page.kind === 'city')).toHaveLength(CITIES);
    expect(discovery.catalog).toHaveLength(QUESTS);
    expect(discovery.cities).toHaveLength(CITIES);
  });

  it('continues a long landing list in the next section, within the 256 items the backend accepts', () => {
    const country = pages.find((page) => page.kind === 'country')!;
    const links = country.page.sections.flatMap((part) => part.items).map((entry) => entry.path);
    expect(Math.max(...country.page.sections.map((part) => part.items.length))).toBe(200);
    expect(new Set(links.filter((link) => /^\/quests\/\d+\/town\d+-walk-\d+$/.test(String(link)))).size).toBe(QUESTS);
    const start = country.page.sections.findIndex((part) => part.heading === 'Города с квестами');
    const [first, second] = country.page.sections.slice(start, start + 2);
    expect(first.items).toHaveLength(200);
    expect([second.heading, second.paragraphs, second.items.length]).toEqual(['', [], CITIES - 200]);
  });

  it('keeps the output fuses equal to quests/services/web_projection_output.py of the worker', () => {
    expect(STREAM_LIMITS).toEqual({ locale: 134_217_728, discovery: 33_554_432, pages: 65_536 });
  });
});
