import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { Platform } from 'react-native'

type TrackedImpression = {
  ref: (node: unknown) => void
  onLayout: () => void
}

/** Доля, начиная с которой показ засчитан: половина элемента или половина экрана. */
const IMPRESSION_SHARE = 0.5
/**
 * Пороги через 5 %: колбэк наблюдателя срабатывает только на пересечении порога,
 * а высокий блок никогда не доходит до 50 % своей площади — условие по доле
 * экрана проверяется на промежуточных порогах (#3505).
 */
const IMPRESSION_THRESHOLDS = Array.from({ length: 21 }, (_, index) => index / 20)

type ImpressionEntry = Pick<IntersectionObserverEntry, 'isIntersecting' | 'intersectionRatio'> & {
  intersectionRect?: Pick<DOMRectReadOnly, 'height'>
  rootBounds?: Pick<DOMRectReadOnly, 'height'> | null
}

/**
 * Показ засчитан, если видна половина элемента или элемент занимает половину
 * высоты экрана. У любого элемента выше экрана второе условие наступает раньше
 * первого, а у элемента выше двух высот экрана оно единственно достижимое: на
 * телефоне «Похожие статьи» в 1 369 px при экране 664 px видны максимум на 48 %,
 * и по одной доле элемента показ не засчитывался никогда (#3505). Правило
 * описано в docs/features/analytics-events.md → «Правило показа».
 */
export function isImpressionEntryVisible(entry: ImpressionEntry): boolean {
  if (!entry.isIntersecting) return false
  if (entry.intersectionRatio >= IMPRESSION_SHARE) return true
  const rootHeight = entry.rootBounds?.height ?? 0
  const visibleHeight = entry.intersectionRect?.height ?? 0
  return rootHeight > 0 && visibleHeight >= rootHeight * IMPRESSION_SHARE
}

type TrackedImpressionOptions = {
  enabled?: boolean
  rootMargin?: string
  /** For short inline offers: exact host, half its area, positive visible area,
   * and a foreground tab. The default retains the tall-block viewport rule. */
  mode?: 'default' | 'element'
}

type ImpressionScope = Required<Pick<TrackedImpressionOptions, 'enabled' | 'mode'>> & {
  rootMargin?: string
}

const useCommitEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * Fires an analytics impression once when at least half of a web element is visible
 * (or, by default for a tall element, when it fills at least half of the viewport).
 * Native analytics is currently disabled, so onLayout is only a parity-safe fallback.
 */
export function useTrackedImpression(
  impressionKey: string,
  onImpression: () => void,
  { enabled = true, rootMargin, mode = 'default' }: TrackedImpressionOptions = {},
): TrackedImpression {
  const firedRef = useRef(false)
  const nodeRef = useRef<unknown>(null)
  const disconnectRef = useRef<(() => void) | undefined>(undefined)
  const generationRef = useRef(0)
  const scopeRef = useRef<ImpressionScope | null>(null)
  const callbackRef = useRef(onImpression)
  const armedKeyRef = useRef(impressionKey)

  // Publish callbacks only on commit; an abandoned render cannot receive an
  // impression from the observer associated with the still-mounted content.
  useCommitEffect(() => {
    callbackRef.current = onImpression
  }, [onImpression])

  const fireOnce = useCallback(() => {
    if (firedRef.current) return
    firedRef.current = true
    callbackRef.current()
  }, [])

  const disconnect = useCallback(() => {
    generationRef.current += 1
    disconnectRef.current?.()
    disconnectRef.current = undefined
  }, [])

  const observe = useCallback(() => {
    disconnect()
    const node = nodeRef.current
    const scope = scopeRef.current
    if (Platform.OS !== 'web' || !node || !scope?.enabled || firedRef.current) return
    if (typeof IntersectionObserver !== 'function') return

    const strict = scope.mode === 'element'
    const foreground = () => typeof document !== 'undefined' && document.visibilityState !== 'hidden'
    if (strict && (typeof Element === 'undefined' || !(node instanceof Element) ||
        !node.isConnected || !foreground())) return

    const lease = generationRef.current
    const observer = new IntersectionObserver(
      (entries) => {
        if (lease !== generationRef.current || nodeRef.current !== node || firedRef.current) return
        if (strict && (!(node instanceof Element) || !node.isConnected || !foreground())) return
        const qualified = strict
          ? entries.some(entry => entry.target === node && entry.isIntersecting &&
              entry.intersectionRatio >= IMPRESSION_SHARE &&
              entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0)
          : entries.some(isImpressionEntryVisible)
        if (!qualified) return
        disconnect()
        fireOnce()
      },
      strict
        ? { root: null, rootMargin: scope.rootMargin, threshold: IMPRESSION_SHARE }
        : { ...(scope.rootMargin === undefined ? {} : { rootMargin: scope.rootMargin }), threshold: IMPRESSION_THRESHOLDS },
    )
    observer.observe(node as Element)
    disconnectRef.current = () => observer.disconnect()
  }, [disconnect, fireOnce])

  const setRef = useCallback((node: unknown) => {
    if (nodeRef.current === node) return
    nodeRef.current = node
    // A deferred child can attach its host without a new render of the caller.
    // The initial host instead waits for the first committed scope below.
    observe()
  }, [observe])

  useCommitEffect(() => {
    if (armedKeyRef.current !== impressionKey) {
      armedKeyRef.current = impressionKey
      firedRef.current = false
    }
    scopeRef.current = { enabled, rootMargin, mode }
    // Both initial mount and key/options changes arm the committed scope;
    // queued callbacks from a previous scope are revoked synchronously.
    observe()
    const watchVisibility = Platform.OS === 'web' && enabled && mode === 'element' && typeof document !== 'undefined'
    if (watchVisibility) document.addEventListener('visibilitychange', observe)
    return () => {
      if (watchVisibility) document.removeEventListener('visibilitychange', observe)
      scopeRef.current = null
      disconnect()
    }
  }, [disconnect, enabled, impressionKey, mode, observe, rootMargin])

  const onLayout = useCallback(() => {
    if (Platform.OS !== 'web' && scopeRef.current?.enabled) fireOnce()
  }, [fireOnce])

  return { ref: setRef, onLayout }
}
