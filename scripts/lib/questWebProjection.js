'use strict';

const { createHash } = require('node:crypto');
const { buildQuestCityLandingMeta, buildQuestSeoMetadata, buildBrandedSeoTitle, clampMetaDescription } = require('../../utils/questSeo');
const { hasQuestCityWalkIntent } = require('../../utils/questCityIntentSeo');
const { buildQuestCityFirstChoices, QUEST_CITY_WALK_LEAD,
  QUEST_CITY_FIRST_CHOICE_HEADING, QUEST_CITY_FIRST_CHOICE_CTA } = require('../../utils/questCityIntent');
const { buildQuestPointFacts, getQuestIntro, getQuestSteps } = require('../../utils/questStoryText');
const { buildQuestCityAliasMap, buildQuestCityLandingGroups, findNearbyQuestCityGroups, questRouteKey } = require('../../utils/questCityAlias');
const { buildQuestCountryLandingGroups, questCountryHubIndexVerdict, questCountryLandingIsLinkable, questIsoCountryCode } = require('../../utils/questCountryLanding');
const { buildQuestCityWalkModel, questCityWalkQuestIds, questWalkKey } = require('../../utils/questCityWalk');
const { findQuestCityTravelLinks, findQuestCountryTravelLinks } = require('../../utils/questTravelLinks');
const { buildQuestLocalePath } = require('../../utils/questLocaleRouting');
const { buildQuestRouteDigest, findQuestSpoilerLeaks } = require('./questSpoilerGuard');
const { measureQuestPage, scoreMeasuredQuestPages } = require('./questPageDepth');
const { memorySpool } = require('./questPageSpool');
const { scoreQuestPageDelta } = require('./questPageDepthIncremental');
const { createSsgTranslator, assertCatalogMatchesReceipt } = require('./questLocalePackage');
const { projectQuestDiscoveryRow } = require('../../utils/questDiscovery');
const { selectPopularQuests } = require('../../utils/questPopularity');
const { buildTravelLinkGraphs } = require('../../utils/travelLinkGraph');
const { safePublicImageUrl } = require('../../utils/questPublicPage');
const { hasBikeQuestTag, resolveQuestAdmission } = require('../../utils/questTags');
const { buildQuestCityPicker, questCityPickerFacts, questCityPickerTitle, questCityTransportText } = require('../../utils/questCityPicker');
const { formatQuestDurationMinutes } = require('../../utils/durationFormat');

const ORIGIN = 'https://metravel.by';
// Подпись факта точки по его виду; `ticket` — музей, `price` — остальные места (#5290).
const QUEST_POINT_FACT_KEYS = {
  hours: 'quests:app.tabs.quests.city.index.walkOpeningHours',
  ticket: 'quests:app.tabs.quests.city.index.walkTicket',
  price: 'quests:app.tabs.quests.city.index.walkPrice',
};
const LOCALES = ['ru', 'be', 'uk', 'pl', 'en'];
const FALLBACK_IMAGE = ORIGIN + '/og-home.jpg';
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const paragraphList = (text) => String(text || '').split(/\n{2,}/).map((value) => value.replace(/\s+/g, ' ').trim()).filter(Boolean);
const item = (title, path = null, text = '', facts = '', lang = null) => ({ title: String(title || ''), path, text, facts, lang });
const section = (heading, paragraphs = [], items = []) => ({ heading, paragraphs, items });
const detailSection = (kind, heading, paragraphs, items) => ({ kind, ...section(heading, paragraphs, items) });
// The city's quest list and a detail's sibling links read in title order, as the
// static pages did (#2817); catalog order would pick other siblings for the six slots.
const questTitle = (quest) => String(quest?.title || 'Городской квест').trim();
const byTitle = (quests) => [...quests].sort((a, b) => questTitle(a).localeCompare(questTitle(b), 'ru'));
function absoluteImage(image) {
  const parsed = new URL(image || FALLBACK_IMAGE, ORIGIN);
  if (!safePublicImageUrl(parsed.href)) throw new Error('Invalid quest cover URL');
  return parsed.href;
}

// Длительность — общий форматтер приложения (#3525), числа — `Intl` локали страницы.
function formatQuestDuration(duration, ssg) {
  const integer = new Intl.NumberFormat(ssg.languageTag, { maximumFractionDigits: 0 });
  return formatQuestDurationMinutes(duration, { t: ssg.t, formatInteger: (value) => integer.format(value) });
}

function introModel(quest, bundle, ssg, steps, checkHours) {
  const intro = getQuestIntro(bundle);
  const city = String(quest.city_name || quest.cityName || bundle.city?.name || '').trim();
  const points = Number(quest.points) || steps.length;
  const duration = formatQuestDuration(quest.duration_min ?? quest.durationMin ?? bundle.duration_min, ssg);
  const start = String(intro?.location || steps[0]?.location || city).trim();
  return { paragraphs: paragraphList(intro?.story), facts: [
    city && ssg.t('seoSsg:questDetail.factCity', { value1: city }),
    points > 0 && ssg.tp('seoSsg:questDetail.factRoute', points),
    duration && ssg.t('seoSsg:questDetail.factDuration', { value1: duration }),
    start && ssg.t('seoSsg:questDetail.factStart', { value1: start }),
    ssg.t(checkHours ? 'seoSsg:questDetail.factFormatHours' : 'seoSsg:questDetail.factFormat'),
  ].filter(Boolean) };
}

