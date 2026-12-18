/* global module, require */

// Выбор квеста на хабе города `/quests/<город>` (#3522): кому подходит маршрут и
// сколько он идёт. Модель одна для SSR-проекции (`scripts/lib/questWebProjection.js`)
// и для экрана приложения (`components/quests/QuestCityPicker.tsx`), поэтому
// серверный HTML и страница после гидратации отвечают одинаково.
//
// Возраст — только из тегов аудитории квеста (#3276), длина — из `duration_min`.
// Квест без возрастного тега возраста не получает: модель его не придумывает.

const { questRouteKey } = require('./questCityAlias');
const { enabledQuestTags } = require('./questTags');
const { QUEST_CITY_ROUTE_ARTICLES, questCityRouteArticle } = require('./questCityRouteArticles');

// Порядок = приоритет, как `AGE_CATEGORIES` в `utils/questAudience.ts`: точный
// возраст сильнее общих `teens` / `kids`. Паритет держит тест модели.
const QUEST_PICKER_AGE_IDS = Object.freeze(['age-5-7', 'age-8-10', 'age-11-14', 'teens', 'kids']);

// Подписи — те же ключи, что у бейджа возраста на карточке (`questAudience`).
// Все ключи модуля пишутся целым литералом: веб-сборка заменяет на перевод
// только литерал (`i18n/babel-inline-plugin.js`), склеенный ключ там пуст.
const AGE_LABEL_KEYS = Object.freeze({
  'age-5-7': 'sharedStatic:utils.questAudience.5_7_let_f64c26fe',
  'age-8-10': 'sharedStatic:utils.questAudience.8_10_let_bdff38ff',
  'age-11-14': 'sharedStatic:utils.questAudience.11_14_let_367abbcf',
  teens: 'sharedStatic:utils.questAudience.podrostki_5d5fd81c',
  kids: 'sharedStatic:utils.questAudience.dlya_detey_ea3191e9',
});

// Границы корзин в часах: «до 1 ч», «1–2 ч», «больше 2 ч».
const QUEST_PICKER_LENGTH_IDS = Object.freeze(['short', 'medium', 'long']);
const SHORT_MAX_HOURS = 1;
const MEDIUM_MAX_HOURS = 2;

function questPickerAgeId(tags) {
  const enabled = new Set(enabledQuestTags(tags).map((tag) => tag.trim().toLowerCase()));
  return QUEST_PICKER_AGE_IDS.find((id) => enabled.has(id)) || null;
}

