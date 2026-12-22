/* global module */

// Пометка «по желанию» в названии точки квеста — на пяти языках контента.
//
// Роль точки (`point_role: optional`) интерфейс подписывает плашкой «Точка по
// желанию». Если автор уже написал это словами в названии, плашка дублирует
// обещание, и её прячут (#2319). Название приходит из API на языке контента, а
// перевод названия — свободный текст: «(по желанию)» становится «— dla
// chętnych», «jeśli chcesz», «if you like». Список ниже собран по названиям
// точек с ролью `optional` во всех квестах и переводах (22.12.2026, 1440
// названий, #5273), а не по догадке; новая формулировка добавляется сюда вместе
// с реальным названием в `__tests__/utils/questOptionalTitleMarker.test.ts`.
//
// Модуль без зависимостей: его читает и приложение
// (`components/quests/questMapPoints.ts`), и может читать node-скрипт проверки
// перевода — правило «что считается пометкой» обязано быть одно.

// Фраза-пометка в любом месте названия. Вызывающий код применяет её только к
// точке с ролью `optional`, поэтому обычная проза с этими словами под запрет
// не попадает.
const OPTIONAL_PHRASE = new RegExp(
  [
    // RU
    'по\\s+желанию',
    'опционально',
    'не\\s*обязательн',
    // BE
    'па\\s+жаданні',
    'неабавязков',
    // UK
    'за\\s+бажанням',
    'необов[\'’ʼ]язков',
    // EN
    '\\boptional\\b',
    '\\bif\\s+you\\s+(?:like|wish|want)\\b',
    // PL
    '\\bopcjonaln(?:ie|y|a|e)\\b',
    'nieobowiązkow[aye]',
    'jeśli\\s+(?:chcesz|masz\\s+ochotę)',
    '\\bdobrowolnie\\b',
  ].join('|'),
  'iu',
);

// Польское «dla chętnych» — пометка только как уточнение в конце названия:
// «Akropol — dla chętnych», «… (dla chętnych)», «… — punkt dla chętnych».
// В прозе («Warsztaty dla chętnych fotografów») это обычные слова.
const POLISH_TRAILING_QUALIFIER = /(?:[—–\-:,(]\s*|\bpunkt\s+)dla\s+chętnych\s*\)?\s*$/iu;

function hasQuestOptionalTitleMarker(title) {
  if (typeof title !== 'string' || !title) return false;
  return OPTIONAL_PHRASE.test(title) || POLISH_TRAILING_QUALIFIER.test(title);
}

module.exports = { hasQuestOptionalTitleMarker };