function detailRelatedSections(quest, bundle, locale, city, snapshot, ssg) {
  const translated = locale !== 'ru';
  const sections = [];
  if (city) {
    const targetLang = translated ? 'ru' : null;
    const siblings = snapshot.sortedCityQuests.get(city).filter((other) => other.quest_id !== quest.quest_id).slice(0, 6).map((other) => {
      const otherRoute = questRouteKey(other);
      const key = `${otherRoute.cityId}/${otherRoute.questId}`;
      // A bundle read may parse it (builder CLI): read only a sibling that is published in this locale.
      const byKey = translated ? snapshot.byIdentity.get(key) : null;
      const translatedRecord = byKey?.city_id === Number(otherRoute.cityId) && byKey?.quest_slug === otherRoute.questId ? byKey : null;
      const translatedBundle = translatedRecord?.locales[locale]?.published && translatedRecord.locales[locale].complete
        ? snapshot.siblingBundleTitle(key) : null;
      const hasTranslation = Boolean(translatedBundle);
      return item(hasTranslation ? translatedBundle.title : other.title,
        hasTranslation ? buildQuestLocalePath(Number(otherRoute.cityId), otherRoute.questId, locale) : otherRoute.path,
        '', '', hasTranslation ? null : targetLang);
    });
    const linkCityName = translated ? bundle.city?.name_localized || city.cityName : city.cityName;
    sections.push(detailSection('quest-links', ssg.t('seoSsg:questDetail.linksHeading'), [ssg.t('seoSsg:questDetail.linksLead')], [
      item(ssg.t('seoSsg:questDetail.cityQuests', { value1: linkCityName }), `/quests/${city.segment}`, '', '', targetLang), ...siblings,
    ]));
    const nearby = findNearbyQuestCityGroups(city, snapshot.cityGroups, { limit: 4 });
    if (nearby.length) sections.push(detailSection('nearby-cities', ssg.t('quests:app.tabs.quests.city.index.nearbyTitle'), [], nearby.map((other) =>
      item(other.cityName || other.segment, `/quests/${other.segment}`, '', ssg.tp('seoSsg:questDetail.nearbyCity', other.quests.length, { value1: Math.round(other.distanceKm) }), targetLang))));
    const travels = findQuestCityTravelLinks({ name: city.cityName, ...city }, snapshot.travel_links, 4);
    if (travels.length) sections.push(detailSection('travels', ssg.t('seoSsg:questDetail.travelsHeading', { value1: linkCityName }),
      [ssg.t('seoSsg:questDetail.travelsLead')], travels.map((travel) => item(travel.title, travel.path, '', '', targetLang))));
    sections.push(detailSection('back', '', [], [item(ssg.t('quests:app.tabs.quests.city.index.back'), '/quests', '', '', targetLang)]));
  }
  return sections;
}

function buildDetail(quest, bundle, route, record, locale, ssg, relatedSections) {
  const translated = locale !== 'ru';
  const heading = String(translated ? bundle.title : quest.title).trim();
  const cityName = translated ? bundle.city?.name || quest.city_name : quest.city_name;
  const introParagraphs = paragraphList(getQuestIntro(bundle)?.story);
  const steps = getQuestSteps(bundle);
  const { checkHours } = resolveQuestAdmission({ tags: bundle.tags, cityTags: quest.tags, steps });
  const seo = buildQuestSeoMetadata({ title: heading, cityName, points: quest.points, checkHours,
    durationMin: quest.duration_min ?? quest.durationMin,
    bike: hasBikeQuestTag(quest.tags),
    summary: introParagraphs[0],
    ...(translated ? { translate: ssg.t, translatePlural: ssg.tp, locale: ssg.languageTag } : {}) });
  const path = buildQuestLocalePath(Number(route.cityId), route.questId, locale);
  const intro = introModel({ ...quest, city_name: cityName }, bundle, ssg, steps, checkHours);
  const digest = buildQuestRouteDigest(bundle, (kind, value) => ssg.t(QUEST_POINT_FACT_KEYS[kind], { value1: value }));
  const sections = [];
  if (digest.length) sections.push(detailSection('route', ssg.t('seoSsg:questDetail.routeHeading'), [ssg.t('seoSsg:questDetail.routeLead')],
    digest.map((point) => item(point.location ? `${point.title} — ${point.location}` : point.title,
      null, point.sentences.join(' '), point.facts.join(' · ')))));
  sections.push(...relatedSections);
  const page = { meta: { title: seo.title, description: seo.description, canonical: ORIGIN + path,
    image: absoluteImage(quest.cover_url || quest.coverUrl), tourist_type: ssg.t(hasBikeQuestTag(quest.tags) ? 'seoSsg:questDetail.touristTypeBike' : 'seoSsg:questDetail.touristType'),
    city_name: cityName || '' }, heading,
  kicker: ssg.t('seoSsg:questDetail.kicker'), lead: seo.description, ...intro, sections };
  // A second, independent check inspects final published prose against raw private gameplay.
  const leaks = findQuestSpoilerLeaks(publicPageText(page, true), bundle, digest);
  if (leaks.errors.length) throw new Error(`Quest public projection has spoiler leaks: ${path}`);
  return { kind: 'detail', locale, canonical_path: path, city_id: Number(route.cityId), quest_slug: route.questId,
    country_code: questIsoCountryCode(quest),
    source_revision: record.source_revision, content_revision: record.locales[locale].content_revision, page };
}

