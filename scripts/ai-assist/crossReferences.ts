/**
 * Ссылки на другие материалы в тексте источника (#4208, п.1).
 *
 * Отбор по упоминанию места читает весь текст источника (`mentionsInIndex`, `app.ts`). В конце статьи стоит
 * блок «что рядом и похожие маршруты»: названия других материалов сайта с пояснением. Маршрут по
 * Люксембургу заканчивается строкой «Зимний Дрезден и Бастай — те же песчаниковые скалы, но в Саксонской
 * Швейцарии» — и на «Пеший маршрут в Саксонской Швейцарии» он вставал в подсказку материалом места, первым
 * (lv139). Место в такой фразе — место другого материала, а не этого.
 *
 * Признак ссылки — не заголовок блока (авторы пишут его по-разному: «Смотрите также», «Что рядом», «Ещё по
 * теме», «Эта поездка разбита на три части»), а само название: фраза несёт начало заголовка другого материала
 * индекса — до первого разделителя («Зимний Дрезден и Бастай: что посмотреть» — «Зимний Дрезден и Бастай»). Начало
 * из одного-двух слов («Минск», «Квест по») ссылкой не считается: так начинается обычная фраза о городе.
 */

const MIN_HEAD_WORDS = 3
const MIN_HEAD_CHARS = 12

const fold = (value: string): string => value.toLowerCase().replace(/\s+/g, ' ').trim()

/** Начало заголовка до первого разделителя; `null` — слишком короткое, чтобы отличить ссылку от обычной фразы. */
const headOf = (title: string): string | null => {
  const head = fold(title.split(/\s*(?::|\||—|–| - |\.\s)/u)[0] ?? '')
  return head.length >= MIN_HEAD_CHARS && head.split(' ').length >= MIN_HEAD_WORDS ? head : null
}

export type ReferenceHeads = ReadonlyArray<{ key: string; head: string }>

/** Начала заголовков всех материалов индекса; `key` — ключ материала `type:id`, чтобы не считать ссылкой свой заголовок. */
export const referenceHeads = (titles: Iterable<readonly [key: string, title: string]>): ReferenceHeads => {
  const seen = new Set<string>()
  const heads: Array<{ key: string; head: string }> = []
  for (const [key, title] of titles) {
    const head = headOf(String(title ?? ''))
    if (!head || seen.has(`${key}\n${head}`)) continue
    seen.add(`${key}\n${head}`)
    heads.push({ key, head })
  }
  return heads
}

/** Начало заголовка стоит в тексте целыми словами: «Несвиж и Мир» — не «Несвиж и Мирский замок». */
const namesHead = (text: string, head: string): boolean => {
  for (let at = text.indexOf(head); at >= 0; at = text.indexOf(head, at + 1)) {
    if (!/[\p{L}\p{N}]$/u.test(text.slice(0, at)) && !/^[\p{L}\p{N}]/u.test(text.slice(at + head.length))) return true
  }
  return false
}

/** Текст источника `own` без фраз, которые называют другой материал сайта. Порядок и остальные фразы сохраняются. */
export const withoutReferences = (text: string, own: string, heads: ReferenceHeads): string => {
  // Части одной серии начинаются одинаково («Поездка в Польшу: часть 1» и «…часть 2»): своё начало — не ссылка.
  const mine = new Set(heads.filter((entry) => entry.key === own).map((entry) => entry.head))
  return String(text ?? '')
    .split(/(?<=[.!?…])\s+/u)
    .filter((sentence) => {
      const folded = fold(sentence)
      return !heads.some((entry) => entry.key !== own && !mine.has(entry.head) && namesHead(folded, entry.head))
    })
    .join(' ')
}
