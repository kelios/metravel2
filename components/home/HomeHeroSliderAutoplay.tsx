import { useEffect, useState, type RefObject } from 'react'
import { Pressable, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { translate as i18nT } from '@/i18n'
import { webAccessibilityProps } from '@/utils/webProps'
import { homeFocusRing } from './HomeHeroParts'

export const HOME_HERO_SLIDER_AUTOPLAY_MS = 8000

export type HomeHeroSliderAutoplayProps = {
  /** Живая ширина книги, больше одного слайда и нет reduced motion. */
  active: boolean
  /** Кадр слайдера: наведение и фокус внутри него останавливают смену. */
  frameRef: RefObject<unknown>
  isWeb: boolean
  onAdvance: () => void
  sliderIconColor: string
  styles: any
}

// Автосмена слайдов главной целиком: таймер, пауза по кнопке, наведению и
// фокусу (#4010). Модуль грузится после гидратации отдельным чанком (#4307):
// пока его нет, слайды сами не листаются, поэтому автосмены без способа её
// остановить не бывает. Стрелки от модуля не зависят.
export default function HomeHeroSliderAutoplay({
  active,
  frameRef,
  isWeb,
  onAdvance,
  sliderIconColor,
  styles,
}: HomeHeroSliderAutoplayProps) {
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!isWeb || !active) return
    const node = frameRef.current as HTMLElement | null
    if (!node || typeof node.addEventListener !== 'function') return

    const hoverOn = () => setHovered(true)
    const hoverOff = () => setHovered(false)
    // Фокус на самой кнопке паузы не держит таймер: иначе «воспроизвести» не
    // запускает смену, пока фокус не уйдёт. Слайд и стрелки по-прежнему ставят паузу.
    const focusHoldsTimer = (target: EventTarget | null) => !(
      target instanceof Element
      && target.closest('[data-testid="home-hero-slider-autoplay"]')
    )
    const focusOn = (event: Event) => setFocused(focusHoldsTimer(event.target))
    const focusOff = (event: Event) => {
      const next = event instanceof FocusEvent ? event.relatedTarget : null
      if (next instanceof Node && node.contains(next)) return
      setFocused(false)
    }
    node.addEventListener('mouseenter', hoverOn)
    node.addEventListener('mouseleave', hoverOff)
    node.addEventListener('focusin', focusOn)
    node.addEventListener('focusout', focusOff)
    if (typeof node.matches === 'function' && node.matches(':hover')) hoverOn()
    if (typeof document !== 'undefined' && document.activeElement && node.contains(document.activeElement)) {
      setFocused(focusHoldsTimer(document.activeElement))
    }
    return () => {
      node.removeEventListener('mouseenter', hoverOn)
      node.removeEventListener('mouseleave', hoverOff)
      node.removeEventListener('focusin', focusOn)
      node.removeEventListener('focusout', focusOff)
      setHovered(false)
      setFocused(false)
    }
  }, [active, frameRef, isWeb])

  useEffect(() => {
    // Ручные prev/next от этих флагов не зависят.
    if (!active || paused || hovered || focused) return
    const interval = setInterval(onAdvance, HOME_HERO_SLIDER_AUTOPLAY_MS)
    return () => clearInterval(interval)
  }, [active, focused, hovered, onAdvance, paused])

  if (!active) return null

  const label = i18nT(
    paused
      ? 'home:components.home.HomeHeroBookLayout.vozobnovit_avtomaticheskuyu_smenu_slaydov_25c169cf'
      : 'home:components.home.HomeHeroBookLayout.ostanovit_avtomaticheskuyu_smenu_slaydov_95603d60',
  )
  return (
    <Pressable
      testID="home-hero-slider-autoplay"
      onPress={() => setPaused((current) => !current)}
      style={({ focused: ringed }: any) => [
        styles.sliderNavBtnHitArea,
        isWeb && ringed && homeFocusRing(sliderIconColor),
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(isWeb ? webAccessibilityProps({ 'aria-pressed': paused }) : null)}
    >
      {({ hovered: buttonHovered }: any) => (
        <View style={[styles.sliderNavBtn, buttonHovered && styles.sliderNavBtnHover]}>
          <Feather
            name={paused ? 'play' : 'pause'}
            size={14}
            color={sliderIconColor}
            {...webAccessibilityProps({ 'aria-hidden': true, focusable: false })}
          />
        </View>
      )}
    </Pressable>
  )
}
