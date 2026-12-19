/** Окно после нажатия «Показать ещё» (#4371): одна порция сверх бюджета автораскрытия. */
export const nextManualRevealCount = (current: number, total: number, pageSize: number): number =>
  current >= total ? current : current + pageSize

/**
 * #4371: последняя порция убирает «Показать ещё» из DOM, и фокус клавиатуры падал на
 * `body`. Переносим его на ссылку первой раскрытой карточки: дети web-сетки — карточки
 * по порядку. Вне DOM (native, тестовый рендерер) — no-op; `true`, если фокус перенесён.
 */
export const focusQuestGridItem = (grid: unknown, index: number): boolean => {
  if (typeof HTMLElement === 'undefined' || !(grid instanceof HTMLElement)) return false
  const item = grid.children[index]
  if (!(item instanceof HTMLElement)) return false
  const target = item.matches('a[href]') ? item : item.querySelector<HTMLElement>('a[href]')
  if (!target) return false
  target.focus()
  return document.activeElement === target
}
