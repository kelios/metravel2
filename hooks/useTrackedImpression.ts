import { useCallback, useEffect, useRef } from 'react'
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

/**
 * Fires an analytics impression once when at least half of a web element is visible
 * (or, for a tall element, when it fills at least half of the viewport).
 * Native analytics is currently disabled, so onLayout is only a parity-safe fallback.
 */
export function useTrackedImpression(
  impressionKey: string,
  onImpression: () => void,
): TrackedImpression {
  const firedRef = useRef(false)
  const nodeRef = useRef<unknown>(null)
  const disconnectRef = useRef<(() => void) | undefined>(undefined)
  const callbackRef = useRef(onImpression)
  callbackRef.current = onImpression
  // Ключ, под который наблюдатель уже взведён. Сравнение с ним отличает смену
  // ключа от первого прохода эффекта на монтировании (#1498): раньше эффект
  // безусловно рвал наблюдатель, поставленный ref-колбэком двумя фазами
  // раньше, и показ не фиксировался вообще никогда — ноль `quest_card_impression`
  // при 26 кликах карточек за 30 дней.
  const armedKeyRef = useRef(impressionKey)

  const fireOnce = useCallback(() => {
    if (firedRef.current) return
    firedRef.current = true
    callbackRef.current()
  }, [])

  const observe = useCallback(() => {
    disconnectRef.current?.()
    disconnectRef.current = undefined

    const node = nodeRef.current
    if (Platform.OS !== 'web' || !node || firedRef.current) return
    if (typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(isImpressionEntryVisible)) {
          fireOnce()
          observer.disconnect()
        }
      },
      { threshold: IMPRESSION_THRESHOLDS },
    )

    observer.observe(node as Element)
    disconnectRef.current = () => observer.disconnect()
  }, [fireOnce])

  const setRef = useCallback((node: unknown) => {
    nodeRef.current = node
    observe()
  }, [observe])

  useEffect(() => {
    if (armedKeyRef.current === impressionKey) return
    armedKeyRef.current = impressionKey
    firedRef.current = false
    // Узел тот же, а показ снова считается новым (карточка переиспользована под
    // другой контент), поэтому наблюдатель надо взвести заново вручную:
    // ref-колбэк на смену ключа не вызывается.
    observe()
  }, [impressionKey, observe])

  const onLayout = useCallback(() => {
    if (Platform.OS !== 'web') fireOnce()
  }, [fireOnce])

  useEffect(() => () => disconnectRef.current?.(), [])

  return { ref: setRef, onLayout }
}
