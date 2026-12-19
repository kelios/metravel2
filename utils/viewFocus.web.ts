import type { RefObject } from 'react'

/**
 * Фокус и прокрутка к смонтированному `View` (react-native-web рендерит его
 * DOM-узлом). Native-версия — `viewFocus.native.ts`.
 */
type ViewRef = RefObject<unknown>

/** Переводит фокус на узел: экранный диктор продолжает чтение с него. */
export function focusView(ref: ViewRef, options: { preventScroll?: boolean } = {}): void {
  const node = ref.current as HTMLElement | null
  if (typeof node?.focus === 'function') node.focus(options.preventScroll ? { preventScroll: true } : undefined)
}

/**
 * Прокручивает страницу так, чтобы узел оказался в видимой области.
 * `scrollMarginBottom` — CSS-отступ снизу (резерв плавающего дока и cookie-плашки).
 */
export function revealView(ref: ViewRef, options: { block: 'start' | 'nearest'; scrollMarginBottom?: string }): void {
  const node = ref.current as HTMLElement | null
  if (!node || typeof node.scrollIntoView !== 'function') return
  if (options.scrollMarginBottom) node.style.scrollMarginBottom = options.scrollMarginBottom
  node.scrollIntoView({ block: options.block })
}
