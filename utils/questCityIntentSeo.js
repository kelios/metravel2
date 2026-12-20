/* global module, require */

const { hasBikeQuestTag } = require('./questTags');

const DATIVE = Object.freeze({
  gomel: 'Гомелю', mogilev: 'Могилёву', baranovichi: 'Барановичам',
  bobruisk: 'Бобруйску', pinsk: 'Пинску', minsk: 'Минску', grodno: 'Гродно',
  vitebsk: 'Витебску', brest: 'Бресту',
});

function questCityIntentDescriptionParts(segment, cityName, countryName) {
  // The head builder must retain a disambiguation path for same-named cities.
  // Quoted apposition in the generic fallback avoids guessing grammatical cases.
  const curated = Object.hasOwn(DATIVE, segment) ? DATIVE[segment] : null;
  const place = !countryName && curated ? curated : `городу «${cityName}»${countryName ? ` (${countryName})` : ''}`;
  return [
    `Выберите маршрут с заданиями по ${place}.`,
    'Прогулка на улице, без гида и бронирования, в любой день.',
    'Начать можно бесплатно.',
    'Смотрите время и точки на карте.',
  ];
}

function hasQuestCityWalkIntent(city) {
  // Hel has specifically reviewed multimodal guidance. A cycling-only city
  // is not described as an on-foot walk, even in a search snippet.
  return city?.segment !== 'hel'
    && Array.isArray(city?.quests)
    && city.quests.some((quest) => !hasBikeQuestTag(quest?.tags));
}

module.exports = { questCityIntentDescriptionParts, hasQuestCityWalkIntent };
