import React from 'react'
import { Text } from 'react-native'
import type { Href } from 'expo-router'

import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useQuestContentLocale } from '@/hooks/useQuestContentLocale'
import { useThemedColors } from '@/hooks/useTheme'
import { DEFAULT_LOCALE, isSupportedLocale } from '@/i18n/config'
import { useTranslation } from '@/i18n/LocaleProvider'
import { buildQuestLocalePath } from '@/utils/questLocaleRouting'

// Editorial cross-links are explicit; the story remains plain text.
const BREST_FORTRESS = {
  cityId: 12,
  slug: 'brest-fortress',
  labelKey: 'questShareStatic:relatedQuest.brestFortress',
} as const

export default function QuestIntroRelatedLink({ questId }: { questId: string }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const contentLocale = useQuestContentLocale()
  const locale = isSupportedLocale(contentLocale) ? contentLocale : DEFAULT_LOCALE
  if (questId === 'hel-fishermen') {
    // The verified city hub is a Russian server document, even from a Polish quest.
    // A native anchor deliberately bypasses Expo SPA for this destination.
    return <a
      href="/quests/hel"
      hrefLang="ru"
      data-testid="quest-intro-city-hub"
      style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', color: colors.brandText, textDecoration: 'underline' }}
    >{t('questShareStatic:relatedQuest.helCity', { lng: locale })}</a>
  }
  if (questId !== 'brest-lantern') return null

  const href = buildQuestLocalePath(BREST_FORTRESS.cityId, BREST_FORTRESS.slug, locale)
  if (!href) return null

  return (
    <LinkPressable
      href={href as Href}
      testID="quest-intro-related-link"
      style={{ minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingVertical: DESIGN_TOKENS.spacing.xs }}
    >
      <Text style={{ color: colors.brandText, textDecorationLine: 'underline' }}>
        {t(BREST_FORTRESS.labelKey, { lng: locale })}
      </Text>
    </LinkPressable>
  )
}
