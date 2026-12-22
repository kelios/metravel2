import React from 'react'
import { Platform, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import LinkPressable from '@/components/ui/LinkPressable'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { globalFocusStyles } from '@/styles/globalFocus'
import { headingLevel1Props } from '@/utils/webProps'
import { translate as i18nT } from '@/i18n'


interface ErrorStateStyles {
  safeArea: object
  errorContainer: object
  errorTitle: object
  errorText: object
}

interface MissingParamErrorProps {
  styles: ErrorStateStyles
  seoBlock: React.ReactNode
  onGoHome: () => void
}

export function MissingParamError({ styles, seoBlock, onGoHome }: MissingParamErrorProps) {
  return (
    <>
      {seoBlock}
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.errorContainer} role="alert">
          <Text style={styles.errorTitle}>{i18nT('travel:components.travel.details.TravelDetailsErrorStates.puteshestvie_ne_naydeno_9fd534f7')}</Text>
          <Text style={styles.errorText}>{i18nT('travel:components.travel.details.TravelDetailsErrorStates.v_ssylke_otsutstvuet_identifikator_puteshest_c0021f5b')}</Text>
          <Button
            onPress={onGoHome}
            variant="primary"
            label={i18nT('travel:components.travel.details.TravelDetailsErrorStates.na_glavnuyu_c35a9aeb')}
            accessibilityLabel={i18nT('travel:components.travel.details.TravelDetailsErrorStates.na_glavnuyu_c35a9aeb')}
          />
        </View>
      </SafeAreaView>
    </>
  )
}

interface LoadErrorProps {
  styles: ErrorStateStyles
  seoBlock: React.ReactNode
  errorMessage?: string
  errorStatus?: number | null
  onRetry: () => void
  onGoHome: () => void
  onOpenSaved: () => void
}

function isNotFoundError(message?: string): boolean {
  if (!message) return false
  return new RegExp(i18nT('travel:components.travel.details.TravelDetailsErrorStates.notFoundPattern'), 'i').test(message)
}

function isRateLimitedError(message?: string): boolean {
  if (!message) return false
  return new RegExp(i18nT('travel:components.travel.details.TravelDetailsErrorStates.rateLimitedPattern'), 'i').test(message)
}

export function TravelNotFound({ styles }: { styles: ErrorStateStyles }) {
  const colors = useThemedColors()
  const title = i18nT('travel:components.travel.details.TravelDetailsErrorStates.notFoundTitle')
  const text = i18nT('travel:components.travel.details.TravelDetailsErrorStates.notFoundText')
  return (
    <>
      <InstantSEO title={title} description={text} robots="noindex, follow" />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.errorContainer} testID="travel-not-found">
          <Text style={styles.errorTitle} {...headingLevel1Props()}>{title}</Text>
          <Text style={styles.errorText}>{text}</Text>
          <LinkPressable href="/search" style={[searchLinkStyle, globalFocusStyles.focusable]}>
            <Text style={{ color: colors.primaryText, textDecorationLine: 'underline' }}>
              {i18nT('travel:components.travel.details.TravelDetailsErrorStates.searchRoutes')}
            </Text>
          </LinkPressable>
        </View>
      </SafeAreaView>
    </>
  )
}

export function LoadError({ styles, seoBlock, errorMessage, errorStatus, onRetry, onGoHome, onOpenSaved }: LoadErrorProps) {
  const isWeb = Platform.OS === 'web'
  const notFound = isWeb ? errorStatus === 404 : isNotFoundError(errorMessage)
  const rateLimited = !notFound && (isWeb ? errorStatus === 429 : isRateLimitedError(errorMessage))
  const offlineMissing = errorMessage === 'OFFLINE_CONTENT_NOT_SAVED'

  if (isWeb && notFound && !offlineMissing) return <TravelNotFound styles={styles} />

  let title = i18nT('travel:components.travel.details.TravelDetailsErrorStates.ne_udalos_zagruzit_puteshestvie_6ea4cf0c')
  let text = i18nT('travel:components.travel.details.TravelDetailsErrorStates.proverte_podklyuchenie_k_internetu_i_poprobu_be33bf61')
  if (offlineMissing) {
    title = i18nT('offline:missingTitle')
    text = i18nT('offline:missingDescription')
  } else if (notFound) {
    title = i18nT('travel:components.travel.details.TravelDetailsErrorStates.notFoundTitle')
    text = i18nT('travel:components.travel.details.TravelDetailsErrorStates.notFoundText')
  } else if (rateLimited) {
    title = i18nT('travel:components.travel.details.TravelDetailsErrorStates.rateLimitedTitle')
    text = i18nT('travel:components.travel.details.TravelDetailsErrorStates.rateLimitedText')
  }

  return (
    <>
      {seoBlock}
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.errorContainer} role="alert">
          <Text style={styles.errorTitle}>{title}</Text>
          <Text style={styles.errorText}>{text}</Text>
          <ButtonGroup align="center">
            <Button
              onPress={onGoHome}
              variant={notFound ? 'primary' : 'ghost'}
              label={i18nT('travel:components.travel.details.TravelDetailsErrorStates.na_glavnuyu_c35a9aeb')}
              accessibilityLabel={i18nT('travel:components.travel.details.TravelDetailsErrorStates.na_glavnuyu_c35a9aeb')}
            />
            {offlineMissing ? (
              <Button
                onPress={onOpenSaved}
                variant="primary"
                label={i18nT('offline:openSaved')}
                accessibilityLabel={i18nT('offline:openSaved')}
              />
            ) : !notFound && (
              <Button
                onPress={onRetry}
                variant="primary"
                label={i18nT('travel:components.travel.details.TravelDetailsErrorStates.povtorit_5acae0b1')}
                accessibilityLabel={i18nT('travel:components.travel.details.TravelDetailsErrorStates.povtorit_5acae0b1')}
              />
            )}
          </ButtonGroup>
        </View>
      </SafeAreaView>
    </>
  )
}

const searchLinkStyle = {
  minHeight: 44,
  justifyContent: 'center',
  paddingHorizontal: DESIGN_TOKENS.spacing.sm,
} as const
