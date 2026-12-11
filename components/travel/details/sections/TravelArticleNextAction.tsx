import React, { Suspense } from 'react'
import { Link, type Href } from 'expo-router'

import { TravelHeroFavoriteToggleSlot } from '../TravelHeroSlots'
import type { Travel } from '@/types/types'
import type { TravelLinkGraphResult } from '@/utils/travelLinkGraph'
import { relatedBookForSource } from '@/services/book/readyBooks/related'
import { useTranslation } from '@/i18n/LocaleProvider'
import { DESIGN_TOKENS } from '@/constants/designSystem'

type NextAction = { kind: 'book'; href: Href; title: string }
  | { kind: 'quest'; href: Href }
  | { kind: 'save' }

export function selectTravelArticleNextAction(travelId: number, graph?: TravelLinkGraphResult): NextAction | null {
  if (travelId === 169) {
    const pointId = 2633
    const book = relatedBookForSource({ pointId })
    return book ? { kind: 'book', href: `/books/${book.slug}?from=travel&stop=point-${pointId}`, title: book.title } : null
  }
  if (travelId === 384 && graph?.state === 'available' && graph.quests.some(
    ({ quest }) => quest.quest_id === 'krakow-zakrzowek' && Number(quest.city_id) === 1,
  )) return { kind: 'quest', href: '/quests/1/krakow-zakrzowek' }
  if (travelId === 465) return { kind: 'save' }
  return null
}

export function TravelArticleNextAction({ action, travel, isMobile }: {
  action: NextAction
  travel: Travel
  isMobile: boolean
}) {
  const { t } = useTranslation()

  return (
    <div data-travel-next-action={action.kind} style={{ marginBlock: DESIGN_TOKENS.spacing.md }}>
      {action.kind === 'save' ? (
        <Suspense fallback={null}>
          <TravelHeroFavoriteToggleSlot travel={travel} isMobile={isMobile} placement="article" />
        </Suspense>
      ) : (
        <Link href={action.href} style={{
          color: 'var(--color-primary)',
          display: 'flex',
          alignItems: 'center',
          minHeight: DESIGN_TOKENS.touchTarget.minHeight,
          fontWeight: '600',
          textDecorationLine: 'underline',
        }}>
          {action.kind === 'book'
            ? t('travel:articleNext.book', { title: action.title })
            : t('travel:articleNext.quest')}
        </Link>
      )}
    </div>
  )
}