function questDurationMin(quest) {
  const value = Number(quest?.durationMin ?? quest?.duration_min);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

function questPickerLengthId(durationMin) {
  if (!(durationMin > 0)) return null;
  if (durationMin <= SHORT_MAX_HOURS * 60) return 'short';
  return durationMin <= MEDIUM_MAX_HOURS * 60 ? 'medium' : 'long';
}

const rank = (list, id) => (id ? list.indexOf(id) : list.length);

/**
 * Строки выбора: младший возраст выше, квест без возраста — после; внутри —
 * от короткого к длинному. Порядок не зависит от языка интерфейса.
 */
function buildQuestCityPicker(city) {
  const entries = (Array.isArray(city?.quests) ? city.quests : []).map((quest) => {
    const route = questRouteKey(quest);
    if (!route) return null;
    const durationMin = questDurationMin(quest);
    const points = Number(quest.points);
    return {
      questId: route.questId,
      cityId: route.cityId,
      title: String(quest.title || '').trim(),
      ageId: questPickerAgeId(quest.tags),
      lengthId: questPickerLengthId(durationMin),
      durationMin,
      points: Number.isFinite(points) && points > 0 ? Math.round(points) : 0,
    };
  }).filter((entry) => entry && entry.title);
  entries.sort((a, b) => rank(QUEST_PICKER_AGE_IDS, a.ageId) - rank(QUEST_PICKER_AGE_IDS, b.ageId)
    || (a.durationMin || Infinity) - (b.durationMin || Infinity)
    || (a.cityId + '/' + a.questId < b.cityId + '/' + b.questId ? -1 : 1));
  const single = entries.length === 1;
  const ageOptions = QUEST_PICKER_AGE_IDS.filter((id) => entries.some((entry) => entry.ageId === id));
  const lengthOptions = QUEST_PICKER_LENGTH_IDS.filter((id) => entries.some((entry) => entry.lengthId === id));
  return {
    entries,
    single,
    // Переключатель нужен, только когда он что-то отсекает.
    ageOptions: !single && ageOptions.length > 0 && entries.some((entry) => entry.ageId !== ageOptions[0]) ? ageOptions : [],
    lengthOptions: !single && lengthOptions.length > 1 ? lengthOptions : [],
    routeArticle: questCityRouteArticle(city?.segment),
  };
}

function resolveQuestCityPickerQuery(query, picker) {
  function read(key, allOptions, offeredOptions) {
    const values = query.getAll(key);
    const canonical = values.length === 1 && allOptions.includes(values[0]) ? values[0] : null;
    // The catalog can be a stale discovery snapshot before the fetch completes.
    // Keep an otherwise valid URL value even when its chip is not currently offered.
    const active = offeredOptions.includes(canonical) ? canonical : null;
    return { active, canonical, invalid: values.length > 0 && canonical === null };
  }
  const age = read('familyAge', QUEST_PICKER_AGE_IDS, picker.ageOptions);
  const length = read('familyTime', QUEST_PICKER_LENGTH_IDS, picker.lengthOptions);
  return { age: age.active, length: length.active, canonicalAge: age.canonical,
    canonicalLength: length.canonical, needsCleanup: age.invalid || length.invalid };
}

function filterQuestCityPicker(entries, selection) {
  const age = selection?.age || null;
  const length = selection?.length || null;
  return entries.filter((entry) => (!age || entry.ageId === age) && (!length || entry.lengthId === length));
}

/**
 * Тексты выбора через переданный переводчик: приложение даёт `translate` /
 * `translatePlural` / `formatInteger` из `@/i18n`, проекция — свой SSG-переводчик.
 * Длительность — `fmt.duration`, общий форматтер `utils/durationFormat.js` (#3525):
 * приложение передаёт `formatQuestDuration` из `utils/travelTime.ts`, проекция —
 * свою обёртку. Модуль сам его не импортирует: второй импортёр в веб-графе даёт
 * форматтеру свой набор чанков-потребителей и перестраивает слияние чанков
 * (ROUTE-BUNDLE-001).
 */
function questCityPickerAgeLabel(ageId, fmt) {
  return ageId && AGE_LABEL_KEYS[ageId] ? fmt.t(AGE_LABEL_KEYS[ageId]) : '';
}

function questCityPickerLengthLabel(lengthId, fmt) {
  if (lengthId === 'short') return fmt.t('quests:app.tabs.quests.city.index.pickerLengthShort', { value1: fmt.formatInteger(SHORT_MAX_HOURS) });
  if (lengthId === 'medium') return fmt.t('quests:app.tabs.quests.city.index.pickerLengthMedium', {
    value1: fmt.formatInteger(SHORT_MAX_HOURS), value2: fmt.formatInteger(MEDIUM_MAX_HOURS) });
  if (lengthId === 'long') return fmt.t('quests:app.tabs.quests.city.index.pickerLengthLong', { value1: fmt.formatInteger(MEDIUM_MAX_HOURS) });
  return '';
}

/**
 * #4189: editorial transport facts for the two verified Hel tours; neither
 * duration nor proximity to a city implies walking for an unrelated quest.
 * Describes the published itinerary only, never the map router's mode.
 */
function questCityTransportText(questId, t, details = false) {
  if (questId === 'hel-fishermen') return t('quests:app.tabs.quests.city.index.helWalking');
  if (questId !== 'hel-jurata-amber') return '';
  return details
    ? t('quests:app.tabs.quests.city.index.helDrivingDetails')
    : t('quests:app.tabs.quests.city.index.helDriving');
}

/** «8-10 лет · 1 ч 20 мин · 8 точек»; у единственного квеста возраст подписан. */
function questCityPickerFacts(entry, fmt, { single = false, showUnknownAge = false } = {}) {
  const age = questCityPickerAgeLabel(entry.ageId, fmt);
  return [
    questCityTransportText(entry.questId, fmt.t),
    age ? (single ? fmt.t('quests:app.tabs.quests.city.index.pickerAgeFact', { value1: age }) : age)
      : showUnknownAge && fmt.t('quests:app.tabs.quests.city.index.pickerAgeUnknown'),
    fmt.duration(entry.durationMin),
    entry.points > 0 ? fmt.tp('shared:screens.tabs.questsShared.pointsCount', entry.points, { value1: fmt.formatInteger(entry.points) }) : '',
  ].filter(Boolean).join(' · ');
}

function questCityPickerTitle(picker, cityName, fmt) {
  return picker.single
    ? fmt.t('quests:app.tabs.quests.city.index.pickerSingleTitle', { value1: cityName })
    : fmt.t('quests:app.tabs.quests.city.index.pickerTitle', { value1: cityName });
}

module.exports = {
  QUEST_PICKER_AGE_IDS,
  QUEST_PICKER_LENGTH_IDS,
  QUEST_CITY_ROUTE_ARTICLES,
  buildQuestCityPicker,
  filterQuestCityPicker,
  resolveQuestCityPickerQuery,
  questPickerAgeId,
  questPickerLengthId,
  questCityPickerAgeLabel,
  questCityPickerLengthLabel,
  questCityPickerFacts,
  questCityTransportText,
  questCityPickerTitle,
};
