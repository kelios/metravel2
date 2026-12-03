import { createContext, createRef, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import { Platform, type ViewInstance } from 'react-native'

import type { Travel } from '@/types/types'
import { resolveServerRichTextHtml, type ResolvedRichTextHtml } from '@/utils/serverSafeHtml'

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

function restoreChoiceHeading(id: string): boolean {
  const heading = findChoiceHeading(id)
  const owner = heading?.closest<HTMLElement>('[data-testid="travel-details-scroll"]')
  if (!heading || !owner) return false

  const ownerTop = owner.getBoundingClientRect().top
  const headingTop = heading.getBoundingClientRect().top
  const margin = Number.parseFloat(window.getComputedStyle(heading).scrollMarginTop) || 0
  const maxOffset = Math.max(0, owner.scrollHeight - owner.clientHeight)
  const offset = Math.max(0, Math.min(maxOffset, owner.scrollTop + headingTop - ownerTop - margin))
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
    const result = splitTravelArticleAnswer(source.html)
    return result ? { ...result, serverSanitized: source.serverSanitized } : null
  }, [description, richDescription])

  const answer = parsed?.answer
  const nativeTargets = useMemo(() => {
    const targets = new Map<string, ArticleChoiceTarget>()
    if (Platform.OS !== 'web' && answer?.kind === 'collection') {
      answer.choices.forEach(({ id }) => targets.set(id, createRef<ViewInstance>()))
    }
    return targets
  }, [answer])

  const [request, setRequest] = useState<{ travelId: Travel['id']; revision: number }>()
  const travelId = travel?.id
  const onChoice = useCallback((id: string) => {
    if (travelId == null || answer?.kind !== 'collection' || !answer.choices.some((choice) => choice.id === id)) return
    if (Platform.OS === 'web' && typeof document !== 'undefined' && findChoiceHeading(id)) return
    setRequest((previous) => ({
      travelId,
      revision: previous?.travelId === travelId ? previous.revision + 1 : 1,
    }))

    const target = nativeTargets.get(id)
    if (target) scrollToNativeChoice(id, target)
  }, [answer, nativeTargets, scrollToNativeChoice, travelId])

  useEffect(() => {
    if (Platform.OS !== 'web' || answer?.kind !== 'collection' || typeof window === 'undefined') return
    let frame: number | undefined
    let retry: number | undefined
    const cancelRestore = () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame)
      if (retry !== undefined) window.clearTimeout(retry)
    }
    const restoreCurrentChoice = (initial: boolean) => {
      cancelRestore()
      const hash = window.location.hash
      const id = hash.slice(1)
      if (!answer.choices.some((choice) => choice.id === id)) return

      const heading = findChoiceHeading(id)
      // The SSR anchor already participates in the browser's fragment scroll.
      // Updating openRevision here would replace the body during hydration.
      if (initial && heading) return
      if (!heading) onChoice(id)

      const deadline = Date.now() + 2000
      const schedule = () => {
        frame = window.requestAnimationFrame(() => {
          if (window.location.hash !== hash || restoreChoiceHeading(id) || Date.now() >= deadline) return
          retry = window.setTimeout(schedule, 50)
        })
      }
      // Chromium can advance fragment history while preserving the previous
      // inner ScrollView offset. Recheck after the browser has restored scroll.
      schedule()
    }
    const handleHash = () => restoreCurrentChoice(false)
    const intentEvents = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const
    restoreCurrentChoice(true)
    window.addEventListener('hashchange', handleHash)
    intentEvents.forEach((event) => window.addEventListener(event, cancelRestore, true))
    return () => {
      cancelRestore()
      window.removeEventListener('hashchange', handleHash)
      intentEvents.forEach((event) => window.removeEventListener(event, cancelRestore, true))
    }
  }, [answer, onChoice])

  const openRevision = request && request.travelId === travelId ? request.revision : 0
  const body = useMemo<ArticleBody | null>(() => parsed && ({
    html: parsed.body,
    serverSanitized: parsed.serverSanitized,
    nativeTargets,
    openRevision,
  }), [nativeTargets, openRevision, parsed])

  return { answer, body, onChoice }
}
