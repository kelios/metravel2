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
    setRequest((previous) => ({
      travelId,
      revision: previous?.travelId === travelId ? previous.revision + 1 : 1,
    }))

    const target = nativeTargets.get(id)
    if (target) scrollToNativeChoice(id, target)
  }, [answer, nativeTargets, scrollToNativeChoice, travelId])

  useEffect(() => {
    if (Platform.OS !== 'web' || answer?.kind !== 'collection' || typeof window === 'undefined') return
    const handleHash = () => onChoice(window.location.hash.slice(1))
    handleHash()
    window.addEventListener('hashchange', handleHash)
    return () => window.removeEventListener('hashchange', handleHash)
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