function ruPlural(count, one, few, many) {
  const form = new Intl.PluralRules('ru').select(count);
  return form === 'one' ? one : form === 'few' ? few : many;
}

/**
 * #3522: первый блок хаба — выбор квеста по возрасту и длине, из той же модели,
 * что экран (`components/quests/QuestCityPicker.tsx`). Без JS переключателей нет:
 * краулер получает строки-ответы всех квестов и ссылку на статью-маршрут, если
 * статья с id из реестра есть среди опубликованных статей снимка.
 */
function buildCityPickerSection(city, travels, ssg) {
  const picker = buildQuestCityPicker(city);
  if (!picker.entries.length) return null;
  const integer = new Intl.NumberFormat(ssg.languageTag, { maximumFractionDigits: 0 });
  const fmt = { t: ssg.t, tp: ssg.tp, formatInteger: (value) => integer.format(value),
    duration: (minutes) => formatQuestDuration(minutes, ssg) };
  const items = picker.entries.map((entry) => item(entry.title, `/quests/${entry.cityId}/${entry.questId}`, '',
    questCityPickerFacts(entry, fmt, { single: picker.single, showUnknownAge: picker.ageOptions.length > 0 })));
  // По id, а не по slug реестра: переименованная статья остаётся в HTML под своим текущим адресом.
  const article = picker.routeArticle && (Array.isArray(travels) ? travels : [])
    .find((travel) => Number(travel?.id) === picker.routeArticle.id);
  const articleSlug = String(article?.slug || '').trim(), articleName = String(article?.name || '').trim();
  if (articleSlug && articleName) items.push(item(articleName, `/travels/${encodeURIComponent(articleSlug)}`, '',
    ssg.t('quests:app.tabs.quests.city.index.pickerRouteArticleMeta')));
  return section(questCityPickerTitle(picker, city.cityName, fmt), [], items);
}

