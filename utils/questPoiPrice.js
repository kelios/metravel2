'use strict';
/* global module */

/**
 * Чем подписать цену у точки квеста (#5290).
 *
 * «Билеты» — слово про музей. У привала в кафе поле цены тоже заполнено («вход
 * свободный, оплата по меню»), и подпись «Билеты» рядом с ним сбивает с толку.
 * Правило одно для карточки шага, страницы города и SSG-текста квеста: музей —
 * `ticket`, любое другое место — нейтральное `price`. Неизвестный тип места —
 * тоже `price`.
 *
 * Принимает и сырой `poi_info` бэкенда (`is_museum`), и адаптированный (`isMuseum`).
 */
function questPoiPriceKind(poi) {
  return poi && typeof poi === 'object' && Boolean(poi.is_museum ?? poi.isMuseum) ? 'ticket' : 'price';
}

module.exports = { questPoiPriceKind };
