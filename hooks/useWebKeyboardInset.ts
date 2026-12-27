import { useEffect, useState, useSyncExternalStore } from 'react'
import { Platform } from 'react-native'

/**
 * Насколько экранная клавиатура мобильного браузера перекрывает низ страницы (px).
 *
 * Зачем: на mobile web клавиатура НЕ сжимает layout viewport (Chrome Android по
 * умолчанию `interactive-widget=resizes-visual`, Safari ведёт себя так же) —
 * уменьшается только visual viewport. Элемент, прижатый к низу экрана (композер
 * чата), остаётся на дне layout viewport, то есть под клавиатурой. Реальное
 * перекрытие видно только через `visualViewport`.
 *
 * Порог нужен, чтобы не реагировать на сворачивание адресной строки браузера:
 * оно тоже меняет visual viewport, но на заметно меньшую высоту, чем клавиатура.
 */
const MIN_KEYBOARD_OVERLAP = 120

/**
 * CSS-переменная с тем же значением для mobile-web экранов, которым нужен
 * корневой отступ от клавиатуры (например, trip details).
 */
export const KEYBOARD_INSET_CSS_VAR = '--mt-keyboard-inset'

const NON_TEXT_INPUT_TYPES = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'])

function hasEditableFocus(): boolean {
  if (typeof document === 'undefined') return false
  const active = document.activeElement as HTMLElement | null
  if (!active) return false
  if (active.isContentEditable) return true
  if (active.tagName === 'TEXTAREA') return !(active as HTMLTextAreaElement).readOnly && !(active as HTMLTextAreaElement).disabled
  if (active.tagName === 'INPUT') {
    const input = active as HTMLInputElement
    return !input.readOnly && !input.disabled && !NON_TEXT_INPUT_TYPES.has(input.type)
  }
  return false
}

export function resolveWebKeyboardOverlap({ layoutHeight, viewportHeight, offsetTop, scale, editableFocus }: {
  layoutHeight: number; viewportHeight: number; offsetTop: number; scale: number; editableFocus: boolean
}): number {
  if (![layoutHeight, viewportHeight, offsetTop, scale].every(Number.isFinite) || scale <= 0) return 0
  const zoomed = Math.abs(scale - 1) > 0.01
  // Pinch changes visual CSS dimensions without reserving IME space. At a
  // zoomed editable control (including Safari auto-zoom), normalize the
  // visible height to the unscaled layout; panning is not keyboard height.
  if (zoomed && !editableFocus) return 0
  const overlap = zoomed ? layoutHeight - viewportHeight * scale : layoutHeight - viewportHeight - offsetTop
  return overlap < MIN_KEYBOARD_OVERLAP ? 0 : Math.round(overlap)
}

function readOverlap(): number {
  if (typeof window === 'undefined') return 0
  const vv = window.visualViewport
  if (!vv) return 0
  return resolveWebKeyboardOverlap({ layoutHeight: window.innerHeight, viewportHeight: vv.height, offsetTop: vv.offsetTop, scale: vv.scale ?? 1, editableFocus: hasEditableFocus() })
}

type Listener = () => void
const listeners = new Set<Listener>()
let inset = 0
let stopObservation: (() => void) | null = null

function publish(next: number) {
  document.documentElement?.style.setProperty(KEYBOARD_INSET_CSS_VAR, `${next}px`)
  if (next === inset) return
  inset = next
  for (const listener of listeners) listener()
}

function observeViewport(vv: VisualViewport): () => void {
  let rafId: number | null = null
  let disposed = false
  const apply = () => {
    rafId = null
    if (!disposed) publish(readOverlap())
  }
  const schedule = () => {
    if (disposed) return
    if (rafId != null) cancelAnimationFrame(rafId)
    rafId = requestAnimationFrame(apply)
  }
  apply()
  vv.addEventListener('resize', schedule)
  vv.addEventListener('scroll', schedule)
  document.addEventListener('focusin', schedule)
  document.addEventListener('focusout', schedule)
  return () => {
    disposed = true
    if (rafId != null) cancelAnimationFrame(rafId)
    vv.removeEventListener('resize', schedule)
    vv.removeEventListener('scroll', schedule)
    document.removeEventListener('focusin', schedule)
    document.removeEventListener('focusout', schedule)
  }
}

function subscribe(listener: Listener): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) return () => {}
  listeners.add(listener)
  if (listeners.size === 1) stopObservation = observeViewport(window.visualViewport)
  return () => {
    if (!listeners.delete(listener) || listeners.size) return
    stopObservation?.()
    stopObservation = null
    publish(0)
  }
}
const getSnapshot = () => Platform.OS === 'web' ? inset : 0
const getServerSnapshot = () => 0

/** Web-only: one global observer while any layout consumes the inset. */
export function useWebKeyboardInset(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/**
 * Открыт ли оверлей «Ещё» нижнего дока (web).
 *
 * Док помечает `body[data-footer-more-open]` и шлёт `metravel:footer-more`.
 * Плавающие нижние плашки (cookie-баннер, подсказка про приложение) обязаны на
 * это время прятаться, иначе перекрывают пункты меню.
 */
export function useFooterOverlayOpen(): boolean {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return
    const body = document.body
    if (!body) return

    const update = () => {
      setOpen(body.getAttribute('data-footer-more-open') === 'true')
    }
    update()

    const observer = new MutationObserver(update)
    observer.observe(body, { attributes: true, attributeFilter: ['data-footer-more-open'] })

    const handle = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail
      if (detail && typeof detail.open === 'boolean') {
        setOpen(detail.open)
      }
    }
    window.addEventListener('metravel:footer-more', handle)

    return () => {
      observer.disconnect()
      window.removeEventListener('metravel:footer-more', handle)
    }
  }, [])

  return open
}
