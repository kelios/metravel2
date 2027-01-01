import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DeviceEventEmitter, Platform, type ViewInstance } from 'react-native'
import type { RefObject, TransitionStartFunction } from 'react'

import { useActiveSection } from '@/hooks/useActiveSection'
import { useScrollNavigation } from '@/hooks/useScrollNavigation'
import { listenForSectionNavigation } from '@/utils/webSectionScrollAdapter'
import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'
import { hasArticleAtFallbackFocus } from '@/components/travel/details/quickJumpFocus'
import { bindArticleTabFocusVisibility } from '@/components/travel/details/articleTabFocusVisibility'
import { hasRelatedTravelReturn, isArticleFragmentReturn } from '@/components/travel/details/relatedTravelReturn'
import type { AnchorsMap } from '@/components/travel/details/TravelDetailsTypes'

export interface UseTravelDetailsNavigationArgs {
  headerOffset: number
  isHydratingServerArticle?: boolean
  slug: string
  nativeSection?: string | string[]
  nativeSectionReady?: boolean
  startTransition: TransitionStartFunction
}

export interface UseTravelDetailsNavigationReturn {
  anchors: AnchorsMap
  scrollTo: (key: string) => void
  scrollToArticleChoice: (id: string, target: RefObject<ViewInstance | null>) => void
  openSection: (key: string) => void
  scrollRef: RefObject<unknown>
  activeSection: string
  setActiveSection: (section: string) => void
  cancelNativeScroll: () => void
  forceOpenKey: string | null
}

const loadTravelDetailsDeferred = () => import('@/components/travel/details/TravelDetailsDeferred')

export function normalizeMalformedTravelHashUrl(rawHref: string): string | null {
  const href = String(rawHref || '').trim()
  if (!href) return null

  try {
    const url = new URL(href, 'https://metravel.by')
    const rawHash = String(url.hash || '')
    if (!rawHash.startsWith('#') || !rawHash.includes('?') || url.search) {
      return null
    }

    const [hashIdRaw, queryRaw] = rawHash.slice(1).split('?', 2)
    const hashId = String(hashIdRaw || '').trim()
    const query = String(queryRaw || '').trim()
    if (!hashId || !query) return null

    url.hash = `#${hashId}`
    url.search = query.startsWith('?') ? query : `?${query}`
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return null
  }
}

