import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Animated,
  Easing,
  Image as RNImage,
  Platform,
} from 'react-native'

import { isIOSSafariUserAgent } from '@/components/ui/ImageCardMedia'
import { optimizeImageUrl } from '@/utils/imageOptimization'

type SlideSource = { uri?: string } | number | null | undefined

const getSlideRemoteUri = (source: SlideSource): string | null => {
  if (!source) return null

  if (typeof source === 'number') {
    // @ts-ignore RNImage.resolveAssetSource is available at runtime on web/native.
    const resolvedUri = RNImage.resolveAssetSource?.(source)?.uri
    return typeof resolvedUri === 'string' && resolvedUri.trim().length > 0
      ? resolvedUri.trim()
      : null
  }

  if (typeof source === 'object' && typeof source.uri === 'string') {
    const trimmedUri = source.uri.trim()
    return trimmedUri.length > 0 ? trimmedUri : null
  }

  return null
}

// #1171: высоту слайдера сюда больше не передаём — прокси ресайзит только по `w`,
// и второй аргумент лишь делал URL зависимым от измеренной высоты контейнера.
export const buildHomeHeroSlidePreloadUrl = (
  source: SlideSource,
  width: number,
): string | null => {
  const remoteUri = getSlideRemoteUri(source)
  if (!remoteUri) return null

  return (
    optimizeImageUrl(remoteUri, {
      width,
      quality: 75,
      fit: 'contain',
    }) ?? remoteUri
  )
}

export const shouldDisableHomeHeroSliderBlur = (
  userAgent: string,
  maxTouchPoints = 0,
): boolean => isIOSSafariUserAgent(userAgent, maxTouchPoints)

const SLIDE_PRELOAD_TIMEOUT_MS = 1000
export const HOME_HERO_SLIDER_AUTOPLAY_MS = 8000

// Загрузку кадра ведёт `Image.prefetch` платформы (на web — RN-Web ImageLoader
// из entry): своего загрузчика с `window.Image` в чанке главной нет. Ждём не
// дольше секунды, как и раньше; `false` — кадр не помечается загруженным.
const prefetchSlideImage = (uri: string): Promise<boolean> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<boolean>((resolve) => {
    timeoutId = setTimeout(() => resolve(false), SLIDE_PRELOAD_TIMEOUT_MS)
  })
  return Promise.race([
    RNImage.prefetch(uri).then(() => true, () => false),
    timeout,
  ]).finally(() => clearTimeout(timeoutId))
}

type UseHomeHeroSliderParams<TSlide> = {
  slides: readonly TSlide[]
  showSideSlider: boolean
  resetWhenInactive?: boolean
  sliderMediaWidth: number
  sliderHeight: number
  prefersReducedMotion: boolean
  getSlideSource: (slide: TSlide) => SlideSource
}

