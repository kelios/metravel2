/* global module, require */

const { buildQuestCityPicker } = require('./questCityPicker');

// Approved RU editorial copy (#4362, #4323, #4324), shared with the public
// projection. Non-RU interfaces retain their existing localized catalog copy.
const QUEST_CITY_WALK_LEAD = 'Это самостоятельная прогулка по городу, а не квест-комната. Выберите маршрут по времени и возрасту. Начать можно бесплатно; в карточке квеста видно, что доступно гостю.';
const QUEST_CITY_FIRST_CHOICE_HEADING = 'Какой квест выбрать первым?';
const QUEST_CITY_FIRST_CHOICE_CTA = 'Открыть квест';

const FIRST_CHOICES = Object.freeze({
  gomel: [
    ['19', 'gomel-kids-lost-playbill', 7, 45, 'С детьми, если есть около часа: “Афиша, с которой убежали герои” — 7 точек, около 45 минут'],
    ['19', 'gomel-palace', 10, 90, 'Если хотите прогулку подольше: “Дворец Румянцевых и Паскевичей” — 10 точек, около 1 ч 30 мин'],
  ],
  baranovichi: [
    ['61', 'baranovichi-kids-iron-horse', 9, 75, 'С детьми: “Железный конь Дымок” — 9 точек, около 1 ч 15 мин'],
    ['61', 'baranovichi-dva-goroda', 9, 140, 'Для первой длинной прогулки: “Город на пересечении двух дорог” — 9 точек, около 2 ч 20 мин'],
  ],
  mogilev: [
    ['14', 'mogilev-kids-lion-ball', 6, 50, 'С детьми, если есть около часа: “Львёнок и укатившийся мяч” — 6 точек, около 50 минут'],
    ['14', 'mogilev-stargazer', 8, 90, 'Если хочется погулять подольше: “В гостях у Звездочёта” — 8 точек, около 1 ч 30 мин'],
  ],
});

function buildQuestCityFirstChoices(city, { includeExpansion = false } = {}) {
  const segment = city?.segment;
  if (segment !== 'gomel' && !includeExpansion) return [];
  const copy = Object.hasOwn(FIRST_CHOICES, segment) ? FIRST_CHOICES[segment] : [];
  if (!copy.length) return [];
  const { entries } = buildQuestCityPicker(city);
  // Only serve the approved recommendation when its route and measured facts
  // still match the public catalog. If one disappears, fall back to the picker.
  return copy.every(([cityId, slug, points, minutes]) => entries.some((entry) =>
    entry.cityId === cityId && entry.questId === slug && entry.points === points && entry.durationMin === minutes))
    ? copy.map(([cityId, slug, , , label]) => ({ path: `/quests/${cityId}/${slug}`, label }))
    : [];
}

module.exports = {
  QUEST_CITY_WALK_LEAD, QUEST_CITY_FIRST_CHOICE_HEADING, QUEST_CITY_FIRST_CHOICE_CTA,
  buildQuestCityFirstChoices,
};
