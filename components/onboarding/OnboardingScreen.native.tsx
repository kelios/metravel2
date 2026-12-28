// First-run onboarding (native only). Explains the three core values of MeTravel:
// real routes ("travel book"), city quests, and the nearby map.
// Shown once over the home tab; the "seen" flag lives in AsyncStorage.
// Web has a no-op sibling (OnboardingScreen.tsx): the web app has no first-run onboarding.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  BackHandler,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { hapticImpact } from '@/utils/haptics'
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'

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

// The help route and the native overlay are siblings. Publish only a command,
// never a queued request or persisted state, while the root can accept it.
const useReplayCommand = create<{ open: (() => void) | null }>(() => ({ open: null }))

export function ReplayOnboardingButton() {
  const { t } = useTranslation()
  const open = useReplayCommand(state => state.open)
  if (!open) return null
  return (
    <Button
      testID="native-onboarding-replay"
      label={t('sharedStatic:onboarding.replay')}
      variant="secondary"
      onPress={open}
    />
  )
}

export default function OnboardingScreen() {
  const [mode, setMode] = useState<'checking' | 'hidden' | 'first' | 'replay'>('checking')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const seen = await AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
        if (!cancelled) setMode(seen == null ? 'first' : 'hidden')
      } catch {
        if (!cancelled) setMode('hidden')
      }
    })()
    return () => { cancelled = true }
  }, [])

  useLayoutEffect(() => {
    if (mode !== 'hidden') return
    const open = () => {
      if (useReplayCommand.getState().open === open) setMode('replay')
    }
    useReplayCommand.setState({ open })
    return () => {
      if (useReplayCommand.getState().open === open) useReplayCommand.setState({ open: null })
    }
  }, [mode])

  const close = useCallback(() => setMode('hidden'), [])
  if (mode === 'checking' || mode === 'hidden') return null
  return <OnboardingSession replay={mode === 'replay'} close={close} />
}

function OnboardingSession({ replay, close }: { replay: boolean; close: () => void }) {
  const colors = useThemedColors()
  const { t } = useTranslation()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const scroll = useRef<ScrollViewInstance>(null)
  const [slideState, setSlideState] = useState({ index: 0 })
  const { index } = slideState
  const [dismissing, setDismissing] = useState(false)
  const slideRef = useRef(slideState)
  const activeRef = useRef(false)
  const dismissPendingRef = useRef(false)

  // Only an actually committed visible overlay owns its local transition.
  useLayoutEffect(() => {
    activeRef.current = true
    return () => { activeRef.current = false }
  }, [])

  const dismiss = useCallback(async () => {
    if (!activeRef.current || dismissPendingRef.current) return
    dismissPendingRef.current = true
    if (replay) {
      activeRef.current = false
      close()
      return
    }
    setDismissing(true)
    try { await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, '1') } catch {
      // Storage unavailable → still allow explicit completion, as before.
    }
    if (!activeRef.current) return
    activeRef.current = false
    close()
  }, [close, replay])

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
  // At slide one only replay can exit. First-run completion is explicit.
  const previous = useCallback((): boolean => {
    if (!activeRef.current) return false
    if (dismissPendingRef.current) return true
    if (slideRef.current.index === 0) {
      if (replay) void dismiss()
      return true
    }
    const next = { index: slideRef.current.index - 1 }
    slideRef.current = next
    setSlideState(next)
    hapticImpact('light')
    return true
  }, [dismiss, replay])

  const onPrevious = useCallback(() => {
    if (slideRef.current === slideState) previous()
  }, [slideState, previous])

  useLayoutEffect(() => {
    if (Platform.OS !== 'android') return undefined
    const subscription = BackHandler.addEventListener('hardwareBackPress', previous)
    return () => subscription.remove()
  }, [previous])

  const step = t('sharedStatic:onboarding.step', { current: index + 1, total: SLIDES.length })
  const lastIndex = useRef(index)
  useLayoutEffect(() => {
    if (lastIndex.current === index) return
    lastIndex.current = index
    scroll.current?.scrollTo({ y: 0, animated: false })
    AccessibilityInfo.announceForAccessibility(step)
  }, [index, step])

  const isLast = index === SLIDES.length - 1
  const slide = SLIDES[index]
  const styles = createStyles(colors)
  const margin = DESIGN_TOKENS.spacing.xs
  const padding = {
    paddingTop: insets.top + margin,
    paddingBottom: insets.bottom + margin,
    paddingLeft: insets.left + margin,
    paddingRight: insets.right + margin,
  }
  const bounds = {
    maxWidth: Math.max(0, Math.min(420, width - padding.paddingLeft - padding.paddingRight)),
    maxHeight: Math.max(0, height - padding.paddingTop - padding.paddingBottom),
  }

  return (
    <View
      style={[styles.overlay, padding]}
      pointerEvents="auto"
      accessibilityViewIsModal
      onAccessibilityEscape={() => { previous() }}
      testID="native-onboarding-overlay"
    >
      <ScrollView
        ref={scroll}
        testID="native-onboarding-scroll"
        style={[styles.card, bounds]}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="never"
      >
        <View style={styles.iconBadge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Feather name={slide.icon} size={36} color={colors.primaryDark} allowFontScaling={false} />
        </View>

        <Text style={styles.title} accessibilityRole="header">{slide.title}</Text>
        <Text style={styles.body}>{slide.body}</Text>

        <View accessible accessibilityRole="text" accessibilityLabel={step}>
          <View
            testID="native-onboarding-dots"
            style={styles.dots}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {SLIDES.map((item, i) => (
              <View key={item.icon} style={[styles.dot, i === index && styles.dotActive]} />
            ))}
          </View>
        </View>

        <ButtonGroup align="center">
          {index > 0 ? (
            <Button
              label={i18nT('navigation:components.layout.HeaderContextBar.nazad_ffc60b96')}
              onPress={onPrevious}
              variant="ghost"
              iconOnly
              icon={<Feather name="arrow-left" allowFontScaling={false} size={18} color={colors.text} />}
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
          />
        </ButtonGroup>
      </ScrollView>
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
      backgroundColor: colors.overlay,
    },
    card: {
      width: '100%',
      flexGrow: 0,
      flexShrink: 1,
      minHeight: 0,
      borderRadius: DESIGN_TOKENS.radii.xl,
      backgroundColor: colors.surface,
      ...DESIGN_TOKENS.elevation[4],
    },
    content: {
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.lg,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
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
