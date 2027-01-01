const path = require('node:path');
const { assertDistinctCityLandingMeta, assertPublicPageWithinBound, buildQuestWebProjection, projectQuestWeb, MAX_PUBLIC_PAGE_BYTES, publicPageText } = require('@/scripts/lib/questWebProjection');
const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin');
const { scoreQuestPageLevel } = require('@/scripts/lib/questPageDepth');
const { buildQuestCityLandingMeta } = require('@/utils/questSeo');
import { questPrivateSnapshot, questPublicLocales } from '../fixtures/questPublicProjection';

const catalogs = loadSsgCatalogs(path.resolve(__dirname, '../..')).catalogs;

describe('immutable public quest projection', () => {
  it('publishes five detail locales plus RU landings without any private gameplay fields', () => {
    const source = questPrivateSnapshot();
    const result = buildQuestWebProjection(source, catalogs);
    expect(result.pages.filter((page: { kind: string }) => page.kind === 'detail').map((page: { locale: string }) => page.locale)).toEqual(questPublicLocales);
    expect(result.pages.filter((page: { kind: string }) => page.kind !== 'detail').map((page: { locale: string }) => page.locale)).toEqual(['ru', 'ru']);
    const serialized = JSON.stringify(result);
    for (const field of ['"task"', '"hint"', '"answer_pattern"', '"progress"', 'секретная последовательность', source.bundles.ru['7/fixture-city-walk'].steps[0].task]) {
      expect(serialized).not.toContain(field);
    }
    expect(result.pages.find((page: { kind: string }) => page.kind === 'country').quality.indexable).toBe(false);
  });

  it('reuses only short sibling titles within the exact published locale without skipping full detail reads (#5428)', () => {
    const source = questPrivateSnapshot();
    const baseKey = '7/fixture-city-walk';
    const names = ['Альфа', 'Бета', 'Гамма', 'Дельта', 'Эпсилон'];
    const longTitle = 'x'.repeat(1025);
    for (const [index, title] of names.entries()) {
      const slug = `fixture-sibling-${index}`, key = `7/${slug}`;
      source.catalog.push({ ...source.catalog[0], id: 100 + index, quest_id: slug, title });
      const receipt = JSON.parse(JSON.stringify(source.source_snapshot.quests[0]));
      receipt.quest_pk = 100 + index; receipt.quest_slug = slug;
      if (index === 0) receipt.locales.pl.published = false;
      if (index === 1) receipt.locales.pl.complete = false;
      source.source_snapshot.quests.push(receipt);
      for (const locale of questPublicLocales) {
        const bundle = JSON.parse(JSON.stringify(source.bundles[locale][baseKey]));
        bundle.id = 100 + index; bundle.quest_id = slug;
        bundle.title = locale === 'ru' ? title : locale === 'en' && index === 4 ? longTitle : `${locale} title ${index}`;
        bundle.steps.forEach((step: { story: string }) => {
          step.story = step.story.replace(/[a-z]/g, (letter) => String.fromCharCode(97 + (letter.charCodeAt(0) - 97 + index + 1) % 26));
        });
        (source.bundles[locale] as Record<string, unknown>)[key] = bundle;
      }
    }
    const expected = buildQuestWebProjection(source, catalogs);
    const reads = new Map<string, number>(), pages: unknown[] = [];
    const discovery = projectQuestWeb({ header: source, bundles: (locale: typeof questPublicLocales[number]) => {
      const bundles = {};
      for (const [key, bundle] of Object.entries(source.bundles[locale])) {
        Object.defineProperty(bundles, key, { enumerable: true, get: () => {
          const countKey = `${locale}:${key}`;
          reads.set(countKey, (reads.get(countKey) ?? 0) + 1);
          return JSON.parse(JSON.stringify(bundle));
        } });
      }
      return bundles;
    } }, catalogs, (page: unknown) => pages.push(page));
    expect({ schema_version: 2, pages, discovery }).toEqual(expected);
    for (const locale of ['be', 'uk', 'pl', 'en'] as const) {
      for (const key of Object.keys(source.bundles[locale])) {
        const count = reads.get(`${locale}:${key}`) ?? 0;
        if (locale === 'pl' && ['7/fixture-sibling-0', '7/fixture-sibling-1'].includes(key)) expect(count).toBe(0);
        else if (locale === 'en' && key === '7/fixture-sibling-4') expect(count).toBeGreaterThan(2); // over-budget titles retain old reads
        else expect(count).toBe(key === baseKey ? 1 : 2); // warmed sibling still gets its own full detail read
      }
    }
    // #5430: a city landing parses the bundles its model shows, not every quest of the city.
    expect(Object.keys(source.bundles.ru).map((key) => reads.get(`ru:${key}`)).sort()).toEqual([1, 1, 1, 2, 2, 2]);
    const links = (locale: string) => expected.pages.find((entry: { kind: string; locale: string; quest_slug: string }) =>
      entry.kind === 'detail' && entry.locale === locale && entry.quest_slug === 'fixture-city-walk').page.sections.find((part: { kind: string }) => part.kind === 'quest-links').items.slice(1);
    expect(links('pl').map((entry: { title: string; lang: string | null }) => [entry.title, entry.lang])).toEqual([
      ['Альфа', 'ru'], ['Бета', 'ru'], ['pl title 2', null], ['pl title 3', null], ['pl title 4', null],
    ]);
    expect(links('en').map((entry: { title: string }) => entry.title)).toEqual(['en title 0', 'en title 1', 'en title 2', 'en title 3', longTitle]);
  });

  // #4364: город без названия на локали приходит по-русски и давал title
  // «Хельсинки — Helsinki Quest: …» на английской и польской странице.
  it('keeps an untranslated Cyrillic city name out of a Latin-script title and snippet, but keeps a translated one', () => {
    const source = questPrivateSnapshot();
    const details = () => buildQuestWebProjection(source, catalogs).pages
      .filter((page: { kind: string }) => page.kind === 'detail') as Array<{ locale: string; page: { meta: { title: string; description: string } } }>;
    for (const page of details().filter((entry) => entry.locale !== 'ru')) {
      expect(page.page.meta.title).not.toMatch(/[\u0400-\u04FF]/u);
      expect(page.page.meta.description).not.toMatch(/^Город/u);
    }
    expect(details().find((page) => page.locale === 'ru')!.page.meta.title).toContain('Квест по городу');

    source.bundles.en['7/fixture-city-walk'].city = { ...source.bundles.en['7/fixture-city-walk'].city, name: 'Minsk' };
    expect(details().find((page) => page.locale === 'en')!.page.meta.title).toMatch(/^Minsk — Quest en/u);
  });

  it.each(questPublicLocales)('measures the %s detail prose with the shared cohort contract', (locale) => {
    const source = questPrivateSnapshot();
    const page = buildQuestWebProjection(source, catalogs).pages.find((entry: { kind: string; locale: string }) => entry.kind === 'detail' && entry.locale === locale);
    const text = publicPageText(page.page);
    expect(page.quality.word_count).toBe(scoreQuestPageLevel([{ path: page.canonical_path, kind: 'quest-detail', text }])[0].words);
    expect(page.source_revision).toBe(source.source_snapshot.quests[0].source_revision);
  });

  it.each([
    { tags: ['ticket-required'], role: 'required', hours: 'Вт–вс. Пн выходной.', partial: false, remind: true },
    { tags: ['ticket-required'], role: 'optional', hours: 'Вт–вс. Пн выходной.', remind: false },
    { tags: [], role: 'required', hours: 'Задание выполняется с тротуара.', remind: false },
    { tags: [], role: 'required', hours: '', remind: false },
    { tags: ['ticket-required'], role: 'required', hours: '  ', remind: false },
    { tags: ['ticket-required'], role: 'required', hours: 'Вт–вс.', partial: true, remind: false },
  ])('matches detail facts and search copy across locales (#3916) %j', ({ tags, role, hours, partial, remind }) => {
    const source = questPrivateSnapshot();
    Object.assign(source.catalog[0], { tags });
    for (const locale of questPublicLocales) {
      const steps = source.bundles[locale]['7/fixture-city-walk'].steps;
      steps[0].point_role = role;
      Object.assign(steps[0].poi_info, { is_museum: true, opening_hours: hours });
      if (partial) steps[1].point_role = '';
    }
    const details = buildQuestWebProjection(source, catalogs).pages.filter((row: { kind: string }) => row.kind === 'detail');
    expect(details).toHaveLength(5);
    for (const { page, locale } of details) {
      const catalog = catalogs.get(locale);
      expect(page.meta.description).toContain(catalog.get(remind ? 'seo:utils.questSeo.selfGuidedHours' : 'seo:utils.questSeo.selfGuided'));
      expect(page.facts).toContain(catalog.get(remind ? 'seoSsg:questDetail.factFormatHours' : 'seoSsg:questDetail.factFormat'));
      expect(page.lead).toBe(page.meta.description);
      expect([...page.facts, page.lead].join(' ')).not.toMatch(/в любой день|у любы дзень|будь-якого дня|dowolny dzień|any day|Пн выходной/iu);
    }
  });

  // #3356: `touristType` of the quest node follows the way the route is travelled.
  // The catalogue row's enabled tags decide; both stored shapes of Quest.tags are read.
  it.each([
    ['a list with the bike tag', ['history', 'bike'], true],
    ['an admin-edited map with the bike tag on', { bike: true, loop: true }, true],
    ['the manual velo synonym', ['velo'], true],
    ['a map with the bike tag switched off', { bike: false, citywalk: true }, false],
    ['no tags at all', undefined, false],
  ])('names a cycling route in every locale for %s and a walking route otherwise', (_label, tags, cycling) => {
    const source = questPrivateSnapshot();
    Object.assign(source.catalog[0], tags === undefined ? {} : { tags });
    const details = buildQuestWebProjection(source, catalogs).pages.filter((page: { kind: string }) => page.kind === 'detail');
    expect(details.map((page: { locale: string; page: { meta: { tourist_type: string } } }) => [page.locale, page.page.meta.tourist_type])).toEqual(
      questPublicLocales.map((locale) => [locale, catalogs.get(locale).get(`seoSsg:questDetail.${cycling ? 'touristTypeBike' : 'touristType'}`)]));
    const walking = new Set(questPublicLocales.map((locale) => catalogs.get(locale).get('seoSsg:questDetail.touristType')));
    const cyclingNames = questPublicLocales.map((locale) => catalogs.get(locale).get('seoSsg:questDetail.touristTypeBike'));
    expect(cyclingNames.every((name: string) => name && !walking.has(name))).toBe(true);
  });

  it('rejects an incomplete snapshot rather than withdrawing translations or classifying missing bodies as thin', () => {
    const source = questPrivateSnapshot();
    delete source.bundles.pl['7/fixture-city-walk'];
    expect(() => buildQuestWebProjection(source, catalogs)).toThrow('Missing exact-locale');
    const mismatched = questPrivateSnapshot();
    mismatched.bundles.pl['7/fixture-city-walk'].content_locale = 'ru';
    expect(() => buildQuestWebProjection(mismatched, catalogs)).toThrow('fell back');
    const duplicate = questPrivateSnapshot();
    duplicate.catalog.push(duplicate.catalog[0]);
    expect(() => buildQuestWebProjection(duplicate, catalogs)).toThrow('Duplicate');
  });

  it('fails closed if final public text copies an authored task', () => {
    const source = questPrivateSnapshot();
    source.bundles.ru['7/fixture-city-walk'].intro.story = source.bundles.ru['7/fixture-city-walk'].steps[0].task;
    expect(() => buildQuestWebProjection(source, catalogs)).toThrow('spoiler');
  });

  it('updates a landing source identity when its selected quest source changes', () => {
    const source = questPrivateSnapshot();
    const first = buildQuestWebProjection(source, catalogs).pages;
    source.source_snapshot.quests[0].source_revision = 'f'.repeat(64);
    const second = buildQuestWebProjection(source, catalogs).pages;
    for (const kind of ['city', 'country']) {
      expect(second.find((page: { kind: string }) => page.kind === kind).source_revision)
        .not.toBe(first.find((page: { kind: string }) => page.kind === kind).source_revision);
    }
  });

  it('publishes only bounded selected travel graph metadata without private bundle fields', () => {
    const source = { ...questPrivateSnapshot(), travel_links: Array.from({ length: 9 }, (_, index) => ({
      id: index + 1, name: `Travel ${index + 1}`, slug: `travel-${index + 1}`,
      cityName: 'Город', countryName: 'Беларусь', countryCode: 'by',
    })) };
    const result = buildQuestWebProjection(source, catalogs);
    const selected = result.discovery.travel_graph['1'];
    expect(selected.quests).toHaveLength(1);
    expect(selected.quests[0].quest.quest_id).toBe(source.catalog[0].quest_id);
    expect(selected.quests[0].distance_km).toBeNull();
    expect(selected.related).toHaveLength(6);
    expect(selected.related.map((travel: { path: string }) => travel.path)).not.toContain('/travels/travel-1');
    expect(JSON.stringify(result.discovery.travel_graph)).not.toContain('answer_pattern');
    expect(JSON.stringify(result.discovery.travel_graph)).not.toContain(source.bundles.ru['7/fixture-city-walk'].steps[0].task);
  });
  it('links the country, lists a city in title order and picks travels by their first point (#2817)', () => {
    const source = questPrivateSnapshot();
    const base = source.catalog[0], ruBundle = source.bundles.ru['7/fixture-city-walk'];
    const addQuest = (questId: string, cityId: string, title: string) => {
      // Другой город — другое имя: два разных города одной страны с одним именем
      // отклоняет guard уникальности head посадочных (#3236).
      const cityName = cityId === '7' ? base.city_name : 'Другой город';
      source.catalog.push({ ...base, id: source.catalog.length + 100, quest_id: questId, city_id: cityId, title,
        city_name: cityName, city_name_canonical: cityName,
        lat: cityId === '7' ? base.lat : 52.1, lng: cityId === '7' ? base.lng : 23.7 });
      source.source_snapshot.quests.push({ ...source.source_snapshot.quests[0], quest_pk: source.catalog.length + 100,
        city_id: Number(cityId), quest_slug: questId, locales: { ru: source.source_snapshot.quests[0].locales.ru } });
      // Own prose per quest: copies of one story would fail the cohort's own-text floor.
      const shift = source.catalog.length;
      const steps = ruBundle.steps.map((step) => ({ ...step, story: step.story.replace(/[a-z]/g,
        (letter) => String.fromCharCode(97 + (letter.charCodeAt(0) - 97 + shift) % 26)) }));
      (source.bundles.ru as Record<string, unknown>)[`${cityId}/${questId}`] = { ...ruBundle, quest_id: questId, title, steps };
    };
    addQuest('alpha-walk', '7', 'Альфа: прогулка');
    addQuest('other-city', '8', 'Квест в другом городе');
    source.travel_links = [
      { id: 1, name: 'Road trip', slug: 'road-trip', cityName: 'Далеко', countryName: 'Беларусь', countryCode: 'by',
        travelAddress: [{ coord: '55.0,30.0' }, { coord: '53.9,27.5' }] },
      { id: 2, name: 'Local walk', slug: 'local-walk', cityName: 'Далеко', countryName: 'Беларусь', countryCode: 'by',
        travelAddress: [{ coord: '53.9,27.5' }] },
    ] as never;
    const pages = buildQuestWebProjection(source, catalogs).pages;
    const links = (page: { page: { sections: { items: { path: string | null }[] }[] } }) =>
      page.page.sections.flatMap((part) => part.items).map((entry) => entry.path).filter(Boolean);
    const cityPage = pages.find((page: { canonical_path: string }) => page.canonical_path === '/quests/alpha');
    const city = links(cityPage);
    expect(city).toContain('/quests/country/belarus');
    // #3522: the hub opens with the choice by age and length; the city list keeps title order.
    const cityList = cityPage.page.sections.find((part: { heading: string }) => part.heading.startsWith('Квесты города:'));
    expect(cityList.items.map((entry: { path: string }) => entry.path)).toEqual(['/quests/7/alpha-walk', '/quests/7/fixture-city-walk']);
    expect(city.filter((path: string) => path.startsWith('/travels/'))).toEqual(['/travels/local-walk']);
    const detail = links(pages.find((page: { kind: string; locale: string; canonical_path: string }) =>
      page.kind === 'detail' && page.locale === 'ru' && page.canonical_path === '/quests/7/fixture-city-walk'));
    expect(detail).toContain('/quests/7/alpha-walk');
    expect(detail.filter((path: string) => path.startsWith('/travels/'))).toEqual(['/travels/local-walk']);
  });

  // #3522: хаб города открывается выбором квеста по возрасту и длине — в серверном
  // HTML строки-ответы всех квестов и статья-маршрут, если её slug опубликован.
  describe('city hub choice by age and length (#3522)', () => {
    type Section = { heading: string; items: { title: string; path: string | null; facts: string }[] };
    const cityPage = (source: ReturnType<typeof questPrivateSnapshot>) => buildQuestWebProjection(source, catalogs).pages
      .find((page: { kind: string }) => page.kind === 'city') as { canonical_path: string; page: { sections: Section[] } };
    const withSecondQuest = (alias: string) => {
      const source = questPrivateSnapshot();
      const base = source.catalog[0], ruBundle = source.bundles.ru['7/fixture-city-walk'];
      Object.assign(base, { city_alias: alias });
      source.catalog.push({ ...base, id: 118, quest_id: `${alias}-kids`, title: 'Детский квест', duration_min: 50, points: 6,
        tags: { kids: true, 'age-8-10': true } } as never);
      source.source_snapshot.quests.push({ ...source.source_snapshot.quests[0], quest_pk: 118, quest_slug: `${alias}-kids`,
        locales: { ru: source.source_snapshot.quests[0].locales.ru } } as never);
      const steps = ruBundle.steps.map((step) => ({ ...step, story: step.story.replace(/[a-z]/g,
        (letter) => String.fromCharCode(97 + (letter.charCodeAt(0) - 97 + 3) % 26)) }));
      (source.bundles.ru as Record<string, unknown>)[`7/${alias}-kids`] = { ...ruBundle, quest_id: `${alias}-kids`, title: 'Детский квест', steps };
      return source;
    };

    it('a city with one quest opens with one line «age, time» linking the start', () => {
      const [first] = cityPage(questPrivateSnapshot()).page.sections;
      expect(first.heading).toBe('Кому подойдёт квест: Город');
      expect(first.items).toEqual([{ title: 'Квест по городу', path: '/quests/7/fixture-city-walk', text: '',
        facts: '1 ч 30 мин · 10 точек', lang: null }]);
    });

    it('several quests: the youngest age first, then the route article of the city when it is published', () => {
      const source = withSecondQuest('gomel');
      source.travel_links = [{ id: 658, name: 'Гомель: что посмотреть за один день', slug: 'gomel-chto-posmotret-za-odin-den',
        cityName: 'Гомель', countryName: 'Беларусь', countryCode: 'by', travelAddress: [] }] as never;
      const page = cityPage(source);
      expect(page.canonical_path).toBe('/quests/gomel');
      const [first] = page.page.sections;
      expect(first.heading).toBe('Квест по возрасту и времени: Город');
      expect(first.items.map((entry) => [entry.title, entry.path, entry.facts])).toEqual([
        ['Детский квест', '/quests/7/gomel-kids', '8-10 лет · 50 мин · 6 точек'],
        ['Квест по городу', '/quests/7/fixture-city-walk', 'Возраст не указан · 1 ч 30 мин · 10 точек'],
        ['Гомель: что посмотреть за один день', '/travels/gomel-chto-posmotret-za-odin-den', 'Что ещё посмотреть в городе'],
      ]);
    });

    it('a renamed route article keeps its link under the current slug of the snapshot', () => {
      const source = withSecondQuest('gomel');
      source.travel_links = [{ id: 658, name: 'Гомель за один день', slug: 'gomel-za-odin-den',
        cityName: 'Гомель', countryName: 'Беларусь', countryCode: 'by', travelAddress: [] }] as never;
      expect(cityPage(source).page.sections[0].items.at(-1)).toMatchObject({
        title: 'Гомель за один день', path: '/travels/gomel-za-odin-den' });
    });

    it('no article link when the city has none or its article is not among the published travels', () => {
      const unpublished = withSecondQuest('gomel');
      expect(cityPage(unpublished).page.sections[0].items.map((entry) => entry.path))
        .toEqual(['/quests/7/gomel-kids', '/quests/7/fixture-city-walk']);
      const noArticle = withSecondQuest('baranovichi');
      noArticle.travel_links = [{ id: 147, name: 'Барановичи, Коссово и Ружаны: маршрут на 2 дня',
        slug: 'baranovichi-kossovo-i-ruzhany-marshrut-na-2-dnia', cityName: 'Барановичи', countryName: 'Беларусь',
        countryCode: 'by', travelAddress: [] }] as never;
      expect(cityPage(noArticle).page.sections[0].items.every((entry) => entry.path?.startsWith('/quests/'))).toBe(true);
    });

    it('the route article stands once on the page; the travels section keeps the other city articles', () => {
      const source = withSecondQuest('gomel');
      const local = { cityName: 'Город', countryName: 'Беларусь', countryCode: 'by', travelAddress: [{ coord: '53.9,27.5' }] };
      source.travel_links = [
        { id: 658, name: 'Гомель: что посмотреть за один день', slug: 'gomel-chto-posmotret-za-odin-den', ...local },
        { id: 2, name: 'Прогулка по городу', slug: 'local-walk', ...local },
      ] as never;
      const sections = cityPage(source).page.sections;
      const paths = sections.flatMap((part) => part.items).map((entry) => entry.path);
      expect(paths.filter((entry) => entry === '/travels/gomel-chto-posmotret-za-odin-den')).toHaveLength(1);
      expect(sections[0].items.at(-1)?.path).toBe('/travels/gomel-chto-posmotret-za-odin-den');
      expect(sections.find((part) => part.heading.startsWith('Путешествия:'))?.items.map((entry) => entry.path))
        .toEqual(['/travels/local-walk']);
    });
  });

  // #3259: страна — хаб ссылок. В её странице (её рисует сырой HTML) есть
  // каждый город, каждый квест и каждая статья страны; robots решает одно
  // правило `questCountryHubIndexVerdict`, а не прозовые пороги сами по себе.
  it.each([{ questCount: 4, indexable: false }, { questCount: 5, indexable: true }])(
    'publishes all country hub links and indexes $questCount quests by fill ($indexable)', ({ questCount, indexable }) => {
    const source = questPrivateSnapshot();
    const base = source.catalog[0];
    source.catalog.push({ ...base, id: 300, quest_id: 'second-city-walk', city_id: '8', title: 'Квест второго города',
      city_name: 'Второй город', city_name_canonical: 'Второй город', lat: 52.1, lng: 23.7 });
    source.source_snapshot.quests.push({ ...source.source_snapshot.quests[0], quest_pk: 300, city_id: 8,
      quest_slug: 'second-city-walk', locales: { ru: source.source_snapshot.quests[0].locales.ru } });
    const ruBundle = source.bundles.ru['7/fixture-city-walk'];
    // Своя проза: копия истории не прошла бы порог собственного текста когорты.
    const steps = ruBundle.steps.map((step) => ({ ...step, story: step.story.replace(/[a-z]/g,
      (letter) => String.fromCharCode(97 + (letter.charCodeAt(0) - 97 + 7) % 26)) }));
    (source.bundles.ru as Record<string, unknown>)['8/second-city-walk'] = {
      ...ruBundle, quest_id: 'second-city-walk', title: 'Квест второго города', steps };
    for (let index = 2; index < questCount; index += 1) {
      const questId = `fixture-route-${index}`;
      source.catalog.push({ ...base, id: 300 + index, quest_id: questId, title: `Ещё один маршрут ${index}` });
      source.source_snapshot.quests.push({ ...source.source_snapshot.quests[0], quest_pk: 300 + index,
        quest_slug: questId, locales: { ru: source.source_snapshot.quests[0].locales.ru } });
      const ownSteps = ruBundle.steps.map((step) => ({ ...step, story: step.story.replace(/[a-z]/g,
        (letter) => String.fromCharCode(97 + (letter.charCodeAt(0) - 97 + index) % 26)) }));
      (source.bundles.ru as Record<string, unknown>)[`7/${questId}`] = { ...ruBundle, quest_id: questId, steps: ownSteps };
    }
    const article = (id: number, countryCode: string, countryName = 'Беларусь') => ({ id, name: `Статья ${id}`,
      slug: `article-${id}`, cityName: '', countryName, countryCode, travelAddress: [] });
    source.travel_links = [
      ...Array.from({ length: 205 }, (_, index) => article(index + 1, 'BY')),
      article(900, 'BY, PL'),
      article(901, 'PL', 'Польша'),
      article(902, '', 'Беларусь'),
    ] as never;

    const country = buildQuestWebProjection(source, catalogs).pages.find((page: { kind: string }) => page.kind === 'country');
    const sections = country.page.sections as { heading: string; items: { path: string | null }[] }[];
    const paths = sections.flatMap((part) => part.items).map((entry) => entry.path);
    expect(paths).toEqual(expect.arrayContaining(['/quests/fixture', '/quests/second-city',
      '/quests/7/fixture-city-walk', '/quests/8/second-city-walk']));
    const articles = paths.filter((path) => path?.startsWith('/travels/'));
    expect(articles).toHaveLength(207);
    expect(articles).toEqual(expect.arrayContaining(['/travels/article-900', '/travels/article-902']));
    expect(articles).not.toContain('/travels/article-901');
    expect(sections.every((part) => part.items.length <= 256)).toBe(true);
    expect(paths.filter((path) => /^\/quests\/\d+\//.test(path || ''))).toHaveLength(questCount);
    // Country prose stays below the detail/city floor; only hub fill decides robots.
    expect(country.quality.word_count).toBeLessThan(300);
    expect(country.quality.indexable).toBe(indexable);
  });

  // #3236: head посадочной города собран из его мест, квестов и соседей, а не
  // из одного шаблона на все города; формулу «что посмотреть» держат статьи.
  it('builds the city landing head from the shared landing builder', () => {
    const city = buildQuestWebProjection(questPrivateSnapshot(), catalogs).pages.find((page: { kind: string }) => page.kind === 'city');
    expect(city.page.meta.title).toBe('Город: городские квесты-прогулки с заданиями | MeTravel');
    expect(city.page.meta.description).toBe('Выберите маршрут с заданиями по городу «Город». Проходите квест самостоятельно, в своём темпе. Начать можно бесплатно. Смотрите время и точки на карте.');
  });

  it('uses the walking city lead unless a quest in the city is cycled (#3375)', () => {
    const leadOf = (page: { page: { meta: { city_name: string }; lead: string } }, key: string) =>
      String(catalogs.get('ru').get(key)).replaceAll('{{value1}}', page.page.meta.city_name);
    const walking = buildQuestWebProjection(questPrivateSnapshot(), catalogs).pages.find((page: { kind: string }) => page.kind === 'city');
    expect(walking.page.lead).toBe('Это самостоятельная прогулка по городу, а не квест-комната. Выберите маршрут по времени и возрасту. Начать можно бесплатно; в карточке квеста видно, что доступно гостю.');
    const source = questPrivateSnapshot();
    Object.assign(source.catalog[0], { tags: ['bike'] });
    const cycling = buildQuestWebProjection(source, catalogs).pages.find((page: { kind: string }) => page.kind === 'city');
    expect(cycling.page.lead).toBe(leadOf(cycling, 'seoSsg:questCity.leadWithBike'));
    expect(cycling.page.lead).not.toBe(walking.page.lead);
  });

  it('tells two same-named cities of different countries apart by country (#3236)', () => {
    const source = questPrivateSnapshot();
    const base = source.catalog[0], ruBundle = source.bundles.ru['7/fixture-city-walk'];
    source.catalog.push({ ...base, id: 200, quest_id: 'polish-walk', city_id: '9', country_code: 'PL', country_name: 'Польша',
      title: 'Квест по городу', lat: 50.06, lng: 19.94 });
    source.source_snapshot.quests.push({ ...source.source_snapshot.quests[0], quest_pk: 200, city_id: 9, quest_slug: 'polish-walk',
      locales: { ru: source.source_snapshot.quests[0].locales.ru } });
    const steps = ruBundle.steps.map((step) => ({ ...step, story: step.story.replace(/[a-z]/g,
      (letter) => String.fromCharCode(97 + (letter.charCodeAt(0) - 97 + 7) % 26)) }));
    (source.bundles.ru as Record<string, unknown>)['9/polish-walk'] = { ...ruBundle, quest_id: 'polish-walk', steps };

    const cities = buildQuestWebProjection(source, catalogs).pages.filter((page: { kind: string }) => page.kind === 'city');
    expect(cities).toHaveLength(2);
    const metas = cities.map((page: { page: { meta: { title: string; description: string } } }) => page.page.meta);
    expect(metas.map(({ title, description }: { title: string; description: string }) => ({ title, description }))).toEqual(
      expect.arrayContaining([
        {
          title: 'Город, Беларусь: городские квесты-прогулки с заданиями',
          description: 'Выберите маршрут с заданиями по городу «Город» (Беларусь). Проходите квест самостоятельно, в своём темпе. Начать можно бесплатно.',
        },
        {
          title: 'Город, Польша: городские квесты-прогулки с заданиями',
          description: 'Выберите маршрут с заданиями по городу «Город» (Польша). Проходите квест самостоятельно, в своём темпе. Начать можно бесплатно. Смотрите время и точки на карте.',
        },
      ]),
    );
  });

  it('keeps MeTravel if it fits exactly and drops only the brand when the country-qualified title exceeds 60 characters', () => {
    const options = { walkIntentSegment: 'synthetic-city', countryName: 'Чад' };
    const exact = buildQuestCityLandingMeta({ ...options, cityName: 'Город' });
    expect(exact.title).toBe('Город, Чад: городские квесты-прогулки с заданиями | MeTravel');
    expect(exact.title).toHaveLength(60);
    const over = buildQuestCityLandingMeta({ ...options, cityName: 'Городо' });
    expect(over.title).toBe('Городо, Чад: городские квесты-прогулки с заданиями');
    expect((over.title + ' | MeTravel')).toHaveLength(61);
  });

  it('rejects a city landing head that stays duplicated after the country is added (#3236)', () => {
    const entry = (path: string) => ({ canonical_path: path, page: { meta: { title: 'Город | MeTravel', description: 'Одно описание.' } } });
    const cities = [entry('/quests/a'), entry('/quests/b')];
    const inputs = new Map(cities.map((city) => [city, { cityName: 'Город', countryName: 'Беларусь', questTitles: ['Квест'] }]));
    expect(() => assertDistinctCityLandingMeta(cities, inputs)).toThrow('Quest city landing title is not unique: "Город, Беларусь: квесты-прогулки с заданиями | MeTravel" at /quests/a, /quests/b');
  });

  // #3379 (в): бэкенд меряет UTF-8 компактного JSON страницы против MAX_PAGE_BYTES = 2 МБ.
  it('stops a public page above the 2 MiB publication bound before upload, counting UTF-8 bytes', () => {
    expect(MAX_PUBLIC_PAGE_BYTES).toBe(2 * 1024 * 1024);
    const sized = (bytes: number) => {
      const page = { heading: 'Ж', lead: '' };
      const base = Buffer.byteLength(JSON.stringify(page), 'utf8');
      page.lead = 'я'.repeat(Math.floor((bytes - base) / 2)) + 'a'.repeat((bytes - base) % 2);
      expect(Buffer.byteLength(JSON.stringify(page), 'utf8')).toBe(bytes);
      return { locale: 'be', canonical_path: '/be/quests/7/big', page };
    };
    expect(() => assertPublicPageWithinBound(sized(MAX_PUBLIC_PAGE_BYTES))).not.toThrow();
    // The worker records the refused bound in capacity.json by this unit.
    expect(() => assertPublicPageWithinBound(sized(MAX_PUBLIC_PAGE_BYTES + 1))).toThrow(expect.objectContaining({ unit: 'page' }));
    expect(() => assertPublicPageWithinBound(sized(MAX_PUBLIC_PAGE_BYTES + 1)))
      .toThrow(`Quest public page be:/be/quests/7/big is ${MAX_PUBLIC_PAGE_BYTES + 1} bytes, above the ${MAX_PUBLIC_PAGE_BYTES}-byte publication bound`);
  });

  it('rejects the whole projection when one emitted page outgrows the bound', () => {
    const source = questPrivateSnapshot();
    const bundle = source.bundles.ru['7/fixture-city-walk'];
    bundle.intro.story = `${bundle.intro.story}\n\n${'Длинный абзац легенды о старом городе. '.repeat(32000)}`;
    expect(() => buildQuestWebProjection(source, catalogs)).toThrow('above the 2097152-byte publication bound');
  });
});
