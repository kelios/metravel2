// Запрос согласия на телеметрию приложения при первом запуске (решение
// владельца 29.11.2026, App Review 5.1.1). Только native: на web телеметрии
// приложения нет, там свой баннер cookies (components/layout/ConsentBanner).
//
// Оверлей — абсолютный View, а не RN Modal: модальный UIViewController на iOS
// мешал бы системным листам входа через Apple/Google/Facebook. Навигация под ним
// работает: cold-start Universal Link открывает свой экран, запрос ложится
// поверх после снятия splash. Биометрический замок (zIndex 9999) — выше.

import { useCallback } from 'react'
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { router, usePathname } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { selectLaunchReady, useLaunchReadinessStore } from '@/stores/launchReadinessStore'
import { setAppTelemetryEnabled } from '@/utils/appTelemetry'
import { hapticImpact } from '@/utils/haptics'

/** Пока человек читает политику, запрос не закрывает её текст. */
const PRIVACY_PATH = '/privacy'

export default function AppTelemetryConsentPrompt() {
  const colors = useThemedColors()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const pathname = usePathname()
  const launchReady = useLaunchReadinessStore(selectLaunchReady)

  const answer = useCallback((granted: boolean) => {
    hapticImpact('light')
    void setAppTelemetryEnabled(granted)
  }, [])

  if (!launchReady || pathname === PRIVACY_PATH) return null

  const styles = createStyles(colors)
  const title = i18nT('common:appTelemetry.consentTitle')
  const cardMaxWidth = Math.min(width - DESIGN_TOKENS.spacing.lg * 2 - insets.left - insets.right, 440)

  return (
    <View
      style={[
        styles.overlay,
        {
          paddingTop: insets.top + DESIGN_TOKENS.spacing.lg,
          paddingBottom: insets.bottom + DESIGN_TOKENS.spacing.lg,
          paddingLeft: insets.left + DESIGN_TOKENS.spacing.lg,
          paddingRight: insets.right + DESIGN_TOKENS.spacing.lg,
        },
      ]}
      pointerEvents="auto"
      // VoiceOver скрывает соседей этого View — экран приложения под запросом.
      // На карточке флаг не действует: внутри оверлея у неё нет соседей.
      accessibilityViewIsModal
      testID="app-telemetry-consent"
    >
      <View style={[styles.card, { maxWidth: cardMaxWidth }]}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} bounces={false}>
          <View style={styles.iconBadge}>
            <Feather name="activity" size={32} color={colors.primaryDark} />
          </View>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          <Text style={styles.body}>{i18nT('common:appTelemetry.consentLead')}</Text>
          <Text style={styles.body}>{i18nT('common:appTelemetry.consentCrashes')}</Text>
          <Text style={styles.body}>{i18nT('common:appTelemetry.consentUsage')}</Text>
          <Text style={styles.body}>{i18nT('common:appTelemetry.consentQuests')}</Text>
          <Text style={styles.muted}>{i18nT('common:appTelemetry.consentWhere')}</Text>
        </ScrollView>
        <View style={styles.actions}>
          <ButtonGroup align="end">
            <Button
              label={i18nT('common:appTelemetry.consentDecline')}
              onPress={() => answer(false)}
              variant="outline"
              testID="app-telemetry-consent-decline"
            />
            <Button
              label={i18nT('common:appTelemetry.consentAccept')}
              onPress={() => answer(true)}
              variant="primary"
              testID="app-telemetry-consent-accept"
            />
          </ButtonGroup>
          <Button
            label={i18nT('common:appTelemetry.consentPrivacy')}
            onPress={() => router.push(PRIVACY_PATH)}
            variant="ghost"
            size="sm"
            icon={<Feather name="file-text" size={16} color={colors.primaryText} />}
            testID="app-telemetry-consent-privacy"
          />
        </View>
      </View>
    </View>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFill,
      // Выше онбординга (9998 рендерится только после ответа), ниже биометрии (9999).
      zIndex: 9998,
      elevation: 9998,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.overlay,
    },
    card: {
      width: '100%',
      maxHeight: '100%',
      borderRadius: DESIGN_TOKENS.radii.xl,
      backgroundColor: colors.surface,
      paddingVertical: DESIGN_TOKENS.spacing.lg,
      ...DESIGN_TOKENS.elevation[4],
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    content: {
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.lg,
    },
    iconBadge: {
      width: 64,
      height: 64,
      borderRadius: DESIGN_TOKENS.radii.lg,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    title: {
      ...DESIGN_TOKENS.typography.scale.h2,
      color: colors.text,
      textAlign: 'center',
    },
    body: {
      ...DESIGN_TOKENS.typography.scale.body,
      color: colors.text,
      alignSelf: 'stretch',
    },
    muted: {
      ...DESIGN_TOKENS.typography.scale.body,
      color: colors.textMuted,
      alignSelf: 'stretch',
    },
    actions: {
      gap: DESIGN_TOKENS.spacing.sm,
      paddingTop: DESIGN_TOKENS.spacing.md,
      paddingHorizontal: DESIGN_TOKENS.spacing.lg,
      alignItems: 'stretch',
    },
  })