function buildCity(city, bundles, travels, countries, ssg, metaInputs) {
  const name = city.cityName;
  const walk = buildQuestCityWalkModel(city.quests, bundles);
  const path = `/quests/${city.segment}`;
  const sections = [];
  const walkIntent = hasQuestCityWalkIntent(city);
  const firstChoices = buildQuestCityFirstChoices(city);
  if (firstChoices.length) sections.push(section(QUEST_CITY_FIRST_CHOICE_HEADING, [], firstChoices.map(({ path, label }) =>
    item(`${label} · ${QUEST_CITY_FIRST_CHOICE_CTA}`, path))));
  const picker = buildCityPickerSection(city, travels, ssg);
  if (picker) sections.push(picker);
  if (walk.places.length) sections.push(section(`Что увидите по дороге: ${name}`, [
    'Точки маршрутов — реальные места города. Ниже — заметки о них из самих квестов: что это за места и чем они интересны. Заданий и ответов здесь нет.',
  ], walk.places.map((place) => item(place.location ? `${place.title} — ${place.location}` : place.title, null,
    place.sentences.join(' '), buildQuestPointFacts(place).join(' · ')))));
  if (walk.routes.length) sections.push(section('Как устроены маршруты', walk.routes.map((route) => {
    const difficulty = { easy: 'лёгкая', medium: 'средняя', hard: 'сложная' }[route.difficulty];
    const duration = formatQuestDuration(route.durationMin, ssg);
    const summary = [route.pointCount > 0 && `${route.pointCount} ${ruPlural(route.pointCount, 'точка', 'точки', 'точек')}`,
      duration && `примерно ${duration}`, difficulty && `сложность — ${difficulty}`].filter(Boolean);
    return [route.title && summary.length && `Квест «${route.title}»: ${summary.join(', ')}.`,
      questCityTransportText(route.questId, ssg.t, true),
      route.optionalCount > 0 && `По желанию — ${route.optionalCount} ${ruPlural(route.optionalCount, 'точка', 'точки', 'точек')}: их можно пропустить.`,
      route.startLocation && route.finishLocation && `Старт — ${route.startLocation}, финиш — ${route.finishLocation}.`,
      route.museumCount > 0 && `Музеев по дороге: ${route.museumCount} — часы работы лучше проверить заранее.`,
      route.petFriendly && 'Маршрут отмечен как подходящий для прогулки с собакой.'].filter(Boolean).join(' ');
  }).filter(Boolean)));
  sections.push(section(`Квесты города: ${name}`, [], byTitle(city.quests).map((quest) => item(questTitle(quest), questRouteKey(quest).path))));
  const nearby = findNearbyQuestCityGroups(city, countries.cityGroups, { limit: 4 });
  if (nearby.length) sections.push(section('Квесты в соседних городах', [`${name} уже в плане? Посмотрите другие города с квестами рядом.`], nearby.map((other) =>
    item(other.cityName || other.segment, `/quests/${other.segment}`, '', `${other.quests.length} ${ruPlural(other.quests.length, 'квест', 'квеста', 'квестов')}, ${Math.round(other.distanceKm)} км`))));
  // Статья-маршрут уже стоит в первой секции; второй раз на странице её не повторяем.
  const pickerPaths = new Set((picker?.items || []).map((entry) => entry.path));
  const links = findQuestCityTravelLinks({ name, ...city }, travels, 4 + pickerPaths.size)
    .filter((link) => !pickerPaths.has(link.path)).slice(0, 4);
  if (links.length) sections.push(section(`Путешествия: ${name}`, ['Статьи и готовые маршруты путешественников помогут дополнить прогулку.'], links.map((link) => item(link.title, link.path))));
  // City groups carry the catalog's lower-case code, country groups ISO upper case.
  const countryCode = String(city.countryCode || '').toUpperCase();
  const country = countries.groups.find((group) => group.countryCode === countryCode && questCountryLandingIsLinkable(group));
  sections.push(section('', [], [
    ...(country ? [item(`Все квесты страны: ${country.countryName}`, `/quests/country/${country.countryAlias}`)] : []),
    item('Все городские квесты', '/quests'),
  ]));
  const coverQuest = city.quests.find((quest) => quest.cover_url || quest.coverUrl);
  const metaInput = { cityName: name, walkIntentSegment: walkIntent ? city.segment : undefined, questTitles: byTitle(city.quests).map(questTitle), places: walk.places,
    nearbyCityNames: nearby.map((other) => other.cityName || other.segment),
    translate: ssg.t, translatePlural: ssg.tp, locale: ssg.languageTag };
  const { title, description } = buildQuestCityLandingMeta(metaInput);
  const page = { meta: { title, description,
    canonical: ORIGIN + path, image: absoluteImage(coverQuest?.cover_url || coverQuest?.coverUrl), tourist_type: '', city_name: name },
  heading: `Городские квесты: ${name}`, kicker: '',
  lead: city.segment === 'hel' && city.quests.some((quest) => questRouteKey(quest)?.questId === 'hel-jurata-amber')
    ? ssg.t('seoSsg:questCity.helHubLead')
    : walkIntent ? QUEST_CITY_WALK_LEAD
    : ssg.t(city.quests.some((quest) => hasBikeQuestTag(quest.tags)) ? 'seoSsg:questCity.leadWithBike' : 'seoSsg:questCity.leadWalk', { value1: name }),
  paragraphs: [], facts: [], sections: continueLongSections(sections) };
  const entry = { kind: 'city', locale: 'ru', city_id: Number(city.cityId), city_ids: city.cityIds,
    aliases: [...(city.legacyAliases || []), ...(city.legacyCityIds || []).map(String), ...city.cityIds.map(String)],
    canonical_path: path, source_revision: hash(city.quests.map((quest) => quest.quest_id)), content_revision: hash(page), page };
  // Only a colliding title reads this again, and it names places, not their notes.
  metaInputs.set(entry, { ...metaInput, places: detached(walk.places.map(({ title, location }) => ({ title, location }))),
    countryName: city.countryName || city.countryCode || '' });
  return entry;
}

/**
 * #3236: title и description посадочной города уникальны по всей когорте.
 * Совпадение (одно имя у городов разных стран) разводится страной в том поле,
 * которое совпало; если и со страной остаётся дубль — публикация отклоняется.
 */
function assertDistinctCityLandingMeta(cities, metaInputs) {
  const collisions = (field) => {
    const byValue = new Map();
    for (const entry of cities) {
      const value = entry.page.meta[field];
      byValue.set(value, [...(byValue.get(value) || []), entry]);
    }
    return [...byValue.entries()].filter(([, entries]) => entries.length > 1);
  };
  for (const field of ['title', 'description']) {
    for (const [, entries] of collisions(field)) {
      for (const entry of entries) entry.page.meta[field] = buildQuestCityLandingMeta(metaInputs.get(entry))[field];
    }
  }
  for (const field of ['title', 'description']) {
    const [duplicate] = collisions(field);
    if (duplicate) throw new Error(`Quest city landing ${field} is not unique: "${duplicate[0]}" at ${duplicate[1].map((entry) => entry.canonical_path).join(', ')}`);
  }
}

// Секция публикации держит не больше 256 пунктов (бэкенд `validate_page`):
// длинный список посадочной (квесты, города, статьи) продолжается следующими
// секциями без заголовка, сколько бы квестов ни было в стране или городе.
const LANDING_ITEMS_PER_SECTION = 200;

