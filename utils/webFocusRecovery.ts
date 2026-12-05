/**
 * Возврат потерянного фокуса на web (#3687, #3699, #3706).
 *
 * Когда сфокусированный элемент исчезает из DOM (кнопка «Показать ещё» после
 * последней страницы, «К подборке мест» при выходе из подробностей) или
 * становится недоступным, браузер переносит фокус на `<body>`, и человек с
 * клавиатуры начинает обход страницы с начала. Экран, который сам убрал
 * элемент, возвращает фокус на ближайшую осмысленную цель.
 *
 * Фокус переносится только если он действительно потерян: если человек уже
 * ушёл в другое поле, его не трогаем. На native документа нет — функции ничего
 * не делают.
 */
export type WebFocusTarget = { focus?: (options?: FocusOptions) => void } | null | undefined

export function isWebFocusLost(): boolean {
  if (typeof document === 'undefined') return false
  const active = document.activeElement
  return !active || active === document.body || active === document.documentElement
}

/** Фокусирует первую существующую цель, если фокус сейчас потерян. */
export function recoverWebFocus(...targets: WebFocusTarget[]): boolean {
  if (!isWebFocusLost()) return false
  for (const target of targets) {
    if (typeof target?.focus !== 'function') continue
    target.focus()
    if (!isWebFocusLost()) return true
  }
  return false
}
