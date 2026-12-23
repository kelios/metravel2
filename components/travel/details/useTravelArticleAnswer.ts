import { createContext, createRef, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Platform, type ViewInstance } from 'react-native'

import type { Travel } from '@/types/types'
import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'
import { resolveServerRichTextHtml, type ResolvedRichTextHtml } from '@/utils/serverSafeHtml'

import { isArticleFragmentReturn } from './relatedTravelReturn'
import { splitTravelArticleAnswer } from './travelArticleAnswerMarkup'

export type ArticleChoiceTarget = RefObject<ViewInstance | null>
type ArticleBody = ResolvedRichTextHtml & {
  nativeTargets: ReadonlyMap<string, ArticleChoiceTarget>
  openRevision: number
}

export const TravelArticleAnswerBodyContext = createContext<ArticleBody | null>(null)
export const ArticleAnswerNativeTargetsContext = createContext<ArticleBody['nativeTargets'] | null>(null)

export const useTravelArticleAnswerBody = () => useContext(TravelArticleAnswerBodyContext)

function findChoiceHeading(id: string): HTMLElement | null {
  const heading = document.getElementById(id)
  return heading?.matches('h2,h3') && heading.closest('[data-testid="travel-details-description"]')
    ? heading
    : null
}

const ARTICLE_SCROLL_OWNER = '[data-testid="travel-details-scroll"]'

type AnswerDeparture = { from: string; to: string; fromEntry: string; top: number }

function readHistoryEntryKey(): string | undefined {
  // Expo Router assigns an ID on browsers that predate the Navigation API.
  const key = window.navigation?.currentEntry?.key || window.history.state?.id
  return typeof key === 'string' ? key : undefined
}

function restoreAnswerPosition(
  target: HTMLElement | null,
  returningToLink: boolean,
  sourceTop?: number,
): boolean {
  const owner = target?.closest<HTMLElement>(ARTICLE_SCROLL_OWNER)
  if (!target || !owner) return false

  const viewport = owner.getBoundingClientRect()
  const { top, bottom } = target.getBoundingClientRect()
  let margin = Number.parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0
  if (returningToLink) {
    const headerInset = resolveSectionScrollOffset(owner)
    if (sourceTop === undefined && top >= viewport.top + headerInset && bottom <= viewport.bottom) return true
    const lastVisibleTop = Math.max(headerInset, owner.clientHeight - (bottom - top))
    margin = Math.max(headerInset, Math.min(lastVisibleTop, sourceTop ?? lastVisibleTop / 2))
  }
  const maxOffset = Math.max(0, owner.scrollHeight - owner.clientHeight)
  const offset = Math.max(0, Math.min(maxOffset, owner.scrollTop + top - viewport.top - margin))
  if (Math.abs(offset - owner.scrollTop) > 2) {
    // RN Web shadows the host's scrollTo with its { y, animated } API.
    owner.scrollTop = offset
  }
  return true
}

