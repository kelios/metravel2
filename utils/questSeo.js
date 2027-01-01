/* global module, require */

const questSeoRu = require('../i18n/locales/ru/questSeo.json');
const { questCityIntentDescriptionParts } = require('./questCityIntentSeo');
const { selectPluralCategory } = require('../i18n/pluralRules');
const { SEO_TITLE_MAX_LENGTH, SEO_TITLE_SUFFIX, buildSeoTitle } = require('./seoText');

const DEFAULT_QUEST_SEO_LOCALE = 'ru-RU';

function interpolateTranslation(template, params = {}) {
  return String(template).replace(/\{\{(\w+)\}\}/g, (_, key) =>
    params[key] == null ? '' : String(params[key]));
}

function defaultTranslate(key, params = {}) {
  const resourceKey = String(key).replace(/^seo:/, '');
  return interpolateTranslation(questSeoRu[resourceKey] || key, params);
}

// Набор форм числа — семейство `<ключ>_one/_few/_many/_other` (#2238); без
// переданного `translatePlural` (SSG-генератор) форму выбирают правила RU.
function defaultTranslatePlural(key, count, params = {}, locale = DEFAULT_QUEST_SEO_LOCALE) {
  const resourceKey = String(key).replace(/^seo:/, '');
  const form = questSeoRu[`${resourceKey}_${selectPluralCategory(count, locale)}`];
  return interpolateTranslation(form || questSeoRu[resourceKey] || key, { ...params, count });
}

const SEO_DESCRIPTION_MAX_ENCODED_LENGTH = 160;

function normalizeText(value, fallback = '') {
  return String(value || fallback)
    .replace(/\s+/g, ' ')
    .trim();
}

