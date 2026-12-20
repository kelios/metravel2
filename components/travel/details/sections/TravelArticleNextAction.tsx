import React, { Suspense } from 'react'
import { Link } from 'expo-router'

import { TravelHeroFavoriteToggleSlot } from '../TravelHeroSlots'
import type { Travel } from '@/types/types'
import { useTranslation } from '@/i18n/LocaleProvider'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { TravelArticleNextActionKind } from './selectTravelArticleNextAction'

export function TravelArticleNextAction({ action, travel, isMobile }: {
  action: TravelArticleNextActionKind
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
          color: 'var(--color-primaryText)',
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
