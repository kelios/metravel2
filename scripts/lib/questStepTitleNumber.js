'use strict'

/**
 * scripts/lib/questStepTitleNumber.js
 * Порядковый префикс в названии точки квеста (#5271).
 *
 * Номер точки рисует интерфейс — по позиции в маршруте: кружок карточки шага,
 * список точек, печать, маркер карты. Номер, вписанный автором в `title`
 * («2. Букет у каменного бортика»), выходит рядом вторым: «2 | 2. Букет…».
 * Поэтому в названии его быть не должно — ни в русском источнике, ни в
 * переводе.
 *
 * Правило отличает порядковый префикс от числа, с которого название начинается
 * по смыслу. Префикс — это одна-две цифры, затем точка или скобка, затем пробел
 * и текст: «7. Логово», «7) Логово». Не префикс:
 *   - «1812 год», «33 коровы», «61 метр и опоры…» — после числа нет точки/скобки;
 *   - «1812. Пожар Москвы» — в маршруте не бывает сотой точки, три и более цифр
 *     читаются как год или величина;
 *   - «3.14 и другие числа», «1.05 — день труда» — после точки нет пробела.
 * Название, которое законно начинается с «12. …», оформляется исключением в
 * `scripts/quest-step-numbering-allow.json` с причиной.
 *
 * Определение одно на всех: скан `scan-quest-step-numbering.js`, структурную
 * проверку перевода (`questTranslation/checks.js`) и механический срез
 * `quest:translate fix-title-numbers`. Разойдись оно — срез убирал бы не то,
 * что запрещает гейт.
 */

const ORDINAL_PREFIX = /^(\s*)(\d{1,2})([.)])(\s+)(?=\S)/u

/**
 * Порядковый префикс названия: `{ number, prefix, rest }` либо `null`.
 * `prefix` — срезаемое начало строки как есть, `rest` — название без него.
 */
function leadingOrdinal(title) {
  const text = typeof title === 'string' ? title : ''
  const match = ORDINAL_PREFIX.exec(text)
  if (!match) return null
  return { number: Number(match[2]), prefix: match[0], rest: text.slice(match[0].length) }
}

/** Название без порядкового префикса; без префикса — как есть. */
function stripLeadingOrdinal(title) {
  const found = leadingOrdinal(title)
  return found ? found.rest : title
}

module.exports = { ORDINAL_PREFIX, leadingOrdinal, stripLeadingOrdinal }