export function useTravelArticleAnswer(
  travel: Travel | undefined,
  scrollToNativeChoice: (id: string, target: ArticleChoiceTarget) => void,
) {
  const description = travel?.description
  const richDescription = travel?.rich_text?.description
  const parsed = useMemo(() => {
    const source = resolveServerRichTextHtml(richDescription, description)
    const first = splitTravelArticleAnswer(source.html, travel?.id)
    const cityNavigation = first?.answer.kind === 'city-navigation' ? first.answer : undefined
    const result = cityNavigation && first ? splitTravelArticleAnswer(first.body) : first
    return result ? { ...result, cityNavigation, serverSanitized: source.serverSanitized } : null
  }, [description, richDescription, travel?.id])

  const answer = parsed?.answer
  const cityNavigation = parsed?.cityNavigation
  const choices = useMemo(() => cityNavigation?.choices ?? (answer?.kind === 'collection' ? answer.choices : []), [answer, cityNavigation])
  const nativeTargets = useMemo(() => {
    const targets = new Map<string, ArticleChoiceTarget>()
    if (Platform.OS !== 'web') {
      choices.forEach(({ id }) => targets.set(id, createRef<ViewInstance>()))
    }
    return targets
  }, [choices])

  const [request, setRequest] = useState<{ travelId: Travel['id']; revision: number }>()
  const pendingDeparture = useRef<AnswerDeparture | null>(null)
  const departuresByArrival = useRef(new Map<string, AnswerDeparture>())
  const travelId = travel?.id
  const onChoice = useCallback((id: string, link?: HTMLAnchorElement) => {
    if (travelId == null || !choices.some((choice) => choice.id === id)) return
    if (link && window.location.hash !== link.hash) {
      const owner = link.closest<HTMLElement>(ARTICLE_SCROLL_OWNER)
      const fromEntry = readHistoryEntryKey()
      pendingDeparture.current = owner && fromEntry ? {
        from: window.location.href,
        to: link.href,
        fromEntry,
        top: link.getBoundingClientRect().top - owner.getBoundingClientRect().top,
      } : null
      // Let the browser create the history entry and open the body via hashchange.
      return
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined' && findChoiceHeading(id)) return
    setRequest((previous) => ({
      travelId,
      revision: previous?.travelId === travelId ? previous.revision + 1 : 1,
    }))

    const target = nativeTargets.get(id)
    if (target) scrollToNativeChoice(id, target)
  }, [choices, nativeTargets, scrollToNativeChoice, travelId])

  useEffect(() => {
    if (Platform.OS !== 'web' || !choices.length || typeof window === 'undefined') return
    let frame: number | undefined
    let retry: number | undefined
    let activeEntry = readHistoryEntryKey()
    const cancelRestore = () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame)
      if (retry !== undefined) window.clearTimeout(retry)
    }
    const restoreCurrentChoice = (event?: HashChangeEvent) => {
      cancelRestore()
      const { href, hash } = window.location
      const oldURL = event?.oldURL ?? ''
      const previousEntry = activeEntry
      activeEntry = readHistoryEntryKey()
      const departure = previousEntry ? departuresByArrival.current.get(previousEntry) : undefined
      const sourceTop = departure?.from === href && departure.to === oldURL && departure.fromEntry === activeEntry
        ? departure.top
        : undefined

      const pending = pendingDeparture.current
      pendingDeparture.current = null
      const rememberArrival = () => {
        if (pending?.from !== oldURL || pending.to !== href) return true
        activeEntry = readHistoryEntryKey()
        if (!activeEntry || activeEntry === pending.fromEntry) return false
        departuresByArrival.current.set(activeEntry, pending)
        return true
      }
      let recorded = rememberArrival()
      // #4448: a body link that marked this entry owns the return to it.
      if (sourceTop === undefined && isArticleFragmentReturn(oldURL)) return
      const [previousPage, previousChoice] = oldURL.split('#')
      const returningToLink = sourceTop !== undefined || (!hash && previousPage === href.split('#')[0])
      const id = returningToLink ? previousChoice : hash.slice(1)
      if (!choices.some((choice) => choice.id === id)) return

      if (!returningToLink) {
        const heading = findChoiceHeading(id)
        // The SSR anchor already participates in the browser's fragment scroll.
        // Updating openRevision here would replace the body during hydration.
        if (!event && heading) return
        if (!heading) onChoice(id)
      }

      const deadline = Date.now() + 2000
      let positioned = false
      const schedule = () => {
        frame = window.requestAnimationFrame(() => {
          if (window.location.href !== href) return
          if (!recorded) recorded = rememberArrival()
          if (!positioned) {
            const target = returningToLink
              ? document.querySelector<HTMLElement>(`${ARTICLE_SCROLL_OWNER} [data-testid="${cityNavigation ? 'travel-article-city-navigation' : 'travel-article-answer'}"] a[href="#${id}"]`)
              : findChoiceHeading(id)
            positioned = restoreAnswerPosition(target, returningToLink, sourceTop)
          }
          if ((recorded && positioned) || Date.now() >= deadline) return
          retry = window.setTimeout(schedule, 50)
        })
      }
      // Chromium can advance fragment history while preserving the previous
      // inner ScrollView offset. Recheck after the browser has restored scroll.
      schedule()
    }
    const handleHash = (event: HashChangeEvent) => {
      if (!event.newURL || event.newURL === window.location.href) restoreCurrentChoice(event)
    }
    const intentEvents = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const
    restoreCurrentChoice()
    window.addEventListener('hashchange', handleHash)
    intentEvents.forEach((event) => window.addEventListener(event, cancelRestore, true))
    return () => {
      cancelRestore()
      window.removeEventListener('hashchange', handleHash)
      intentEvents.forEach((event) => window.removeEventListener(event, cancelRestore, true))
    }
  }, [choices, cityNavigation, onChoice])

  const openRevision = request && request.travelId === travelId ? request.revision : 0
  const body = useMemo<ArticleBody | null>(() => parsed && ({
    html: parsed.body,
    serverSanitized: parsed.serverSanitized,
    nativeTargets,
    openRevision,
  }), [nativeTargets, openRevision, parsed])

  return { answer, cityNavigation, body, onChoice }
}
