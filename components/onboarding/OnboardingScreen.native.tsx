// First-run onboarding (native only). Explains the three core values of MeTravel:
// real routes ("travel book"), city quests, and the nearby map.
// Shown once over the home tab; the "seen" flag lives in AsyncStorage.
// Web has a no-op sibling (OnboardingScreen.tsx): the web app has no first-run onboarding.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { hapticImpact } from '@/utils/haptics'
import { translate as i18nT } from '@/i18n'


const ONBOARDING_STORAGE_KEY = 'metravel.onboarding.v1'

type Slide = {
  icon: keyof typeof Feather.glyphMap
  title: string
  body: string
}

const SLIDES: Slide[] = [
  {
    icon: 'book-open',
    get title() { return i18nT('sharedStatic:components.onboarding.OnboardingScreen.kniga_puteshestviy_1203c656') },
    get body() { return i18nT('sharedStatic:onboarding.travelBook.body') },
  },
  {
    icon: 'map-pin',
    get title() { return i18nT('sharedStatic:components.onboarding.OnboardingScreen.gorodskie_kvesty_e3751b8f') },
    get body() { return i18nT('sharedStatic:onboarding.quests.body') },
  },
  {
    icon: 'compass',
    get title() { return i18nT('sharedStatic:components.onboarding.OnboardingScreen.karta_i_mesta_ryadom_cf21d908') },
    get body() { return i18nT('sharedStatic:onboarding.map.body') },
  },
]

export default function OnboardingScreen() {
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const [checked, setChecked] = useState(false)
  const [visible, setVisible] = useState(false)
  const [slideState, setSlideState] = useState({ index: 0 })
  const { index } = slideState
  const [dismissing, setDismissing] = useState(false)
  const slideRef = useRef(slideState)
  const activeRef = useRef(false)
  const dismissPendingRef = useRef(false)

  // Only an actually committed visible overlay owns its local transition.
  useLayoutEffect(() => {
    activeRef.current = checked && visible
    return () => { activeRef.current = false }
  }, [checked, visible])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const seen = await AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
        if (!cancelled) setVisible(seen == null)
      } catch {
        // Storage unavailable → don't block the app, just skip onboarding.
        if (!cancelled) setVisible(false)
      } finally {
        if (!cancelled) setChecked(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const dismiss = useCallback(async () => {
    if (!activeRef.current || dismissPendingRef.current) return
    dismissPendingRef.current = true
    setDismissing(true)
    try { await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, '1') } catch {
      // Storage unavailable → still allow explicit completion, as before.
    }
    if (!activeRef.current) return
    activeRef.current = false
    setVisible(false)
  }, [])

  const onSkip = useCallback(() => {
    if (!activeRef.current || dismissPendingRef.current || slideRef.current !== slideState || index >= SLIDES.length - 1) return
    hapticImpact('light')
    void dismiss()
  }, [dismiss, index, slideState])

  const onNext = useCallback(() => {
    if (!activeRef.current || dismissPendingRef.current || slideRef.current !== slideState) return
    hapticImpact('light')
    if (index >= SLIDES.length - 1) {
      void dismiss()
      return
    }
    const next = { index: index + 1 }
    slideRef.current = next
    setSlideState(next)
  }, [dismiss, index, slideState])

  // Android Back and iOS accessibility escape are local to the onboarding.
  // At slide one they consume the action without marking seen or navigating;
  // only the explicit Skip/Start buttons persist completion.
  const previous = useCallback((): boolean => {
    if (!activeRef.current) return false
    if (dismissPendingRef.current || slideRef.current.index === 0) return true
    const next = { index: slideRef.current.index - 1 }
    slideRef.current = next
    setSlideState(next)
    hapticImpact('light')
    return true
  }, [])

  const onPrevious = useCallback(() => {
    if (slideRef.current === slideState) previous()
  }, [slideState, previous])

  useLayoutEffect(() => {
    if (Platform.OS !== 'android' || !checked || !visible) return undefined
    const subscription = BackHandler.addEventListener('hardwareBackPress', previous)
    return () => subscription.remove()
  }, [checked, visible, previous])

  if (!checked || !visible) return null

  const isLast = index === SLIDES.length - 1
  const slide = SLIDES[index]
  const styles = createStyles(colors)
  const cardMaxWidth = Math.min(width - DESIGN_TOKENS.spacing.lg * 2, 420)

  return (
    <View style={styles.overlay} pointerEvents="auto" onAccessibilityEscape={() => { previous() }} testID="native-onboarding-overlay">
      <View style={[styles.card, { maxWidth: cardMaxWidth }]}>
        <View style={styles.iconBadge}>
          <Feather name={slide.icon} size={36} color={colors.primaryDark} />
        </View>

        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.body}>{slide.body}</Text>

        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View
              key={s.title}
              style={[styles.dot, i === index && styles.dotActive]}
            />
          ))}
        </View>

        <ButtonGroup align="center">
          {index > 0 ? (
            <Button
              label={i18nT('navigation:components.layout.HeaderContextBar.nazad_ffc60b96')}
              onPress={onPrevious}
              variant="ghost"
              iconOnly
              icon={<Feather name="arrow-left" size={18} color={colors.text} />}
              disabled={dismissing}
              testID="native-onboarding-previous"
            />
          ) : null}
          {!isLast ? (
            <Button
              label={i18nT('shared:components.onboarding.OnboardingScreen.propustit_f77c246d')}
              onPress={onSkip}
              disabled={dismissing}
              testID="native-onboarding-skip"
              variant="ghost"
              accessibilityLabel={i18nT('shared:components.onboarding.OnboardingScreen.propustit_onbording_fe00491b')}
            />
          ) : null}
          <Button
            label={isLast ? i18nT('shared:components.onboarding.OnboardingScreen.nachat_f0b6b299') : i18nT('shared:components.onboarding.OnboardingScreen.dalee_4fb75bfb')}
            onPress={onNext}
            disabled={dismissing}
            testID="native-onboarding-next"
            variant="primary"
            icon={<Feather name={isLast ? 'check' : 'arrow-right'} size={18} color={colors.textOnPrimary} />}
            iconPosition="right"
          />
        </ButtonGroup>
      </View>
    </View>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFill,
      zIndex: 9998,
      elevation: 9998,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: DESIGN_TOKENS.spacing.lg,
      backgroundColor: colors.overlay,
    },
    card: {
      width: '100%',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.xl,
      paddingHorizontal: DESIGN_TOKENS.spacing.lg,
      borderRadius: DESIGN_TOKENS.radii.xl,
      backgroundColor: colors.surface,
      ...DESIGN_TOKENS.elevation[4],
    },
    iconBadge: {
      width: 72,
      height: 72,
      borderRadius: DESIGN_TOKENS.radii.lg,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      marginBottom: DESIGN_TOKENS.spacing.xs,
    },
    title: {
      ...DESIGN_TOKENS.typography.scale.h1,
      color: colors.text,
      textAlign: 'center',
    },
    body: {
      ...DESIGN_TOKENS.typography.scale.body,
      color: colors.textMuted,
      textAlign: 'center',
      marginBottom: DESIGN_TOKENS.spacing.xs,
    },
    dots: {
      flexDirection: 'row',
      gap: DESIGN_TOKENS.spacing.xs,
      marginVertical: DESIGN_TOKENS.spacing.sm,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: colors.border,
    },
    dotActive: {
      width: 22,
      backgroundColor: colors.primary,
    },
  })