function continueLongSections(sections) {
  return sections.flatMap((part) => {
    if (part.items.length <= LANDING_ITEMS_PER_SECTION) return [part];
    const parts = [];
    for (let start = 0; start < part.items.length; start += LANDING_ITEMS_PER_SECTION) {
      const items = part.items.slice(start, start + LANDING_ITEMS_PER_SECTION);
      parts.push(start ? { ...part, heading: '', paragraphs: [], items } : { ...part, items });
    }
    return parts;
  });
}

// Бэкенд отклоняет весь выпуск, если хоть одна страница длиннее `MAX_PAGE_BYTES`
// (`quests/services/web_publication.py`: UTF-8 компактного JSON `page`). Длину
// JSON сортировка ключей и `ensure_ascii=False` не меняют, поэтому мерим здесь.
const MAX_PUBLIC_PAGE_BYTES = 2 * 1024 * 1024;

function assertPublicPageWithinBound(entry) {
  const bytes = Buffer.byteLength(JSON.stringify(entry.page), 'utf8');
  if (bytes > MAX_PUBLIC_PAGE_BYTES) {
    throw Object.assign(new Error(`Quest public page ${entry.locale}:${entry.canonical_path} is ${bytes} bytes, above the ${MAX_PUBLIC_PAGE_BYTES}-byte publication bound`), { unit: 'page' });
  }
}

function buildCountryTravelSections(name, links) {
  return links.length ? [section(`Статьи и путешествия: ${name}`, [], links.map((link) => item(link.title, link.path)))] : [];
}

function buildCountry(country, travels) {
  const count = country.quests.length, cities = country.cities.length, name = country.countryName;
  const path = `/quests/country/${country.countryAlias}`;
  const questLabel = `${count} ${ruPlural(count, 'квест', 'квеста', 'квестов')}`;
  const coverQuest = country.quests.find((quest) => quest.cover_url || quest.coverUrl);
  const page = { meta: { title: buildBrandedSeoTitle(`Квесты страны: ${name} — города и маршруты`),
    description: clampMetaDescription(`${name}: ${questLabel} в городах страны. Городов с маршрутами: ${cities}. Выберите прогулку с заданиями и откройте её на телефоне.`),
    canonical: ORIGIN + path, image: absoluteImage(coverQuest?.cover_url || coverQuest?.coverUrl), tourist_type: '', city_name: '' },
  heading: `Квесты страны: ${name}`, kicker: '',
  lead: `${name}: на одной странице собраны ${questLabel} с заданиями по реальным местам. Выберите город или маршрут и поделитесь подборкой.`, paragraphs: [], facts: [], sections: continueLongSections([
    section(`Квесты и города: ${name}`, [`На этой странице собраны ${questLabel} в стране ${name}. Маршруты распределены по городам; городов с квестами: ${cities}. Можно сравнить варианты и отправить одну общую ссылку попутчикам.`]),
    section('Города с квестами', ['Откройте страницу города, чтобы увидеть его маршруты и практические советы.'], country.cities.map((city) => item(city.cityName, `/quests/${city.cityAlias}`, '', `${city.questCount} ${ruPlural(city.questCount, 'квест', 'квеста', 'квестов')}`))),
    section('Как выбрать маршрут', [`Сначала выберите город в стране ${name}, затем сравните длительность и число точек. Большинство маршрутов можно проходить без гида в своём темпе.`, 'Перед поездкой проверьте погоду и дорогу до стартовой точки, зарядите телефон и оставьте время на остановки.']),
    section(`Все квесты страны: ${name}`, [], country.quests.map((quest) => item(quest.title, questRouteKey(quest).path, '', quest.city_name || ''))),
    ...buildCountryTravelSections(name, findQuestCountryTravelLinks(country, travels)),
    section('', [], [item('Все городские квесты', '/quests')]),
  ]) };
  return { kind: 'country', locale: 'ru', country_code: country.countryCode, country_alias: country.countryAlias,
    canonical_path: path, source_revision: hash(country.quests.map((quest) => quest.quest_id)), content_revision: hash(page), page };
}