export const useHomeHeroSlider = <TSlide>({
  slides,
  showSideSlider,
  resetWhenInactive = false,
  sliderMediaWidth,
  sliderHeight,
  prefersReducedMotion,
  getSlideSource,
}: UseHomeHeroSliderParams<TSlide>) => {
  const waveBreath = useRef(new Animated.Value(0)).current
  const [activeSlide, setActiveSlide] = useState(0)
  const [visibleSlide, setVisibleSlide] = useState(0)
  const [fadingSlide, setFadingSlide] = useState<number | null>(null)
  const [loadedSlides, setLoadedSlides] = useState<Set<number>>(
    () => new Set([0]),
  )
  const previousVisibleSlideRef = useRef(0)
  const totalSlides = slides.length
  const [autoplayPaused, setAutoplayPaused] = useState(false)
  const [autoplayHovered, setAutoplayHoveredState] = useState(false)
  const [autoplayFocused, setAutoplayFocusedState] = useState(false)

  const loadedSlidesRef = useRef(loadedSlides)
  loadedSlidesRef.current = loadedSlides

  useEffect(() => {
    if (!resetWhenInactive || showSideSlider) return
    // The narrow layout used the static first featured route before SSR. Keep
    // that identity when a running desktop book becomes a narrow viewport.
    setActiveSlide(0)
    setVisibleSlide(0)
    setFadingSlide(null)
    previousVisibleSlideRef.current = 0
  }, [resetWhenInactive, showSideSlider])

  const markSlideAsLoaded = useCallback((slideIndex: number) => {
    setLoadedSlides((prev) => {
      if (prev.has(slideIndex)) return prev
      const next = new Set(prev)
      next.add(slideIndex)
      return next
    })
  }, [])

  useEffect(() => {
    if (Platform.OS !== 'web') {
      setVisibleSlide(activeSlide)
      markSlideAsLoaded(activeSlide)
      return
    }

    if (totalSlides === 0) return

    let cancelled = false

    const preloadSlide = async (slideIndex: number) => {
      if (loadedSlidesRef.current.has(slideIndex)) return

      const remoteUri = buildHomeHeroSlidePreloadUrl(
        getSlideSource(slides[slideIndex]),
        sliderMediaWidth,
      )

      if (!remoteUri) {
        if (!cancelled) markSlideAsLoaded(slideIndex)
        return
      }

      const preloadSucceeded = await prefetchSlideImage(remoteUri)
      if (!cancelled && preloadSucceeded) {
        markSlideAsLoaded(slideIndex)
      }
    }

    const nextSlide = (activeSlide + 1) % totalSlides
    void preloadSlide(activeSlide)
    void preloadSlide(nextSlide)

    return () => {
      cancelled = true
    }
  }, [
    activeSlide,
    getSlideSource,
    markSlideAsLoaded,
    sliderHeight,
    sliderMediaWidth,
    slides,
    totalSlides,
  ])

  useEffect(() => {
    if (totalSlides === 0) return

    if (activeSlide >= totalSlides) setActiveSlide(0)
    if (visibleSlide >= totalSlides) setVisibleSlide(0)
    setFadingSlide((current) =>
      current !== null && current >= totalSlides ? null : current,
    )
  }, [activeSlide, totalSlides, visibleSlide])

  useEffect(() => {
    if (loadedSlides.has(activeSlide)) {
      setVisibleSlide(activeSlide)
    }
  }, [activeSlide, loadedSlides])

  useEffect(() => {
    const previousVisibleSlide = previousVisibleSlideRef.current
    if (previousVisibleSlide === visibleSlide) return

    previousVisibleSlideRef.current = visibleSlide
    setFadingSlide(previousVisibleSlide)

    if (Platform.OS !== 'web') {
      setFadingSlide(null)
      return
    }

    const timeoutId = window.setTimeout(() => {
      setFadingSlide((current) =>
        current === previousVisibleSlide ? null : current,
      )
    }, 520)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [visibleSlide])

  const toggleAutoplay = useCallback(() => {
    setAutoplayPaused((paused) => !paused)
  }, [])

  const setAutoplayHovered = useCallback((hovered: boolean) => {
    setAutoplayHoveredState((current) => (current === hovered ? current : hovered))
  }, [])

  const setAutoplayFocused = useCallback((focused: boolean) => {
    setAutoplayFocusedState((current) => (current === focused ? current : focused))
  }, [])

  useEffect(() => {
    // Кнопка, наведение и фокус останавливают смену; reduced motion не даёт её включить.
    // Ручные prev/next ниже от этих флагов не зависят.
    if (
      !showSideSlider
      || prefersReducedMotion
      || totalSlides < 2
      || autoplayPaused
      || autoplayHovered
      || autoplayFocused
    ) {
      return
    }

    const interval = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % totalSlides)
    }, HOME_HERO_SLIDER_AUTOPLAY_MS)

    return () => clearInterval(interval)
  }, [
    autoplayFocused,
    autoplayHovered,
    autoplayPaused,
    prefersReducedMotion,
    showSideSlider,
    totalSlides,
  ])

  useEffect(() => {
    if (!showSideSlider || prefersReducedMotion) {
      waveBreath.stopAnimation()
      waveBreath.setValue(0)
      return
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(waveBreath, {
          toValue: 1,
          duration: 4200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(waveBreath, {
          toValue: 0,
          duration: 4200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    )

    loop.start()

    return () => {
      loop.stop()
      waveBreath.stopAnimation()
    }
  }, [prefersReducedMotion, showSideSlider, waveBreath])

  const handlePrevSlide = useCallback(() => {
    setActiveSlide((prev) =>
      totalSlides === 0 ? 0 : (prev - 1 + totalSlides) % totalSlides,
    )
  }, [totalSlides])

  const handleNextSlide = useCallback(() => {
    setActiveSlide((prev) =>
      totalSlides === 0 ? 0 : (prev + 1) % totalSlides,
    )
  }, [totalSlides])

  const renderedSlideIndices = useMemo(() => {
    if (
      fadingSlide === null ||
      fadingSlide === visibleSlide ||
      !loadedSlides.has(fadingSlide)
    ) {
      return [visibleSlide]
    }

    return [fadingSlide, visibleSlide]
  }, [fadingSlide, loadedSlides, visibleSlide])

  const topWaveAnimatedStyle = useMemo(
    () => ({
      opacity: waveBreath.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.34, 0.46, 0.38],
      }),
      transform: [
        {
          translateY: waveBreath.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -2],
          }),
        },
        {
          scaleX: waveBreath.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.014],
          }),
        },
        {
          scaleY: waveBreath.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.025],
          }),
        },
      ],
    }),
    [waveBreath],
  )

  const bottomWaveAnimatedStyle = useMemo(
    () => ({
      opacity: waveBreath.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.4, 0.54, 0.44],
      }),
      transform: [
        {
          translateY: waveBreath.interpolate({
            inputRange: [0, 1],
            outputRange: [0, 2],
          }),
        },
        {
          scaleX: waveBreath.interpolate({
            inputRange: [0, 1],
            outputRange: [1.01, 1.024],
          }),
        },
        {
          scaleY: waveBreath.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.036],
          }),
        },
      ],
    }),
    [waveBreath],
  )

  return {
    activeSlide,
    autoplayPaused,
    currentSlide: slides[visibleSlide],
    handleNextSlide,
    handlePrevSlide,
    setAutoplayFocused,
    setAutoplayHovered,
    toggleAutoplay,
    loadedSlides,
    markSlideAsLoaded,
    renderedSlideIndices,
    topWaveAnimatedStyle,
    bottomWaveAnimatedStyle,
    visibleSlide,
  }
}
