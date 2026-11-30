/* global module */

// Статья-маршрут автора MeTravel по городу, ключ — сегмент хаба. Пишется сюда
// только опубликованная статья о самом городе (сверка `/api/travels/?search=`).
// Опора — id: проекция ищет статью по id в опубликованном снимке и берёт оттуда
// текущий slug, поэтому переименование статьи не роняет ссылку из серверного
// HTML; slug — адрес для приложения, старый slug бэк отдаёт 301 и резолвит
// (`/travels/resolve-slug/`).
//
// Отдельный модуль (#3524): реестр читают и выбор квеста (ленивый чанк,
// `utils/questCityPicker.js`), и раздел «Путешествия» хаба в чанке маршрута,
// который не должен тянуть модель выбора (ROUTE-BUNDLE-001).
const QUEST_CITY_ROUTE_ARTICLES = Object.freeze({
  gomel: Object.freeze({ id: 658, slug: 'gomel-chto-posmotret-za-odin-den' }),
  mogilev: Object.freeze({ id: 154, slug: 'mogilev-chto-posmotret-za-vykhodnye' }),
});

function questCityRouteArticle(segment) {
  const key = String(segment || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(QUEST_CITY_ROUTE_ARTICLES, key) ? QUEST_CITY_ROUTE_ARTICLES[key] : null;
}

module.exports = { QUEST_CITY_ROUTE_ARTICLES, questCityRouteArticle };