/** Exactly the visible prose; link labels are excluded by the existing quality contract. */
function publicPageText(page, includeLinks = false) {
  return [page.kicker, page.heading, page.lead, ...page.paragraphs, ...page.facts,
    ...page.sections.flatMap((part) => [part.heading, ...part.paragraphs,
      ...part.items.flatMap((entry) => [includeLinks || !entry.path ? entry.title : '', entry.text, entry.facts])]),
  ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/** A copy that shares no memory with the texts its strings were cut from. */
const detached = (value) => JSON.parse(JSON.stringify(value));

/**
 * A finished page waits for its cohort's verdict in the spool (#5430): memory
 * holds one page's prose at a time, so the catalog may grow without the builder's
 * memory growing with its texts. `meta` stays readable, a city landing resolves
 * title collisions across its cohort.
 */
function holdMeasure(spool, measured) {
  const { path, kind, words, shingleCount, shingles } = measured;
  const slot = spool.put(Buffer.from(shingles.buffer, shingles.byteOffset, shingles.byteLength));
  return { path, kind, words, shingleCount, get shingles() {
    const bytes = spool.get(slot);
    return new Float64Array(bytes.buffer, bytes.byteOffset, shingleCount);
  } };
}

function holdPage(spool, entry, incremental) {
  const input = { path: entry.canonical_path, kind: `quest-${entry.kind}`, text: publicPageText(entry.page) };
  const digest = incremental && hash(input);
  const previous = incremental?.getFeature(digest);
  const measured = previous?.path === input.path && previous.kind === input.kind ? previous : measureQuestPage(input);
  const { meta, ...body } = entry.page;
  entry.page = { meta: detached(meta) };
  const text = spool.put(Buffer.from(JSON.stringify(body), 'utf8'));
  return { entry, digest, measured: holdMeasure(spool, measured), body: () => JSON.parse(spool.get(text).toString('utf8')) };
}

function releasePage({ entry, body }) {
  return { ...entry, page: { ...entry.page, ...body() } };
}

function scoreCohort(held, kind, locale, countries, spool, incremental) {
  const cohort = held.map(({ entry }) => entry);
  const features = held.map(({ measured }) => measured);
  let scores;
  if (incremental) {
    const key = `${locale}:${kind}`;
    for (const { digest, measured } of held) incremental.putFeature(digest, measured);
    const previous = incremental.getCohort(key, (page) => holdMeasure(spool, page));
    const state = scoreQuestPageDelta(features, previous);
    incremental.putCohort(key, state);
    scores = state.scores;
  } else scores = scoreMeasuredQuestPages(features);
  scores.forEach((score, index) => { cohort[index].quality = { indexable: score.issues.length === 0,
    word_count: score.words, own_fivegram_ratio: score.ratio === null ? (score.words > 0 ? 1 : 0) : score.ratio }; });
  // #3259: страна — хаб ссылок; её index/noindex решает одно правило
  // `questCountryHubIndexVerdict`, независимо от прозовых порогов.
  if (kind === 'country') cohort.forEach((entry) => {
    const country = countries.find((row) => row.countryCode === entry.country_code);
    entry.quality.indexable = questCountryHubIndexVerdict(country).indexable;
  });
  // A non-empty detail cohort with zero eligible pages denotes lost public content.
  if (kind !== 'country' && cohort.length && !cohort.some((entry) => entry.quality.indexable)) throw new Error(`No ${locale} ${kind} page clears the public content floors`);
}

/** The RU bundles the city model reads, by quest id: a read parses, so the city's other quests stay unread. */
function cityBundles(city, readBundle) {
  const read = new Set(questCityWalkQuestIds(city.quests));
  return new Map(city.quests.filter((quest) => read.has(questWalkKey(quest))).map((quest) => {
    const { cityId, questId } = questRouteKey(quest);
    return [questId, readBundle(`${cityId}/${questId}`)];
  }));
}

/** `buildQuestPromoMeta` reads a bundle's identity and its number of steps, never the prose. */
function travelPromoBundle(bundle) {
  const { id, quest_id, title, city, cover_url, coverUrl, duration_min } = bundle;
  return detached({ id, quest_id, title, city, cover_url, coverUrl, duration_min, steps: getQuestSteps(bundle).map(() => ({})) });
}

/**
 * Emits pages in publication order (RU details, RU landings, then the details of
 * every other locale), releasing each cohort once it is written: the builder runs
 * under a fixed heap, so the corpus is never resident. The number of quests is not
 * limited (#5294); resources are bounded in bytes. `source.bundles(locale)`
 * loads that locale on demand (the CLI parses one bundle per read); `spool` keeps
 * the pages of a cohort until its verdict. Returns the discovery.
 */
function projectQuestWeb(source, catalogs, emitPage, spool = memorySpool(), incremental = null) {
  const modelKeys = new WeakMap();
  const reusedModels = new WeakSet();
  const emit = (held) => {
    const entry = releasePage(held);
    assertPublicPageWithinBound(entry);
    emitPage(entry, modelKeys.get(held.entry));
  };
  const snapshot = source.header;
  if (!snapshot || snapshot.schema_version !== 2 || !Array.isArray(snapshot.catalog)
      || !snapshot.source_snapshot || !Array.isArray(snapshot.source_snapshot.quests)) throw new Error('Invalid private quest publication snapshot');
  const byIdentity = assertCatalogMatchesReceipt(snapshot.catalog, snapshot.source_snapshot, questRouteKey);
  if (byIdentity.size !== snapshot.source_snapshot.quests.length
      || new Set(snapshot.catalog.map((quest) => questRouteKey(quest)?.path)).size !== snapshot.catalog.length) throw new Error('Duplicate quest publication identity');
  const cityGroups = buildQuestCityLandingGroups(snapshot.catalog, buildQuestCityAliasMap(snapshot.catalog));
  const sortedCityQuests = new Map(cityGroups.map((city) => [city, byTitle(city.quests)]));
  const context = { ...snapshot, byIdentity, sortedCityQuests, cityGroups, travel_links: snapshot.travel_links || [] };
  const countries = buildQuestCountryLandingGroups(snapshot.catalog, { locale: 'ru' });
  const cachedModel = (key, identity, create) => {
    if (!incremental) return create();
    const previous = incremental.getModel(key);
    if (previous && previous.entry.kind === identity.kind && previous.entry.locale === identity.locale
        && previous.entry.canonical_path === identity.path
        && (identity.kind !== 'detail' || (previous.entry.source_revision === identity.sourceRevision
          && previous.entry.content_revision === identity.contentRevision))) {
      // The adapter returns an independent copy of the exact prior unscored
      // model from a verified builder-bound sidecar. Cohort may mutate it.
      incremental.noteModelReuse(true);
      modelKeys.set(previous.entry, key);
      reusedModels.add(previous.entry);
      incremental.putModel(key, previous);
      return previous;
    }
    incremental.noteModelReuse(false);
    const model = create();
    modelKeys.set(model.entry, key);
    incremental.putModel(key, model);
    return model;
  };
  // The conservative shared hub dependency is computed once; step-only edits
  // preserve it, while catalog/alias/travel changes invalidate hub reuse.
  const hubDependency = incremental ? hash({ catalog: snapshot.catalog, travels: context.travel_links }) : null;
  let discovery;
  for (const locale of LOCALES) {
    const localeBundles = source.bundles(locale);
    if (locale === 'ru' && !localeBundles) throw new Error('Invalid private quest publication snapshot');
    // Keep only short, standalone title strings; retaining a sliced string can
    // retain a private bundle backing buffer. The map dies with this locale.
    const titles = new Map();
    const rememberTitle = (key, bundle) => {
      if (typeof bundle?.title === 'string' && bundle.title.length <= 1024) {
        titles.set(key, { title: Buffer.from(bundle.title, 'utf16le').toString('utf16le') });
      }
    };
    const siblingBundleTitle = (key) => {
      if (titles.has(key)) return titles.get(key);
      const proof = incremental ? source.bundleProof?.(localeBundles, key) : null;
      const bundle = proof?.summary || localeBundles?.[key];
      rememberTitle(key, bundle);
      return bundle;
    };
    const localeContext = { ...context, siblingBundleTitle };
    const ssg = createSsgTranslator(catalogs, locale);
    const details = [];
    // What the travel graph reads of a RU bundle, kept from the one pass that parses it.
    const promoBundles = {};
    for (const quest of snapshot.catalog) {
      const route = questRouteKey(quest);
      if (!route) throw new Error('Unroutable published quest');
      const key = `${route.cityId}/${route.questId}`, record = byIdentity.get(key);
      if (!record.locales[locale]?.published || !record.locales[locale].complete) continue;
      const proof = incremental ? source.bundleProof?.(localeBundles, key) : null;
      const summary = locale !== 'ru' && proof?.summary;
      // The exact raw bytes were hashed while JSON validation parsed this
      // bundle once. On a hit no second full parse is needed; unusual metadata
      // gets the existing full read. Misses still render and check raw gameplay.
      const bundle = summary || localeBundles?.[key];
      if (!bundle || !(summary ? bundle.hasSteps : Array.isArray(bundle.steps))
        || typeof bundle.title !== 'string' || !bundle.title.trim()) throw new Error('Missing exact-locale private bundle');
      if (bundle.quest_id != null && bundle.quest_id !== route.questId) throw new Error('Private bundle identity mismatch');
      if (locale !== 'ru' && bundle.content_locale !== locale) throw new Error('Private locale bundle fell back to another language');
      if (locale !== 'ru') rememberTitle(key, bundle);
      if (locale === 'ru') promoBundles[key] = travelPromoBundle(bundle);
      const city = cityGroups.find((group) => group.cityIds.includes(String(route.cityId)));
      const relatedSections = detailRelatedSections(quest, bundle, locale, city, localeContext, ssg);
      if (incremental) {
        const path = buildQuestLocalePath(Number(route.cityId), route.questId, locale);
        // Every input actually consumed by the body builder, including final
        // translated links, is hashed. Identical own bundle implies the raw
        // private spoiler validation input is identical with the prior build.
        const dependency = hash({ kind: 'detail', quest, bundle: proof ? { raw: proof.digest } : { parsed: bundle }, route, record, locale, relatedSections });
        const { entry } = cachedModel(dependency, { kind: 'detail', locale, path, sourceRevision: record.source_revision,
          contentRevision: record.locales[locale].content_revision },
          () => ({ entry: buildDetail(quest, summary ? localeBundles[key] : bundle, route, record, locale, ssg, relatedSections) }));
        if (entry.source_revision !== record.source_revision
            || entry.content_revision !== record.locales[locale].content_revision) throw new Error('Invalid reused detail identity');
        details.push(holdPage(spool, entry, incremental));
      } else details.push(holdPage(spool, buildDetail(quest, bundle, route, record, locale, ssg, relatedSections)));
    }
    scoreCohort(details, 'detail', locale, countries, spool, incremental);
    // The builder runs under a fixed V8 heap (backend `run_builder`): a scored
    // cohort is written out page by page and released before the next allocation.
    details.forEach(emit);
    details.length = 0;
    spool.clear();
    if (locale === 'ru') {
      const ru = createSsgTranslator(catalogs, 'ru');
      const metaInputs = new Map();
      const cities = cityGroups.map((city) => {
        const render = () => buildCity(city, cityBundles(city, (key) => localeBundles[key]),
          context.travel_links, { groups: countries, cityGroups }, ru, metaInputs);
        if (!incremental) return holdPage(spool, render());
        const path = `/quests/${city.segment}`;
        // Hash exactly the selected members read by the city model, including their keys.
        const memberBundles = [...cityBundles(city, (key) => {
          const proof = source.bundleProof?.(localeBundles, key);
          return proof ? { raw: proof.digest } : { parsed: hash(localeBundles[key] ?? null) };
        })];
        const dependency = hash({ kind: 'city', city, memberBundles, hubDependency });
        const { entry, metaInput } = cachedModel(dependency, { kind: 'city', locale: 'ru', path }, () => {
          const entry = render();
          return { entry, metaInput: metaInputs.get(entry) };
        });
        // Function-valued translator fields are deliberately not serialized
        // in the sidecar; restore the exact current immutable RU catalogue.
        const restored = { ...metaInput, translate: ru.t, translatePlural: ru.tp, locale: ru.languageTag };
        if (reusedModels.has(entry)) {
          // The two collision-resolved meta fields are excluded from the
          // backend body proof, so derive the base fields again on a hit,
          // then run the ordinary global collision resolution below.
          const baseMeta = { ...restored };
          delete baseMeta.countryName;
          const { title, description } = buildQuestCityLandingMeta(baseMeta);
          entry.page.meta.title = title;
          entry.page.meta.description = description;
        }
        metaInputs.set(entry, restored);
        return holdPage(spool, entry, incremental);
      });
      assertDistinctCityLandingMeta(cities.map(({ entry }) => entry), metaInputs);
      const countryPages = countries.map((country) => {
        if (!incremental) return holdPage(spool, buildCountry(country, context.travel_links));
        const path = `/quests/country/${country.countryAlias}`;
        const dependency = hash({ kind: 'country', country, hubDependency });
        const { entry } = cachedModel(dependency, { kind: 'country', locale: 'ru', path },
          () => ({ entry: buildCountry(country, context.travel_links) }));
        return holdPage(spool, entry, incremental);
      });
      scoreCohort(cities, 'city', 'ru', countries, spool, incremental);
      scoreCohort(countryPages, 'country', 'ru', countries, spool, incremental);
      const landings = [...cities, ...countryPages];
      // A landing's source identity includes its selected quest revisions. Content
      // hashes also include the cohort verdict; a sibling edit can change robots.
      for (const held of landings) {
        const page = held.entry;
        const selected = page.kind === 'city'
          ? cityGroups.find((city) => `/quests/${city.segment}` === page.canonical_path).quests
          : countries.find((country) => country.countryCode === page.country_code).quests;
        page.source_revision = hash(selected.map((quest) => {
          const route = questRouteKey(quest);
          return byIdentity.get(`${route.cityId}/${route.questId}`).source_revision;
        }));
        page.content_revision = hash({ page: releasePage(held).page, quality: page.quality });
      }
      const catalog = snapshot.catalog.map(projectQuestDiscoveryRow);
      if (catalog.some((quest) => !quest)) throw new Error('Invalid public discovery metadata');
      discovery = { catalog, preview: selectPopularQuests(catalog, 8),
        travel_graph: buildTravelLinkGraphs(context.travel_links, snapshot.catalog, promoBundles),
        cities: cityGroups.map((city) => ({ title: city.cityName, path: `/quests/${city.segment}` })),
        countries: countries.filter(questCountryLandingIsLinkable).map((country) => ({ title: country.countryName, path: `/quests/country/${country.countryAlias}` })) };
      // Landings are complete here; holding them through four more locale passes
      // kept ~20 MB live and pushed the builder past its heap (OOM, 05.12.2026).
      landings.forEach(emit);
      spool.clear();
    }
    // RU is complete only after city/country landings and travel graph; every
    // other locale only after its whole scored cohort has been emitted.
    source.completeLocale?.(locale);
  }
  return discovery;
}

function buildQuestWebProjection(snapshot, catalogs) {
  const pages = [];
  const discovery = projectQuestWeb({ header: snapshot, bundles: (locale) => snapshot.bundles?.[locale] }, catalogs, (page) => pages.push(page));
  return { schema_version: 2, pages, discovery };
}

module.exports = { buildQuestWebProjection, projectQuestWeb, publicPageText, introModel, formatQuestDuration, assertDistinctCityLandingMeta, assertPublicPageWithinBound, MAX_PUBLIC_PAGE_BYTES, LOCALES };
