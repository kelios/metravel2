import React, { useCallback, useEffect, useRef, useState } from 'react'
import Feather from '@expo/vector-icons/Feather'

import { webFloatingAnchor } from '@/components/layout/bottomChromeInset'
import IconButton from '@/components/ui/IconButton'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useBreakpoints } from '@/hooks/useResponsive'
import { useReduceMotion } from '@/hooks/useReduceMotion'
import { useThemedColors } from '@/hooks/useTheme'
import { useFooterOverlayOpen, useWebKeyboardInset } from '@/hooks/useWebKeyboardInset'
import { scrollOwnerBy } from '@/hooks/useWebScrollDelegation'
import { translate as i18nT } from '@/i18n'

/** Статья и общий список `/search` и `/travelsby`: документ на web не скроллится. */
const SCROLL_OWNER_SELECTOR = '[data-testid="travel-details-scroll"], [data-testid="right-column-scrollview"]'
const ROUTE_PATTERN = /^\/(?:search|travelsby|travels\/[^/]+)\/?$/
const VISIBLE_AFTER_SCREENS = 2
const GAP = 12
/** Сколько ждать `scrollend`: в Safari до 26.2 этого события нет. */
const SETTLE_FALLBACK_MS = 1200
/**
 * Резерв плашек (`--mt-consent-h`) уже отсчитан от низа окна и включает док;
 * панель действий статьи стоит поверх него и публикует свою высоту сама.
 */
const BOTTOM = `calc(max(${webFloatingAnchor()}, var(--mt-consent-h, 0px)) + var(--mt-article-actions-h, 0px) + ${GAP}px)`
/** Режим чтения и галерея закрывают страницу своим диалогом — кнопка под ними лишняя. */
const HIDE_UNDER_DIALOG = 'body:has([aria-modal="true"]) [data-back-to-top]{display:none!important}'

/** Ушедшие экраны стека остаются в DOM со своей прокруткой. */
const isActiveOwner = (node: EventTarget | null): node is HTMLElement =>
  node instanceof HTMLElement &&
  node.matches(SCROLL_OWNER_SELECTOR) &&
  node.closest('[data-screen-boundary]')?.getAttribute('data-screen-boundary') !== 'inactive'

const findOwner = (): HTMLElement | null =>
  Array.from(document.querySelectorAll(SCROLL_OWNER_SELECTOR)).find(isActiveOwner) ?? null

const isPastThreshold = (owner: HTMLElement) =>
  owner.clientHeight > 0 && owner.scrollTop > VISIBLE_AFTER_SCREENS * owner.clientHeight

function scrollOwnerToTop(owner: HTMLElement, reduceMotion: boolean): () => void {
  if (reduceMotion) {
    scrollOwnerBy(owner, -owner.scrollTop)
    return () => {}
  }
  const interrupts = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  let timer: ReturnType<typeof setTimeout> | null = null
  const stop = () => {
    if (timer) clearTimeout(timer)
    owner.removeEventListener('scrollend', finish)
    interrupts.forEach((type) => document.removeEventListener(type, stop, true))
  }
  // Виртуальный список поправляет позицию мгновенной прокруткой и обрывает
  // плавную: дотягиваем до начала, если человек не перехватил жест сам.
  function finish() {
    stop()
    if (owner.scrollTop > 0) scrollOwnerBy(owner, -owner.scrollTop)
  }
  owner.addEventListener('scrollend', finish)
  interrupts.forEach((type) => document.addEventListener(type, stop, { capture: true, passive: true }))
  timer = setTimeout(finish, SETTLE_FALLBACK_MS)
  owner.scrollTo({ top: 0, behavior: 'smooth' })
  return stop
}

function BackToTopButton({ pathname }: { pathname: string }) {
  const colors = useThemedColors()
  const { isDesktop } = useBreakpoints({ clientOnly: true })
  const reduceMotion = useReduceMotion()
  const overlayOpen = useFooterOverlayOpen()
  const keyboardInset = useWebKeyboardInset()
  const [visible, setVisible] = useState(false)
  const cancelScroll = useRef<(() => void) | null>(null)

  useEffect(() => {
    const onScroll = (event: Event) => {
      if (isActiveOwner(event.target)) setVisible(isPastThreshold(event.target))
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    // Возврат на экран восстанавливает прокрутку без нового события.
    const frame = requestAnimationFrame(() => {
      const owner = findOwner()
      setVisible(owner !== null && isPastThreshold(owner))
    })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('scroll', onScroll, true)
      cancelScroll.current?.()
    }
  }, [pathname])

  const handlePress = useCallback(() => {
    const owner = findOwner()
    if (!owner) return
    // Фокус уходит до прокрутки: кнопка исчезнет по дороге и унесла бы его с собой.
    const start = document.getElementById('route-main-content') ?? document.getElementById('main-content')
    start?.focus({ preventScroll: true })
    cancelScroll.current?.()
    cancelScroll.current = scrollOwnerToTop(owner, reduceMotion)
  }, [reduceMotion])

  if (!visible || overlayOpen || keyboardInset > 0) return null

  return (
    <>
      <style>{HIDE_UNDER_DIALOG}</style>
      <div
        data-back-to-top=""
        // Ниже дока (890) и плашек (900).
        style={{ position: 'fixed', right: isDesktop ? 24 : 16, bottom: BOTTOM, zIndex: 880 }}
      >
        <IconButton
          icon={<Feather name="arrow-up" size={20} color={colors.text} />}
          label={i18nT('navigation:components.layout.BackToTop.label')}
          onPress={handlePress}
          testID="back-to-top"
          tooltipPlacement="left"
          style={{ marginHorizontal: 0, borderRadius: DESIGN_TOKENS.radii.pill, borderWidth: 1, borderColor: colors.border }}
        />
      </div>
    </>
  )
}

/** «Наверх» после двух экранов прокрутки статьи и каталога, только web (#5476). */
export default function BackToTop({ pathname }: { pathname?: string }) {
  if (!pathname || !ROUTE_PATTERN.test(pathname)) return null
  return <BackToTopButton pathname={pathname} />
}
