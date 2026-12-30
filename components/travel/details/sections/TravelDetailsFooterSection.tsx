import React, { useMemo } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { useIsFocused } from 'expo-router'
import { useTravelOwnPath } from '@/components/travel/details/useTravelOwnPath'
import { PublicSeriesSlot } from '@/components/travel/series/TravelSeriesSlots'
import { resolveTravelPublicationStatus } from '@/utils/travelDraftStatus'

import ShareButtons from '@/components/travel/ShareButtons'
import CTASection from '@/components/travel/CTASection'
import EmailSubscriptionForm from '@/components/common/EmailSubscriptionForm'
import TelegramDiscussionSection from '@/components/travel/TelegramDiscussionSection'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import type { Travel } from '@/types/types'
import { buildIndexableTravelPath, getTravelCanonicalUrl } from '@/utils/travelSeo'
import { buildTravelPath } from '@/utils/routePaths'

import { useTravelDetailsStyles } from '../TravelDetailsStyles'
import { translate as i18nT } from '@/i18n'


export const TravelDetailsFooterSection: React.FC<{ travel: Travel; isMobile: boolean }> = React.memo(({
  travel,
  isMobile,
}) => {
  const styles = useTravelDetailsStyles()
  const colors = useThemedColors()
  const focused = useIsFocused()
  const ownPath = useTravelOwnPath()
  const explicitlyFalse = (value: unknown) => value === false || value === 0 || value === '0' || value === 'false'
  const seriesEligible = resolveTravelPublicationStatus(travel) === 'published' && !explicitlyFalse(travel.publish)
    && !explicitlyFalse(travel.moderation) && (Platform.OS !== 'web' || buildIndexableTravelPath(travel.slug) !== null && ownPath === buildTravelPath(travel.slug))
  const footerStyles = useMemo(
    () =>
      StyleSheet.create({
        compactSection: {
          marginBottom: DESIGN_TOKENS.spacing.md,
        },
        // Блок обсуждения открывает футер и стоит сразу за секцией комментариев,
        // у которой нет нижнего отступа. Собственный marginTop держит ритм секций
        // страницы (см. sectionContainer) независимо от соседа сверху.
        leadSection: {
          marginTop: DESIGN_TOKENS.spacing.xl,
        },
        combinedCard: {
          width: '100%',
          backgroundColor: colors.surface,
          borderRadius: DESIGN_TOKENS.radii.sm,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          borderStyle: 'solid',
          padding: DESIGN_TOKENS.spacing.lg,
          flexDirection: 'row',
          alignItems: 'stretch',
          gap: DESIGN_TOKENS.spacing.lg,
          ...(Platform.OS === 'web'
            ? ({
                boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
              } as any)
            : {}),
        },
        sharePane: {
          flex: 1,
          minWidth: 0,
          justifyContent: 'flex-start',
        },
        actionPane: {
          width: 430,
          maxWidth: '42%',
          justifyContent: 'center',
        },
        combinedDivider: {
          width: 1,
          backgroundColor: colors.borderStrong,
          alignSelf: 'stretch',
        },
      }),
    [colors]
  )

  return (
    <>
      {seriesEligible ? <PublicSeriesSlot kind="travel" id={travel.id} active={focused} /> : null}
      <View
        testID="travel-details-telegram"
        accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsFooterSection.obsuzhdenie_v_telegram_63bdc570')}
        accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
        style={[styles.sectionContainer, footerStyles.compactSection, footerStyles.leadSection]}
      >
        <TelegramDiscussionSection travel={travel} />
      </View>

      {!isMobile && (
        <View
          testID="travel-details-share"
          accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsFooterSection.podelitsya_marshrutom_18019d80')}
          accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
          style={[styles.sectionContainer, footerStyles.compactSection]}
        >
          <View style={footerStyles.combinedCard}>
            <View style={footerStyles.sharePane}>
              <ShareButtons travel={travel} surface="plain" />
            </View>
            <View style={footerStyles.combinedDivider} />
            <View style={footerStyles.actionPane}>
              <CTASection travel={travel} surface="plain" />
            </View>
          </View>
        </View>
      )}

      {isMobile && (
        <View
          testID="travel-details-cta"
          accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsFooterSection.prizyv_k_deystviyu_f84d6e75')}
          accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
          style={[styles.sectionContainer, footerStyles.compactSection]}
        >
          <CTASection travel={travel} />
        </View>
      )}

      <View
        testID="travel-details-email-subscribe"
        style={footerStyles.compactSection}
      >
        <EmailSubscriptionForm
          source="article"
          pageUrl={getTravelCanonicalUrl(travel)}
          title={i18nT('sharedStatic:subscription.articleTitle')}
          subtitle={i18nT('sharedStatic:subscription.articleSubtitle')}
          clientOnly
        />
      </View>
    </>
  )
})

TravelDetailsFooterSection.displayName = 'TravelDetailsFooterSection'