export function useTravelDetailsNavigation({
  headerOffset,
  isHydratingServerArticle,
  slug,
  nativeSection,
  nativeSectionReady,
  startTransition: _startTransition,
}: UseTravelDetailsNavigationArgs): UseTravelDetailsNavigationReturn {
  const { anchors: rawAnchors, scrollTo, scrollRef, cancelNativeScroll, cancelPendingWebScroll } = useScrollNavigation()
  const anchors = rawAnchors as AnchorsMap

  const [scrollRootEl, setScrollRootEl] = useState<HTMLElement | null>(null)
  const { activeSection, setActiveSection } = useActiveSection(anchors, headerOffset, scrollRootEl)
  const [forceOpenKey, setForceOpenKey] = useState<string | null>(null)
  const [webSectionRequest, setWebSectionRequest] = useState(0)
  const hydratedSlugRef = useRef(isHydratingServerArticle ? slug : null)
  const cancelStartupResetRef = useRef<(() => void) | null>(null)
  const permalinkSkip = useRef<string | null>(null)
  const stopPermalink = useRef<(() => void) | null>(null)
  const permalinkLive = useRef<{ href: string; focus: boolean } | null>(null)
  const permalinkGen = useRef(0)
  const headerOffsetRef = useRef(headerOffset)
  headerOffsetRef.current = headerOffset

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const normalizedUrl = normalizeMalformedTravelHashUrl(window.location.href)
    if (!normalizedUrl) return

    try {
      window.history.replaceState(window.history.state ?? {}, '', normalizedUrl)
    } catch {
      // noop
    }
  }, [slug])

  const isDocumentScrollEl = useCallback((node: unknown): boolean => {
    try {
      if (typeof document === 'undefined') return true
      const scrollingEl = document.scrollingElement || document.documentElement || document.body
      return node === window || node === document || node === document.body || node === document.documentElement || node === scrollingEl
    } catch {
      return true
    }
  }, [])

  const isScrollableEl = useCallback((node: HTMLElement): boolean => {
    try {
      if (typeof window === 'undefined') return false
      if (!node || isDocumentScrollEl(node)) return false
      const style = window.getComputedStyle(node)
      const overflowY = (style?.overflowY || '').toLowerCase()
      const canScrollByStyle = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay'
      const canScrollBySize = (node.scrollHeight || 0) > (node.clientHeight || 0) + 1
      return Boolean(canScrollByStyle && canScrollBySize)
    } catch {
      return false
    }
  }, [isDocumentScrollEl])

  const findScrollableContainer = useCallback((start: HTMLElement, keyboardOwner?: HTMLElement): HTMLElement | null => {
    let cur: HTMLElement | null = start
    let hops = 0
    // Keep the legacy ten-hop lookup everywhere except the keyboard
    // transaction, whose exact bound owner proves the ancestry boundary.
    // Lazy article wrappers can exceed ten hops (actual comments H2 does).
    while (cur && (keyboardOwner ? keyboardOwner.contains(cur) : hops < 10)) {
      if (isScrollableEl(cur)) return cur
      cur = cur.parentElement
      hops += 1
    }
    return null
  }, [isScrollableEl])

  const readBoundScrollNode = useCallback((): HTMLElement | null => {
    const scrollViewRef = scrollRef.current as unknown as Record<string, unknown> | null
    const node: HTMLElement | null =
      (typeof scrollViewRef?.getScrollableNode === 'function' && (scrollViewRef.getScrollableNode as () => HTMLElement | null)()) ||
      (scrollViewRef?._scrollNode as HTMLElement | null) ||
      (scrollViewRef?._innerViewNode as HTMLElement | null) ||
      (scrollViewRef?._nativeNode as HTMLElement | null) ||
      (scrollViewRef?._domNode as HTMLElement | null) ||
      null

    return node && typeof node === 'object' && typeof node.getBoundingClientRect === 'function' ? node : null
  }, [scrollRef])

  const readBoundKeyboardOwner = useCallback((): HTMLElement | null => {
    const node = readBoundScrollNode()
    if (!node || node === document.body || node === document.documentElement) return null
    const selector = '[data-testid="travel-details-scroll"]'
    const ancestor = node.closest?.<HTMLElement>(selector)
    if (ancestor) return ancestor
    const descendants = node.querySelectorAll?.<HTMLElement>(selector)
    return descendants?.length === 1 ? descendants[0] : null
  }, [readBoundScrollNode])

  const readScrollNode = useCallback((): HTMLElement | null => {
    const node = readBoundScrollNode()
    if (node) return node

    if (typeof document !== 'undefined') {
      try {
        const byTestId = document.querySelector<HTMLElement>('[data-testid="travel-details-scroll"]')
        if (byTestId && typeof byTestId.getBoundingClientRect === 'function') {
          return byTestId
        }
      } catch {
        // noop
      }
    }

    return null
  }, [readBoundScrollNode])

  const resetWebScrollTop = useCallback(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      return false
    }
    if (window.location.hash) {
      return false
    }

    const safeReset = (node: unknown): boolean => {
      if (!node) return false
      let changed = false

      try {
        if (typeof (node as { scrollTo?: unknown }).scrollTo === 'function') {
          ;(node as { scrollTo: (options: Record<string, unknown>) => void }).scrollTo({ top: 0, left: 0, behavior: 'auto' })
          changed = true
        }
      } catch {
        // noop
      }

      try {
        if (typeof (node as { scrollTo?: unknown }).scrollTo === 'function') {
          ;(node as { scrollTo: (options: Record<string, unknown>) => void }).scrollTo({ x: 0, y: 0, animated: false })
          changed = true
        }
      } catch {
        // noop
      }

      try {
        if (typeof (node as { scrollTop?: unknown }).scrollTop === 'number') {
          ;(node as { scrollTop: number }).scrollTop = 0
          changed = true
        }
      } catch {
        // noop
      }

      return changed
    }

    const scrollNode = readScrollNode()
    const scrollContainer = scrollNode ? findScrollableContainer(scrollNode) : null

    if (!scrollContainer) return false
    const ownerResetAttempted = safeReset(scrollContainer)

    const scrollingEl = document.scrollingElement || document.documentElement || document.body
    safeReset(scrollingEl)

    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    } catch {
      try {
        window.scrollTo(0, 0)
      } catch {
        // noop
      }
    }

    try {
      return ownerResetAttempted && scrollContainer.scrollTop === 0
    } catch {
      return false
    }
  }, [findScrollableContainer, readScrollNode])

  useEffect(() => {
    if (Platform.OS !== 'web') return

    let cancelled = false
    let attempts = 0
    let rafId: number | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null

    const tick = () => {
      if (cancelled) return
      attempts += 1

      const node = readScrollNode()
      if (node) {
        const next = findScrollableContainer(node) || null
        if (next) {
          setScrollRootEl((prev) => (prev === next ? prev : next))
          return
        }

        // Fallback: treat the node itself as scroll root if it can scroll by size
        try {
          const canScrollBySize = (node.scrollHeight || 0) > (node.clientHeight || 0) + 1
          if (canScrollBySize) {
            setScrollRootEl((prev) => (prev === node ? prev : node))
            return
          }
        } catch {
          // noop
        }
      }

      if (attempts >= 20) return

      // If we can't find a dedicated scroll container yet, fall back to document scroll for now.
      setScrollRootEl((prev) => (prev === null ? prev : null))

      const raf =
        (typeof window !== 'undefined' && window.requestAnimationFrame) ||
        (typeof globalThis !== 'undefined' && (globalThis as unknown as { requestAnimationFrame?: typeof requestAnimationFrame }).requestAnimationFrame)

      if (typeof raf === 'function') {
        rafId = raf(() => tick())
      } else {
        timeoutId = setTimeout(() => tick(), 16)
      }
    }

    tick()

    return () => {
      cancelled = true
      if (rafId != null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        try {
          window.cancelAnimationFrame(rafId)
        } catch {
          // noop
        }
      }
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
    }
  }, [findScrollableContainer, readScrollNode, scrollRef, slug])

  const handleSectionOpen = useCallback(
    (key: string) => {
      if (key) cancelStartupResetRef.current?.()
      // The sidebar click arms a focused permalink, then menu-close calls
      // openSection for the same key. That follow-up must not drop the focus.
      if (
        Platform.OS === 'web'
        && typeof window !== 'undefined'
        && permalinkLive.current?.focus
        && permalinkLive.current.href === window.location.href
        && permalinkSkip.current === key
      ) {
        setForceOpenKey(key)
        return
      }
      permalinkGen.current += 1
      stopPermalink.current?.()
      stopPermalink.current = null
      permalinkSkip.current = null
      permalinkLive.current = null
      // A direct user action must commit the lazy-section key immediately.
      // Wrapping this update in a transition can retain the previous skeleton
      // while the newly requested chunk suspends, leaving the section stranded.
      setForceOpenKey(key)
      if (Platform.OS !== 'web') scrollTo(key)
      else setWebSectionRequest(request => request + 1)
    },
    [scrollTo]
  )

  useEffect(() => () => stopPermalink.current?.(), [slug])

  const armPermalink = useCallback((key: string, focus: boolean, initial = false, keyboard?: {
    owner: HTMLElement; origin: HTMLElement; activationKey?: 'Enter' | ' '; atDocumentFallback?: boolean
  }) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const href = window.location.href
    if (initial && permalinkLive.current?.focus && permalinkLive.current.href === href) return
    cancelStartupResetRef.current?.()
    const generation = ++permalinkGen.current
    stopPermalink.current?.()
    if (keyboard) cancelPendingWebScroll?.()
    permalinkSkip.current = key
    permalinkLive.current = { href, focus }
    setForceOpenKey(key)
    const startedAt = Date.now()
    const ctrl = new AbortController()
    const stop = () => ctrl.abort()
    stopPermalink.current = stop
    const reader = (event: Event) => {
      if (keyboard && event.type === 'keydown' && event.target === keyboard.origin &&
          (event as KeyboardEvent).repeat && (event as KeyboardEvent).key === keyboard.activationKey) return
      stop()
    }
    listenForSectionNavigation(ctrl.signal, reader, stop)
    const expiry = setTimeout(stop, 6100)
    ctrl.signal.addEventListener('abort', () => {
      clearTimeout(expiry)
      if (keyboard && generation === permalinkGen.current) {
        permalinkLive.current = null
        stopPermalink.current = null
        // Keep the skip marker until a NEW explicit openSection; a passive
        // re-render after reader cancellation must not start eager retries.
      }
    }, { once: true })
    void Promise.resolve(loadTravelDetailsDeferred())
      .then((mod) => {
        if (generation !== permalinkGen.current || ctrl.signal.aborted || window.location.href !== href) return
        const cancel = mod.followArticlePermalink({
          key, href, focus, startedAt, signal: ctrl.signal, readScrollNode: keyboard ? readBoundKeyboardOwner : readScrollNode,
          findScrollableContainer, headerOffset: headerOffsetRef, keyboard, retire: keyboard ? stop : undefined,
        })
        ctrl.signal.addEventListener('abort', cancel, { once: true })
      })
      .catch(() => undefined)
    return stop
  }, [cancelPendingWebScroll, findScrollableContainer, readBoundKeyboardOwner, readScrollNode])

  // Ordinary Tab follows browser focus order. Reveal a newly focused control
  // only if the current article's pinned rail covers its top edge.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    return bindArticleTabFocusVisibility(readBoundKeyboardOwner)
  }, [readBoundKeyboardOwner, slug])

  // Exactly one mounted route with an actual native ref may claim the
  // keyboard request. Retained/hidden adapters cannot use a global fallback
  // to accept, and ordinary hash/pointer navigation keeps its prior contract.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const handleKeyboardJump = (event: Event) => {
      const detail = (event as CustomEvent<{
        key: string; owner: HTMLElement; origin: HTMLElement; activationKey?: 'Enter' | ' '; atDocumentFallback?: boolean;
        claim: (start: () => (() => void) | undefined) => boolean;
      }>).detail
      if (!detail || !['map', 'points', 'comments'].includes(detail.key) ||
          !(detail.owner instanceof HTMLElement) || !(detail.origin instanceof HTMLElement) ||
          detail.owner !== readBoundKeyboardOwner() || !detail.owner.isConnected ||
          detail.owner.closest('[hidden],[aria-hidden="true"],[inert]') ||
          !(detail.origin === document.activeElement || (detail.atDocumentFallback === true && !detail.activationKey && hasArticleAtFallbackFocus(detail.origin)) || (!detail.origin.isConnected &&
            (document.activeElement === document.body || document.activeElement === document.documentElement))) ||
          typeof detail.claim !== 'function') return
      detail.claim(() => armPermalink(detail.key, true, false, {
        owner: detail.owner, origin: detail.origin, activationKey: detail.activationKey, atDocumentFallback: detail.atDocumentFallback === true && !detail.activationKey,
      }))
    }
    window.addEventListener('article-keyboard-jump', handleKeyboardJump)
    return () => window.removeEventListener('article-keyboard-jump', handleKeyboardJump)
  }, [armPermalink, readBoundKeyboardOwner])

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !forceOpenKey || permalinkSkip.current === forceOpenKey) return

    // When sections mount lazily, the first scrollTo can miss.
    // Retry with small intervals until DOM/layout is ready.
    const timeouts: Array<ReturnType<typeof setTimeout>> = []
    const href = window.location.href
    const followLayout = forceOpenKey === 'comments' || forceOpenKey === 'map' || forceOpenKey === 'points'
    const ctrl = new AbortController()
    const startedAt = Date.now()
    const generation = permalinkGen.current
    type ParkedSample = { owner: HTMLElement; section: HTMLElement; scroller: HTMLElement | null; top: number; goal: number; sectionTop: number; maxTop: number | null }
    let parked: (ParkedSample & { observed?: ParkedSample }) | null = null
    const sampleParked = (): ParkedSample | null => {
      const owner = readScrollNode()
      // A lazy native/web ref can expose geometry before its DOM query API.
      // This observation is optional; the ordinary section-open retries remain.
      if (!owner || typeof owner.querySelector !== 'function') return null
      const section = owner.querySelector<HTMLElement>(`[data-section-key="${forceOpenKey}"]`)
      const box = section?.getBoundingClientRect()
      const scroller = owner ? findScrollableContainer(owner) : null
      const offset = (scroller?.getBoundingClientRect().top ?? 0) + resolveSectionScrollOffset(scroller)
      if (!section || !box || box.width <= 0 || box.height <= 0) return null
      const top = scroller?.scrollTop ?? window.scrollY
      const goal = Math.max(0, top + box.top - offset)
      const maxTop = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : null
      return { owner, section, scroller, top, goal: maxTop === null ? goal : Math.min(goal, maxTop), sectionTop: box.top, maxTop }
    }

    const cancel = () => {
      timeouts.forEach((t) => clearTimeout(t))
      ctrl.abort()
    }
    // #3709: the retries re-align the section while it mounts. Once the reader
    // acts inside the article (a tap on «Показать ещё», a key, the wheel), a
    // later retry would move them back to the section start, away from the
    // control they just used. Input that started the navigation fired before
    // this effect subscribed.
    const onReaderInput = (event: Event) => {
      const node = readScrollNode()
      if (node && event.target instanceof Node && node.contains(event.target)) cancel()
    }

    for (let delay = 0; delay <= 750; delay += 150) {
      timeouts.push(setTimeout(() => {
        if (window.location.href !== href || generation !== permalinkGen.current) return cancel()
        // Finish the eager smooth phase with an instant park. Measure the
        // position afterwards: a pre-scroll sample can be a transient crossing
        // of the goal while the browser is still animating.
        if (followLayout && delay === 750) scrollTo(forceOpenKey, undefined, 'instant')
        else scrollTo(forceOpenKey)
        if (followLayout && delay === 750) parked = sampleParked()
        if (delay === 750 && !followLayout) cancel()
      }, delay))
    }
    listenForSectionNavigation(ctrl.signal, onReaderInput, cancel)
    if (followLayout) {
      // A late browser-anchored range shrink can move scrollTop without moving
      // the section in the viewport. Retain the actual final eager park and
      // a read-only observation before handoff; do not overwrite the baseline
      // if the reader has already moved. The deferred follower still owns all
      // subsequent corrections and the original deadline.
      timeouts.push(setTimeout(() => {
        if (ctrl.signal.aborted || window.location.href !== href || generation !== permalinkGen.current || !parked) return
        const observed = sampleParked()
        if (observed && observed.owner === parked.owner && observed.section === parked.section &&
          observed.scroller === parked.scroller && Math.abs(observed.top - parked.top) <= 2) {
          parked.observed = observed
        }
      }, 1000))
      timeouts.push(setTimeout(cancel, 6100))
      // Reuse the already deferred permalink geometry tracker for late sections.
      // Initial retries above retain lazy mounting; the tracker only follows late drift.
      void Promise.resolve(loadTravelDetailsDeferred()).then(mod => {
        mod.followArticlePermalink({ key: forceOpenKey, href, focus: false, layoutOnly: true, startedAt,
          signal: ctrl.signal, readScrollNode, findScrollableContainer, headerOffset: headerOffsetRef, parked: () => parked,
          takeOver: () => {
            if (ctrl.signal.aborted || generation !== permalinkGen.current) return false
            // A missing section at the final eager retry can still own an inner
            // lazy retry. Once geometry exists, the follower is the sole writer.
            cancelPendingWebScroll?.()
            return true
          },
        })
      }).catch(() => undefined)
    }

    return cancel
  }, [forceOpenKey, webSectionRequest, findScrollableContainer, readScrollNode, scrollTo, cancelPendingWebScroll])

  useEffect(() => {
    const handler =
      Platform.OS === 'web'
        ? (e: Event) => {
            const { key = '', focus } = (e as CustomEvent<{ key?: string; focus?: boolean }>).detail ?? {}
            if (focus && (key === 'map' || key === 'comments')) armPermalink(key, true)
            else handleSectionOpen(key)
          }
        : (key: string) => handleSectionOpen(key)

    if (Platform.OS === 'web') {
      window.addEventListener('open-section', handler as EventListener, { passive: true })
      return () => window.removeEventListener('open-section', handler as EventListener)
    }
    const sub = DeviceEventEmitter.addListener('open-section', handler)
    return () => sub.remove()
  }, [armPermalink, handleSectionOpen])

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return

    const resolveHashSectionKey = (rawHash: string): string | null => {
      const normalized = String(rawHash || '').replace(/^#/, '').trim().toLowerCase()
      if (!normalized) return null
      // The auth return lands at rating without adding it to the article TOC.
      if (normalized === 'rating') return normalized

      const matchedKey = Object.keys(anchors).find((key) => key.toLowerCase() === normalized)
      return matchedKey ?? null
    }

    const openSectionFromHash = (initial: boolean) => {
      const nextKey = resolveHashSectionKey(window.location.hash)
      if (!nextKey) return
      if (nextKey === 'map' || nextKey === 'comments') armPermalink(nextKey, false, initial)
      else handleSectionOpen(nextKey)
    }

    const initialTimer = setTimeout(() => openSectionFromHash(true), 0)
    // #4448: Back to a link of the article body returns to that link, even
    // when the entry it was clicked in carries a section hash.
    const onHashChange = (event: HashChangeEvent) => {
      if (!isArticleFragmentReturn(event.oldURL)) openSectionFromHash(false)
    }
    window.addEventListener('hashchange', onHashChange)

    return () => {
      clearTimeout(initialTimer)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [anchors, armPermalink, handleSectionOpen, slug])

  useEffect(() => {
    // A new native screen still starts at the gallery. Web owns one startup
    // transaction: availability retries must never undo subsequent input.
    setActiveSection('gallery')
    if (Platform.OS !== 'web') {
      cancelNativeScroll?.()
      setForceOpenKey(null)
      scrollRef.current?.scrollTo({ y: 0, animated: false })
      return undefined
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
    // A reader can scroll the server-rendered article before the first tap hydrates it.
    // Moving the article between pointerdown and click changes which control receives the tap.
    if (hydratedSlugRef.current === slug) return undefined
    hydratedSlugRef.current = null

    let cancelled = false
    const timers: Array<ReturnType<typeof setTimeout>> = []
    const ownsInput = (target: EventTarget | null) => {
      const node = readScrollNode()
      return Boolean(node && target instanceof Node && (target === node || node.contains(target)))
    }
    const cancel = () => {
      cancelled = true
      timers.forEach(clearTimeout)
      window.removeEventListener('wheel', onReaderIntent, true)
      window.removeEventListener('touchstart', onReaderIntent, true)
      window.removeEventListener('keydown', onScrollKey, true)
      if (cancelStartupResetRef.current === cancel) cancelStartupResetRef.current = null
    }
    const onReaderIntent = (event: Event) => {
      if (ownsInput(event.target)) cancel()
    }
    const onScrollKey = (event: KeyboardEvent) => {
      if (!['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar'].includes(event.key)) return
      const target = event.target
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return
      if (ownsInput(target)) cancel()
    }
    const attempt = () => {
      if (cancelled) return
      if (window.location.hash || hasRelatedTravelReturn()) {
        cancel()
        return
      }
      // The initial empty ScrollView is not the hydrated article owner yet.
      // Wait for its actual scrolling geometry instead of committing retries
      // that may later reset a replaced or already-used owner.
      if (resetWebScrollTop()) cancel()
    }

    cancelStartupResetRef.current = cancel
    window.addEventListener('wheel', onReaderIntent, { capture: true, passive: true })
    window.addEventListener('touchstart', onReaderIntent, { capture: true, passive: true })
    window.addEventListener('keydown', onScrollKey, true)
    attempt()
    if (!cancelled) {
      const delays = [0, 32, 96, 180, 320]
      delays.forEach((delay, index) => {
        timers.push(setTimeout(() => {
          attempt()
          if (index === delays.length - 1) cancel()
        }, delay))
      })
    }
    return cancel
  }, [readScrollNode, resetWebScrollTop, scrollRef, setActiveSection, slug, cancelNativeScroll])

  // Initial route loading can take longer than the native lazy-section
  // scroll retry window. Start only after the current article is available.
  // This effect is after the slug startup reset, so that reset cannot cancel
  // the incoming section request. Unknown/duplicate-array params are ignored.
  useEffect(() => {
    if (Platform.OS === 'web' || !nativeSectionReady || typeof nativeSection !== 'string'
      || !Object.prototype.hasOwnProperty.call(anchors, nativeSection)) return
    setActiveSection(nativeSection)
    handleSectionOpen(nativeSection)
  }, [anchors, handleSectionOpen, nativeSection, nativeSectionReady, setActiveSection, slug])

  const scrollToArticleChoice = useCallback((id: string, target: RefObject<ViewInstance | null>) => {
    setForceOpenKey(null)
    scrollTo(id, target)
  }, [scrollTo])

  return useMemo(() => ({
    anchors,
    scrollTo,
    scrollToArticleChoice,
    openSection: handleSectionOpen,
    scrollRef,
    activeSection,
    setActiveSection,
    forceOpenKey,
    cancelNativeScroll,
  }), [anchors, scrollTo, scrollToArticleChoice, handleSectionOpen, scrollRef, activeSection, setActiveSection, forceOpenKey, cancelNativeScroll])
}
