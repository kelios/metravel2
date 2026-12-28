import React, { useCallback, useEffect } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'

import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { useFavoriteToggle } from '@/hooks/useFavoriteToggle'
import { useAuth } from '@/context/AuthContext'
import { useThemedColors } from '@/hooks/useTheme'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { armGuestTravelSync } from '@/utils/guestTravelFavorites'
import { buildArticleSaveAuthChoiceHref, buildExplicitLoginHref, buildRegistrationHref } from '@/utils/authNavigation'
import { saveGuestFavoriteIntent } from '@/utils/guestFavoriteIntent'
import {
  trackFavoriteIntentGuest,
  trackRegisterCtaClicked,
  trackRegisterCtaImpression,
} from '@/utils/growthFunnelAnalytics'
import { translate as i18nT } from '@/i18n'
import { rememberTravelRegisterBackFocus, TRAVEL_REGISTER_SAVE_CTA } from './travelRegisterBackFocus'

type TravelRegisterCtaSectionProps = {
  redirect?: string
  travelId?: string | number
  title?: string
  imageUrl?: string
  onHydrated?: () => void
}

export const TravelRegisterCtaSection: React.FC<TravelRegisterCtaSectionProps> = ({
  redirect,
  travelId,
  title,
  imageUrl,
  onHydrated,
}) => {
  useEffect(() => { onHydrated?.() }, [onHydrated])
  const { isAuthenticated } = useAuth()
  const colors = useThemedColors()
  const router = useRouter()
  const { toggle, isFavorite, pending } = useFavoriteToggle(travelId != null ? { id: travelId, type: 'travel' } : undefined)
  const local = Platform.OS === 'web' && travelId != null && !!title && !!redirect
  const saved = local && travelId != null && isFavorite(travelId, 'travel')
  const heading = saved
    ? i18nT('travel:components.travel.FavoriteButton.sohraneno_na_etom_ustroystve_cdc5e362')
    : i18nT('travel:components.travel.details.sections.TravelRegisterCtaSection.heading')
  const subtitle = local
    ? i18nT('travel:components.travel.FavoriteButton.voydite_chtoby_sinhronizirovat_hochu_poehat_f0f4f24d')
    : i18nT('travel:components.travel.details.sections.TravelRegisterCtaSection.subtitle')
  const ctaLabel = saved
    ? i18nT('travel:components.travel.OptimizedFavoriteButton.udalit_iz_hochu_poehat_2f50b03f')
    : i18nT('travel:components.travel.details.sections.TravelRegisterCtaSection.cta')
  const impression = useTrackedImpression(
    `travel_article:${redirect ?? 'unknown'}`,
    useCallback(() => {
      if (!isAuthenticated) {
        trackRegisterCtaImpression({
          source: 'travel_article',
          intent: 'favorite',
          authState: 'guest',
        })
      }
    }, [isAuthenticated]),
  )

  const handlePress = useCallback(() => {
    if (local && travelId != null && title && redirect) {
      void toggle({ id: travelId, type: 'travel', title, imageUrl, url: redirect, source: 'travel_article' })
      return
    }
    if (travelId != null && title && redirect) {
      trackFavoriteIntentGuest({
        itemType: 'travel',
        itemId: travelId,
        source: 'travel_article',
        url: redirect,
      })
      void saveGuestFavoriteIntent({
        id: String(travelId),
        type: 'travel',
        title,
        imageUrl,
        url: redirect,
        source: 'travel_article',
      })
    }
    const auth = { fallbackRedirect: redirect, intent: 'favorite', subject: title }
    const choice = buildArticleSaveAuthChoiceHref(auth)
    if (!choice) trackRegisterCtaClicked({ source: 'travel_article', intent: 'favorite', authState: 'guest' })
    const href = choice ?? buildRegistrationHref(auth)
    if (Platform.OS === 'web') rememberTravelRegisterBackFocus(href)
    router.push(href as never)
  }, [imageUrl, local, redirect, router, title, toggle, travelId])

  if (isAuthenticated) return null

  return (
    <View
      ref={impression.ref}
      onLayout={impression.onLayout}
      style={[
        styles.container,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
      accessibilityLabel={heading}
      accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
    >
      <Text
        style={[styles.heading, { color: colors.text }]}
        accessibilityRole={Platform.OS === 'web' ? ('heading' as any) : undefined}
        aria-level={2 as any}
      >
        {heading}
      </Text>
      {local ? (
        <LinkPressable
          href={buildExplicitLoginHref({ intent: 'favorite', fallbackRedirect: redirect }) as never}
          onPress={armGuestTravelSync}
          style={styles.syncLink}
        >
          <Text style={[styles.subtitle, { color: colors.primaryText }]}>{subtitle}</Text>
        </LinkPressable>
      ) : <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>}
      <Button
        testID={TRAVEL_REGISTER_SAVE_CTA}
        label={ctaLabel}
        onPress={handlePress}
        disabled={local && pending}
        variant="primary"
        accessibilityLabel={ctaLabel}
        style={styles.button}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginTop: 24,
    marginBottom: 12,
    padding: 18,
    borderWidth: 1,
    borderRadius: 8,
  },
  heading: {
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 26,
    marginBottom: 6,
  },
  syncLink: { minHeight: 44, justifyContent: 'center' },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 14,
  },
  button: {
    alignSelf: 'flex-start',
  },
})

export default React.memo(TravelRegisterCtaSection)