// Префикс названия до «: » или « — », который называет город, снимается, остаток
// начинается с заглавной; иначе название остаётся целиком (#3332). Город без
// разделителя — часть фразы: «Витебск как галерея: …» не превращается в «как галерея: …».
function stripCityHeadPrefix(title, isCityPrefix) {
  const text = normalizeText(title);
  const match = /^(.+?)(?::\s+|\s+[—–]\s+)(.+)$/u.exec(text);
  if (!match || !isCityPrefix(match[1])) return text;
  const rest = match[2].trim();
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

function isBareCityPrefix(prefix, ...cityNames) {
  const value = prefix.toLowerCase();
  return cityNames.some((name) => Boolean(name) && value === name.toLowerCase());
}

function buildBrandedSeoTitle(base, maxLength = SEO_TITLE_MAX_LENGTH) {
  return buildSeoTitle(normalizeText(base), maxLength);
}

// Имя города для заголовка выдачи: «д.Вашково (Ушачского района)» → «Вашково».
// Тип населённого пункта и уточнение района ответа на запрос не дают, а бюджет
// в 60 символов съедают.
function questCitySerpLabel(cityName) {
  return normalizeText(cityName)
    .replace(/\s*\([^)]*\)\s*/gu, ' ')
    // Тип пункта — целым словом: «Озерово» не теряет начало, «деревня X» не даёт
    // «деревня деревня X» в сниппете.
    .replace(/^(?:(?:урочище|болото|озеро|деревня|село)\s+|(?:оз|д|г|с)\.\s*)/iu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

// #4364: город без названия на локали сервер отдаёт по-русски. Заголовок квеста
// на локали написан без кириллицы, а имя города — кириллицей: имя не переведено,
// и в сниппет латинской страницы оно попало бы русским префиксом («Хельсинки —
// Helsinki Quest: …»). Украинское и белорусское «Женева» совпадает с русским по
// праву, поэтому сравнивается письменность, а не само написание.
const CYRILLIC = /[\u0400-\u04FF]/u;
function isCityNameInOtherScript(cityName, localizedTitle) {
  const city = normalizeText(cityName);
  const title = normalizeText(localizedTitle);
  return Boolean(city && title) && CYRILLIC.test(city) && !CYRILLIC.test(title);
}

// Называет ли заголовок квеста свой город. В заголовках город стоит в косвенном
// падеже — «Квест по Пинску», «Квест по Гервятам», «Квест по Лунинцу», — поэтому
// сравниваем по корню каждого слова названия города, а не по точному вхождению.
// Из 165 квестов каталога 145 называют город сами, и префикс им был бы повтором.
function questTitleNamesCity(title, cityLabel) {
  const haystack = normalizeText(title).toLowerCase();
  if (!haystack) return false;

  return cityLabel
    .toLowerCase()
    .split(/[\s-]+/u)
    .filter((word) => word.length >= 3)
    .some((word) => haystack.includes(word.slice(0, Math.max(3, word.length - 2))));
}

function encodedAttributeLength(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .length;
}

function clampMetaDescription(value, maxEncodedLength = SEO_DESCRIPTION_MAX_ENCODED_LENGTH) {
  const normalized = normalizeText(value);
  if (!normalized || encodedAttributeLength(normalized) <= maxEncodedLength) return normalized;

  let low = 0;
  let high = normalized.length;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (encodedAttributeLength(normalized.slice(0, middle)) <= maxEncodedLength) low = middle;
    else high = middle - 1;
  }

  const slice = normalized.slice(0, low);
  const lastSpace = slice.lastIndexOf(' ');
  const clipped = lastSpace >= Math.floor(low * 0.7) ? slice.slice(0, lastSpace) : slice;
  return clipped.replace(/[\s.,;:!?·–—-]+$/u, '').trim();
}

// Описание собирается целыми предложениями: то, что не помещается в лимит,
// опускается целиком, а не обрывается на полуслове («…прямо со»). Обрезка
// остаётся только для первого предложения, если оно само длиннее лимита.
function joinWholeSentences(parts, maxEncodedLength = SEO_DESCRIPTION_MAX_ENCODED_LENGTH) {
  const sentences = parts.map((part) => normalizeText(part)).filter(Boolean);
  if (sentences.length === 0) return '';
  let description = clampMetaDescription(sentences[0], maxEncodedLength);
  if (description !== sentences[0]) return description;
  for (const sentence of sentences.slice(1)) {
    const next = `${description} ${sentence}`;
    if (encodedAttributeLength(next) <= maxEncodedLength) description = next;
  }
  return description;
}

// Первое предложение несёт название квеста, второе — формат (#3284). Формат
// обязателен: если вместе они не влезают, укорачивается название внутри первого
// предложения (с «…»), а не теряется второе. Без этого 65 из 282 квестов каталога
// (названия длиннее ~52 знаков) оставались в сниппете без объяснения формата.
const MIN_CLIPPED_TITLE_LENGTH = 12;

function fitLeadBeforeFormat(renderLead, title, format, maxEncodedLength = SEO_DESCRIPTION_MAX_ENCODED_LENGTH) {
  const lead = renderLead(title);
  const overflow = encodedAttributeLength(`${normalizeText(lead)} ${normalizeText(format)}`) - maxEncodedLength;
  if (overflow <= 0) return lead;
  const budget = encodedAttributeLength(title) - overflow - 1; // 1 — место под «…»
  if (budget < MIN_CLIPPED_TITLE_LENGTH) return lead;
  return renderLead(`${clampMetaDescription(title, budget)}…`);
}

function formatDuration(durationMin, translate) {
  const minutesTotal = Number(durationMin) || 0;
  if (minutesTotal <= 0) return '';
  const hours = Math.floor(minutesTotal / 60);
  const minutes = minutesTotal % 60;
  if (hours <= 0) return translate('seo:utils.questSeo.value1_min_7c081c0f', { value1: minutes });
  return minutes > 0 ? translate('seo:utils.questSeo.value1_ch_value2_min_a31b9fed', { value1: hours, value2: minutes }) : translate('seo:utils.questSeo.value1_ch_d6644461', { value1: hours });
}

// Сниппет открывается типом пункта или маршрута («деревня …», «пеший маршрут …»),
// а начало описания должно быть с заглавной.
function capitalizeFirst(value) {
  const text = String(value || '');
  return text ? `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}` : text;
}

function firstPublicSentence(value) {
  const paragraph = String(value || '').split(/\n{2,}/u)[0] || '';
  const text = normalizeText(paragraph);
  if (!text) return '';
  const match = text.match(/^[\s\S]+?[.!?…](?=\s|$)/u);
  return match ? match[0].trim() : text;
}

// «д.Вашково (Ушачского района)» → «деревня Вашково», а не «Город д.Вашково».
// Город без типа населённого пункта остаётся самим именем: «Краков», не «Город Краков».
function questPlaceLabel(cityName, translate) {
  const raw = normalizeText(cityName);
  const label = questCitySerpLabel(raw);
  if (!label) return '';
  if (/^(?:д\.\s*|деревня\s+)/iu.test(raw)) return translate('seo:utils.questSeo.settlementVillage', { value1: label });
  if (/^(?:с\.\s*|село\s+)/iu.test(raw)) return translate('seo:utils.questSeo.settlementSelo', { value1: label });
  if (/^урочище\s+/iu.test(raw)) return translate('seo:utils.questSeo.settlementTract', { value1: label });
  if (/^(?:озеро\s+|оз\.\s*)/iu.test(raw)) return translate('seo:utils.questSeo.settlementLake', { value1: label });
  return label;
}

function buildQuestSeoMetadata({
  title,
  cityName,
  points,
  durationMin,
  bike = false,
  checkHours = false,
  summary,
  translate = defaultTranslate,
  translatePlural,
  locale = DEFAULT_QUEST_SEO_LOCALE,
} = {}) {
  const pluralize = translatePlural
    || (translate === defaultTranslate
      ? (key, count, params) => defaultTranslatePlural(key, count, params, locale)
      : (key, count, params) => translate(key, { ...params, count }));
  const questTitle = normalizeText(title, translate('seo:utils.questSeo.gorodskoy_kvest_2737d6fc'));
  // #4364: одно правило для SSG-проекции и клиентского head — непереведённое имя
  // города не входит в title и сниппет нерусской страницы. Русская страница
  // сохраняет город и при латинском названии квеста.
  const city = !/^ru(?:-|$)/iu.test(String(locale || '')) && isCityNameInOtherScript(cityName, title)
    ? ''
    : normalizeText(cityName);
  // SEO-QUESTS #1756: заголовок больше не открывается формулой «<Город>: что
  // посмотреть». Замер GSC 05.08–01.09.2026 показал, что кластер «что посмотреть
  // / куда сходить / достопримечательности» на сайте держат статьи /travels
  // (1 181 показ, 48 кликов, ср. позиция 14,7), а квест-URL стоят в нём на 65-й
  // позиции и за 28 дней не дали ни одного клика. Вдобавок формула сталкивала
  // детальную страницу с посадочной города: 19 запросов выставляли оба URL
  // сразу — 411 показов из 845, половину видимости раздела. Заголовок строится
  // вокруг названия квеста, город добавляется только когда название молчит о нём.
  const cityLabel = questCitySerpLabel(city);
  const searchTitle = cityLabel && !questTitleNamesCity(questTitle, cityLabel)
    ? translate('seo:utils.questSeo.city_prefixed_quest_title', { value1: cityLabel, value2: questTitle })
    : questTitle;
  const shortTitle = stripCityHeadPrefix(questTitle, (prefix) => isBareCityPrefix(prefix, city, cityLabel));

  // Сниппет называет реальный вид маршрута и населённый пункт, а не шаблон
  // «Город X: бесплатный пеший маршрут» на все квесты. Если есть публичный
  // текст квеста, он идёт следом; самостоятельный формат (#3284) остаётся,
  // пока влезает в бюджет целиком.
  const place = questPlaceLabel(city, translate);
  const route = translate(bike ? 'seo:utils.questSeo.routeBike' : 'seo:utils.questSeo.routeFoot');
  const own = firstPublicSentence(summary);
  const quotedTitle = city ? shortTitle : questTitle;
  const renderLead = (body) => capitalizeFirst(renderLeadText(body));
  const renderLeadText = (body) => {
    if (own) {
      return place
        ? translate('seo:utils.questSeo.placeRouteOwn', { value1: place, value2: route, value3: body })
        : translate('seo:utils.questSeo.routeOwn', { value1: route, value2: body });
    }
    return place
      ? translate('seo:utils.questSeo.placeRouteTitle', { value1: place, value2: route, value3: body })
      : translate('seo:utils.questSeo.routeTitle', { value1: route, value2: body });
  };
  const format = translate(checkHours ? 'seo:utils.questSeo.selfGuidedHours' : 'seo:utils.questSeo.selfGuided');
  const descriptionParts = [fitLeadBeforeFormat(renderLead, own || quotedTitle, format), format];
  const pointsCount = Number(points) || 0;
  if (pointsCount > 0) {
    descriptionParts.push(`${pointsCount} ${pluralize('seo:utils.questSeo.pointNoun', pointsCount)}.`);
  }
  const duration = formatDuration(durationMin, translate);
  if (duration) descriptionParts.push(translate('seo:utils.questSeo.primerno_value1_cc8b37aa', { value1: duration }));

  return {
    title: buildBrandedSeoTitle(searchTitle),
    description: joinWholeSentences(descriptionParts),
  };
}

// #3236: посадочная города `/quests/<город>` — head из одного источника для
// SSR-проекции и клиентского экрана. Шаблон «Городские квесты: <Город> —
// прогулки с заданиями» отличался между 232 городами только именем; заголовок
// и описание теперь несут то, что есть только у этого города: реальные места
// его маршрутов, названия квестов и соседние города. Формулу «что посмотреть»
// держат статьи /travels (#1756), в описании города её нет.
const CITY_LANDING_TITLE_PLACES = 2;
const CITY_LANDING_DESCRIPTION_QUESTS = 3;
const CITY_LANDING_NEARBY = 4;
const CITY_LANDING_PLACE_MAX_LENGTH = 30;
const CITY_LANDING_PLACE_MAX_WORDS = 4;

// Заголовок точки в квесте — чаще авторская загадка («Знак терпения», «Король,
// который показал пальцем») или родовое слово («Холм», «Двор», «Колокол»), чем
// имя места. Метка места проходит два условия:
// 1. голова заголовка подтверждена адресом точки — каждое значимое слово
//    («Башня Шоломона») встречается в её location («Башня Шоломона
//    (Salamon-torony), Salamontorony utca»);
// 2. в ней есть имя собственное: слово с заглавной не в начале или число
//    («Площадь Дам», «Свято-Духов собор», «Нотр-Дам», «Форт 45»). Одиночное
//    слово этого признака не несёт: «Синтагма» и «Колокол» по написанию не
//    различить, а «Колокол» подтверждается адресом «у Колокольной башни».
// Остальное заголовок не получает: «квесты-прогулки с заданиями» честнее
// «квесты-прогулки — Холм».
const OPTIONAL_PLACE_MARK = /по\s+желанию/iu;
const PLACE_HEAD_BREAK = /\s+[—–-]\s+|:\s|,\s|\s\(/u;
const PROPER_NAME_MARK = /[\s-]«?\p{Lu}|\p{N}/u;
const QUEST_WORD = /^(?:квест|квэст|quest)$/iu;

function placeWords(value) {
  return normalizeText(value).toLowerCase().match(/[\p{L}\p{N}-]+/gu) || [];
}

function wordStem(word) {
  return word.slice(0, Math.max(4, word.length - 2));
}

function questCityLandingPlaceLabel(place) {
  const title = normalizeText(place?.title);
  const location = normalizeText(place?.location);
  if (!title || OPTIONAL_PLACE_MARK.test(title)) return '';
  const head = title.split(PLACE_HEAD_BREAK)[0].trim();
  const words = placeWords(head);
  if (!head || head.length > CITY_LANDING_PLACE_MAX_LENGTH || words.length === 0 || words.length > CITY_LANDING_PLACE_MAX_WORDS) return '';
  if ((head.match(/«/gu) || []).length !== (head.match(/»/gu) || []).length) return '';
  const haystack = location.toLowerCase();
  const significant = words.filter((word) => word.length >= 4);
  if (location && (significant.length === 0 || !significant.every((word) => haystack.includes(wordStem(word))))) return '';
  return PROPER_NAME_MARK.test(head) ? head : '';
}

/** Реальные места маршрутов города в порядке `walk.places`, без повторов и самого города. */
function questCityLandingPlaceLabels(places, cityName) {
  const cityLabel = questCitySerpLabel(cityName).toLowerCase();
  const labels = [];
  for (const place of Array.isArray(places) ? places : []) {
    const label = questCityLandingPlaceLabel(place);
    if (!label || label.toLowerCase() === cityLabel) continue;
    if (labels.some((known) => known.toLowerCase() === label.toLowerCase())) continue;
    labels.push(label);
  }
  return labels;
}

// «Минск: звезда над батлейкой» и «Квест по Минску: звезда над батлейкой» на
// странице Минска — это «Звезда над батлейкой»: город уже открывает описание.
// Кроме самого города («Минск:») снимается «Квест <предлог> <город>».
// «Витебск как галерея: …», «Квест по дворикам Минска: …» и «Велоквест из
// Гродно: …» несут смысл и остаются целиком.
function questLandingQuestTitle(title, cityLabel) {
  if (!cityLabel) return normalizeText(title);
  return stripCityHeadPrefix(title, (prefix) => {
    const words = prefix.split(/\s+/u);
    return isBareCityPrefix(prefix, cityLabel)
      || (words.length === 3 && QUEST_WORD.test(words[0]) && questTitleNamesCity(words[2], cityLabel));
  });
}

function buildQuestCityLandingMeta({
  cityName,
  walkIntentSegment,
  countryName,
  questTitles = [],
  places = [],
  nearbyCityNames = [],
  translate = defaultTranslate,
  translatePlural,
  locale = DEFAULT_QUEST_SEO_LOCALE,
} = {}) {
  const pluralize = translatePlural
    || (translate === defaultTranslate
      ? (key, count, params) => defaultTranslatePlural(key, count, params, locale)
      : (key, count, params) => translate(key, { ...params, count }));
  const serpLabel = questCitySerpLabel(cityName);
  const country = normalizeText(countryName);
  const cityLabel = country
    ? translate('seo:utils.questSeo.cityLandingWithCountry', { value1: serpLabel, value2: country })
    : serpLabel;
  if (walkIntentSegment && /^ru(?:-|$)/i.test(locale) && serpLabel) {
    return {
      title: buildBrandedSeoTitle(`${cityLabel}: городские квесты-прогулки с заданиями`),
      description: joinWholeSentences(questCityIntentDescriptionParts(walkIntentSegment, serpLabel, country)),
    };
  }

  const placeLabels = questCityLandingPlaceLabels(places, cityName).slice(0, CITY_LANDING_TITLE_PLACES);
  const titleCandidates = placeLabels
    .map((_, index) => translate('seo:utils.questSeo.cityLandingTitle', {
      value1: cityLabel, value2: placeLabels.slice(0, placeLabels.length - index).join(', '),
    }));
  titleCandidates.push(translate('seo:utils.questSeo.cityLandingTitleBare', { value1: cityLabel }));
  const titleBase = titleCandidates.find((candidate) =>
    normalizeText(candidate).length + SEO_TITLE_SUFFIX.length <= SEO_TITLE_MAX_LENGTH)
    || titleCandidates[titleCandidates.length - 1];

  const sortedTitles = questTitles
    .map((title) => normalizeText(title))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, locale));
  const count = sortedTitles.length;
  const countPhrase = pluralize('seo:utils.questSeo.cityLandingQuestCount', count);
  const quoted = sortedTitles.map((title) =>
    translate('seo:utils.questSeo.cityLandingQuotedTitle', { value1: questLandingQuestTitle(title, serpLabel) }));
  const renderLead = (shown) => {
    if (shown === 0) return translate('seo:utils.questSeo.cityLandingLead', { value1: cityLabel, value2: countPhrase });
    const list = quoted.slice(0, shown).join(', ');
    return translate('seo:utils.questSeo.cityLandingLeadQuests', {
      value1: cityLabel,
      value2: countPhrase,
      value3: shown < quoted.length ? translate('seo:utils.questSeo.cityLandingMoreQuests', { value1: list }) : list,
    });
  };
  const format = translate('seo:utils.questSeo.selfGuided');
  const fits = (parts) => encodedAttributeLength(parts.map((part) => normalizeText(part)).join(' ')) <= SEO_DESCRIPTION_MAX_ENCODED_LENGTH;

  let lead = renderLead(0);
  for (let shown = Math.min(quoted.length, CITY_LANDING_DESCRIPTION_QUESTS); shown > 0; shown -= 1) {
    if (fits([renderLead(shown), format])) {
      lead = renderLead(shown);
      break;
    }
  }
  const descriptionParts = [lead, format];
  const nearby = nearbyCityNames.map((name) => questCitySerpLabel(name)).filter(Boolean).slice(0, CITY_LANDING_NEARBY);
  for (let shown = nearby.length; shown > 0; shown -= 1) {
    const sentence = translate('seo:utils.questSeo.cityLandingNearby', { value1: nearby.slice(0, shown).join(', ') });
    if (fits([...descriptionParts, sentence])) {
      descriptionParts.push(sentence);
      break;
    }
  }

  return {
    title: buildBrandedSeoTitle(titleBase),
    description: joinWholeSentences(descriptionParts),
  };
}

module.exports = {
  buildBrandedSeoTitle,
  buildQuestCityLandingMeta,
  buildQuestSeoMetadata,
  clampMetaDescription,
  encodedAttributeLength,
  isCityNameInOtherScript,
  questCityLandingPlaceLabels,
};
