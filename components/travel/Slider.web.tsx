import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react'
import { Text, TouchableOpacity, View, useWindowDimensions } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { useThemedColors } from '@/hooks/useTheme'
import type { SliderProps, SliderRef } from './sliderParts/types'
import SliderCaption from './sliderParts/SliderCaption'
import {
  DEFAULT_AR,
  MOBILE_HEIGHT_PERCENT,
  SLIDER_MAX_WIDTH,
  buildUriWeb,
  getSliderViewportFlags,
} from './sliderParts/utils'
import { MAX_VISIBLE_DOTS, createSliderStyles } from './sliderParts/styles'
import Slide from './sliderParts/Slide'
import { useSliderCore } from './sliderParts/useSliderCore'
import { useSliderTrack } from './sliderParts/useSliderTrack'
import { useSliderPointerDrag } from './sliderParts/useSliderPointerDrag'
import { injectSliderGlobalStyles } from './sliderParts/globalStyles'
import { translate as i18nT } from '@/i18n'
import { webStyle } from '@/utils/webProps'


export type { SliderImage, SliderProps, SliderRef } from './sliderParts/types'

// Only slides within current ± RENDER_WINDOW are mounted in the DOM. The track
// keeps full gallery width and each mounted slide is absolutely positioned at
// its real index, so scroll/drag math stays unchanged while far slides do not
// add RN Web nodes, blur prep, or image elements to the critical hero tree.
const RENDER_WINDOW = 2

const POINTER_EVENTS_NONE = { pointerEvents: 'none' as const }
const MANUAL_STATUS_STYLE = webStyle({
  position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap',
})
const MOBILE_ARROW_VISIBLE_STYLE = {
  opacity: 1,
  backgroundColor: 'rgba(0,0,0,0.42)',
  borderColor: 'rgba(255,255,255,0.28)',
} as any

function getNavOffset(isMobile: boolean, isTablet: boolean, insets: { left?: number; right?: number }) {
  if (isMobile) return 8
  if (isTablet) return 12
  return Math.max(44, 16 + Math.max(insets.left || 0, insets.right || 0))
}

function getArrowIconSize(isMobile: boolean, isTablet: boolean) {
  if (isMobile) return 16
  if (isTablet) return 18
  return 20
}

interface NavArrowButtonProps {
  direction: 'prev' | 'next'
  iconSize: number
  isMobile: boolean
  isTablet: boolean
  navOffset: number
  styles: Record<string, any>
  onPress: () => void
}

const NavArrowButton = memo(function NavArrowButton({
  direction,
  iconSize,
  isMobile,
  isTablet,
  navOffset,
  styles,
  onPress,
}: NavArrowButtonProps) {
  const sideStyle = isMobile ? styles.navBtnMobile : isTablet ? styles.navBtnTablet : styles.navBtnDesktop
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={direction === 'prev'
        ? i18nT('travel:components.travel.sliderParts.SliderOverlays.previous_slide_0743e7c4')
        : i18nT('travel:components.travel.sliderParts.SliderOverlays.next_slide_1cfb465a')}
      testID={`slider-arrow-${direction}`}
      onPress={onPress}
      activeOpacity={0.9}
      style={[
        styles.navBtn,
        sideStyle,
        isMobile && MOBILE_ARROW_VISIBLE_STYLE,
        direction === 'prev' ? { left: navOffset } : { right: navOffset },
      ]}
    >
      <View style={styles.arrowIconContainer}>
        <Feather
          name={direction === 'prev' ? 'chevron-left' : 'chevron-right'}
          size={iconSize}
          color="rgba(255,255,255,0.95)"
          style={styles.arrowIcon}
        />
      </View>
    </TouchableOpacity>
  )
})

interface NavArrowsProps {
  imagesLen: number
  isMobile: boolean
  isTablet: boolean
  hideArrowsOnMobile?: boolean
  navOffset: number
  styles: Record<string, any>
  onPrev: () => void
  onNext: () => void
}

const NavArrows = memo(function NavArrows({
  imagesLen,
  isMobile,
  isTablet,
  hideArrowsOnMobile,
  navOffset,
  styles,
  onPrev,
  onNext,
}: NavArrowsProps) {
  if (imagesLen < 2 || (isMobile && hideArrowsOnMobile)) return null
  const iconSize = getArrowIconSize(isMobile, isTablet)
  return (
    <>
      <NavArrowButton
        direction="prev"
        iconSize={iconSize}
        isMobile={isMobile}
        isTablet={isTablet}
        navOffset={navOffset}
        styles={styles}
        onPress={onPrev}
      />
      <NavArrowButton
        direction="next"
        iconSize={iconSize}
        isMobile={isMobile}
        isTablet={isTablet}
        navOffset={navOffset}
        styles={styles}
        onPress={onNext}
      />
    </>
  )
})

interface PaginationDotsProps {
  total: number
  currentIndex: number
  isMobile: boolean
  styles: Record<string, any>
}

const PaginationDots = memo(function PaginationDots({
  total,
  currentIndex,
  isMobile,
  styles,
}: PaginationDotsProps) {
  const dots = useMemo(() => {
    if (total <= MAX_VISIBLE_DOTS) {
      return Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.dot, i === currentIndex && styles.dotActive]} />
      ))
    }

    const half = Math.floor(MAX_VISIBLE_DOTS / 2)
    let windowStart = currentIndex - half
    let windowEnd = currentIndex + half
    if (windowStart < 0) {
      windowStart = 0
      windowEnd = MAX_VISIBLE_DOTS - 1
    }
    if (windowEnd >= total) {
      windowEnd = total - 1
      windowStart = total - MAX_VISIBLE_DOTS
    }

    return Array.from({ length: windowEnd - windowStart + 1 }, (_, offset) => {
      const i = windowStart + offset
      const distFromActive = Math.abs(i - currentIndex)
      const isEdge = i === windowStart || i === windowEnd
      const isActive = i === currentIndex

      let dotStyle: any
      if (isActive) dotStyle = [styles.dot, styles.dotActive]
      else if (isEdge && distFromActive >= 2) dotStyle = [styles.dot, styles.dotTiny]
      else if (distFromActive >= 2) dotStyle = [styles.dot, styles.dotSmall]
      else dotStyle = [styles.dot]

      return <View key={i} style={dotStyle} />
    })
  }, [currentIndex, total, styles])

  if (total < 2) return null
  return (
    <View style={[styles.dots, isMobile && styles.dotsMobile, POINTER_EVENTS_NONE]}>
      <View style={styles.dotsContainer}>{dots}</View>
    </View>
  )
})

const SliderWebComponent = (props: SliderProps, ref: React.Ref<SliderRef>) => {
  useEffect(injectSliderGlobalStyles, [])
  const colors = useThemedColors()
  const styles = useMemo(() => createSliderStyles(colors), [colors])

  const {
    images,
    showArrows = true,
    showDots = true,
    controlsVisible = true,
    showCaption = true,
    hideArrowsOnMobile = true,
    aspectRatio = DEFAULT_AR,
    contentAspectRatio,
    fit = 'contain',
    fullBleed = false,
    autoPlay = true,
    autoPlayInterval = 6000,
    onIndexChanged,
    imageProps,
    preloadCount: preloadCountProp = 1,
    blurBackground = true,
    onFirstImageLoad,
    mobileHeightPercent = MOBILE_HEIGHT_PERCENT,
    onImagePress,
    desktopPhotoLabel,
    onInteractionStart,
    firstImagePreloaded,
    firstImageSrc,
    fillContainer = false,
    skipFirstSlideImage = false,
  } = props

  const sliderInstanceId = useId()
  const dataSetSliderId = useMemo(
    () => ({ dataSet: { sliderInstance: sliderInstanceId } } as any),
    [sliderInstanceId],
  )

  const { width: viewportWidth } = useWindowDimensions()
  const { isMobile: isMobileDevice } = useMemo(
    () => getSliderViewportFlags(viewportWidth),
    [viewportWidth],
  )
  const effectivePreloadCount = isMobileDevice
    ? Math.max(preloadCountProp, 1)
    : preloadCountProp

  // #1210: индекс слайда больше не влияет на адрес — одна ступень на весь слайдер.
  const buildUri = useCallback(
    (img: any, w: number, h: number) => buildUriWeb(img, w, h, fit),
    [fit],
  )

  const [manualAnnouncement, setManualAnnouncement] = useState('')
  const handleIndexChanged = useCallback((index: number) => {
    // Programmatic navigation/autoplay must not leave the previous spoken frame visible.
    // The manual wrapper below supplies fresh text after core updates the index.
    setManualAnnouncement('')
    onIndexChanged?.(index)
  }, [onIndexChanged])

  const {
    containerW,
    containerH: containerHeightPx,
    currentIndex,
    indexRef,
    containerWRef,
    isMobile,
    isTablet,
    insets,
    getUri,
    setContainerWidth,
    dismissSwipeHint,
    prefetchEnabled,
    enablePrefetch,
    warmNeighbors,
    scrollTo,
    setScrollToImpl,
    pauseAutoplay,
    resumeAutoplay,
  } = useSliderCore({
    images,
    aspectRatio,
    autoPlay,
    autoPlayInterval,
    preloadCount: effectivePreloadCount,
    mobileHeightPercent,
    onIndexChanged: handleIndexChanged,
    buildUri,
    deferWebPrefetchUntilInteraction: effectivePreloadCount < 1,
    handleAppState: false,
    includeUriMap: false,
    firstImageSrc,
  })

  const [firstImageLoaded, setFirstImageLoaded] = useState(!!firstImagePreloaded)
  useEffect(() => {
    if (firstImagePreloaded) setFirstImageLoaded(true)
  }, [firstImagePreloaded])
  const handleFirstImageLoad = useCallback(() => {
    setFirstImageLoaded(true)
    onFirstImageLoad?.()
  }, [onFirstImageLoad])

  const containerHeight = fillContainer ? ('100%' as const) : containerHeightPx
  const maxIndex = Math.max(0, images.length - 1)
  const imagesLen = images.length
  const navOffset = getNavOffset(isMobile, isTablet, insets)

  const {
    wrapperRef,
    viewportRef,
    trackRef,
    layoutMeasured,
    effectiveSlideWidth: renderedSlideWidth,
    applyOffset,
    snapOffsetForIndex,
    animateToIndex,
    stopAnimation,
    onLayout,
  } = useSliderTrack({
    containerWRef,
    indexRef,
    maxIndex,
    renderedSlideWidth: containerW,
    setContainerWidth,
  })

  const slideWidthStyle =
    imagesLen === 1 ? '100%' : layoutMeasured ? renderedSlideWidth : `${100 / imagesLen}%`
  const slideMediaWidth = layoutMeasured ? renderedSlideWidth : '100%'
  const trackWidth =
    imagesLen === 1
      ? '100%'
      : layoutMeasured
        ? renderedSlideWidth * imagesLen
        : `${imagesLen * 100}%`
  const renderedSlideIndexes = useMemo(() => {
    if (imagesLen <= RENDER_WINDOW * 2 + 1) {
      return images.map((_, index) => index)
    }
    const start = Math.max(0, currentIndex - RENDER_WINDOW)
    const end = Math.min(imagesLen - 1, currentIndex + RENDER_WINDOW)
    return Array.from({ length: end - start + 1 }, (_, offset) => start + offset)
  }, [currentIndex, images, imagesLen])

  const scrollToManual = useCallback((target: number, animated?: boolean) => {
    const moved = target !== indexRef.current
    scrollTo(target, animated)
    if (!moved) return
    const rawCaption = images[target]?.caption
    const caption = typeof rawCaption === 'string' ? rawCaption.trim() : ''
    const position = i18nT('sharedStatic:travelGallery.manualFrame', { current: target + 1, total: imagesLen })
    setManualAnnouncement(caption ? `${position}. ${caption}` : position)
  }, [images, imagesLen, indexRef, scrollTo])

  const desktopPhotoAction = Boolean(desktopPhotoLabel && onImagePress)
  useSliderPointerDrag({
    desktopPhotoAction,
    viewportRef,
    wrapperRef,
    imagesLen,
    isMobile,
    maxIndex,
    indexRef,
    containerWRef,
    renderedSlideWidth,
    applyOffset,
    snapOffsetForIndex,
    stopAnimation,
    scrollTo: scrollToManual,
    pauseAutoplay,
    resumeAutoplay,
    dismissSwipeHint,
    enablePrefetch,
    // На web слайды под pointerEvents:'none' — тап (touch без движения) ловит
    // сам drag-хук и пробрасывает как onImagePress текущего слайда.
    onSlideTap: onImagePress,
    onInteractionStart,
  })

  const scrollToDom = useCallback(
    (idx: number, animated = true) => animateToIndex(idx, animated),
    [animateToIndex],
  )
  useEffect(() => {
    setScrollToImpl(scrollToDom)
  }, [scrollToDom, setScrollToImpl])

  useImperativeHandle(
    ref,
    (): SliderRef => ({
      scrollTo,
      next: () => {
        const target = Math.min(maxIndex, indexRef.current + 1)
        if (target !== indexRef.current) scrollTo(target)
      },
      prev: () => {
        const target = Math.max(0, indexRef.current - 1)
        if (target !== indexRef.current) scrollTo(target)
      },
    }),
    [indexRef, maxIndex, scrollTo],
  )

  const onPrev = useCallback(() => {
    onInteractionStart?.()
    enablePrefetch()
    const target = Math.max(0, indexRef.current - 1)
    if (target !== indexRef.current) {
      warmNeighbors(target)
      scrollToManual(target)
    }
  }, [enablePrefetch, indexRef, onInteractionStart, scrollToManual, warmNeighbors])

  const onNext = useCallback(() => {
    onInteractionStart?.()
    enablePrefetch()
    const target = Math.min(maxIndex, indexRef.current + 1)
    if (target !== indexRef.current) {
      warmNeighbors(target)
      scrollToManual(target)
    }
  }, [enablePrefetch, indexRef, maxIndex, onInteractionStart, scrollToManual, warmNeighbors])

  const wrapperMaxStyle = useMemo(() => {
    if (fullBleed) return null
    return {
      maxWidth: isMobile ? undefined : isTablet ? SLIDER_MAX_WIDTH.tablet : SLIDER_MAX_WIDTH.desktop,
      marginHorizontal: 'auto',
    } as any
  }, [fullBleed, isMobile, isTablet])

  // The horizontal swipe is driven entirely in JS (transform track, not a native
  // horizontal scroller). touch-action MUST leave the X axis to JS: with `pan-x`
  // or `manipulation` the browser claims the horizontal pan, fires pointercancel
  // before the drag resolves, and the mobile slider becomes unswipeable.
  // `pan-y pinch-zoom` keeps vertical page scroll + pinch-zoom while routing the
  // horizontal gesture to our pointer handlers (which preventDefault on move).
  const viewportTouchAction = useMemo(
    () => ({ touchAction: isMobile ? 'pan-y pinch-zoom' : 'pan-x' } as any),
    [isMobile],
  )

  if (!images.length) return null

  return (
    <View
      style={[styles.sliderStack, fillContainer && { height: '100%' }]}
      testID="slider-stack"
    >
      <View
        ref={wrapperRef}
        testID="slider-wrapper"
        {...dataSetSliderId}
        tabIndex={desktopPhotoAction ? -1 : 0}
        onLayout={onLayout}
        style={[
          styles.wrapper,
          { height: containerHeight },
          isMobile && !fillContainer && styles.wrapperMobile,
          isTablet && !fillContainer && styles.wrapperTablet,
          wrapperMaxStyle,
        ]}
      >
        <View style={styles.clip} testID="slider-clip">
          <View
            ref={viewportRef}
            testID="slider-scroll"
            accessibilityLabel={desktopPhotoLabel ?? i18nT('travel:components.travel.Slider.galereya_izobrazheniy_7c82db75')}
            {...(desktopPhotoAction
              ? { role: 'button' as const, tabIndex: 0 as const }
              : { role: 'group' as const, 'aria-roledescription': 'carousel' })}
            {...dataSetSliderId}
            style={[styles.carouselViewport, { height: containerHeight }, viewportTouchAction,
              desktopPhotoAction && webStyle({ cursor: 'zoom-in', outlineOffset: -3 })]}
          >
            <View
              ref={trackRef}
              style={[
                styles.carouselTrack,
                { width: trackWidth, height: containerHeight, position: 'relative' },
              ]}
            >
              {renderedSlideIndexes.map((index) => {
                const item = images[index]
                if (!item) return null
                const distanceToCurrent = Math.abs(index - currentIndex)
                const slidePositionStyle = layoutMeasured
                  ? { position: 'absolute' as const, left: renderedSlideWidth * index, top: 0 }
                  : {
                      position: 'absolute' as const,
                      left: `${(100 / imagesLen) * index}%`,
                      top: 0,
                    }
                const allowNeighbourPreload =
                  layoutMeasured &&
                  (firstImageLoaded || currentIndex > 0 || isMobileDevice)
                const preloadPriority =
                  prefetchEnabled &&
                  (distanceToCurrent === 0 ||
                    (distanceToCurrent <= effectivePreloadCount && allowNeighbourPreload))
                // Prepare the blur backdrop for the ±1 neighbours too (was
                // active-only on mobile) so a swipe doesn't have to build the
                // neighbour's blur layer from scratch mid-gesture. The critical
                // web blur reuses the slide's main src, so this adds no request.
                const prepareBlur =
                  layoutMeasured && blurBackground && distanceToCurrent <= 1
                const slideUri = getUri(index)

                return (
                  <View
                    key={`${String(item.id)}|${index}`}
                    testID={`slider-slide-${index}`}
                    {...({ dataSet: { testid: `slider-slide-${index}` } } as any)}
                    style={[
                      styles.slide,
                      {
                        width: slideWidthStyle,
                        height: containerHeight,
                        zIndex: 1,
                        ...slidePositionStyle,
                      },
                    ]}
                  >
                    <Slide
                      item={item}
                      index={index}
                      uri={slideUri}
                      loadedCoverSrc={index === 0 ? firstImageSrc : undefined}
                      containerW={slideMediaWidth}
                      slideHeight={containerHeight}
                      slideHeightPx={containerHeightPx}
                      imagesLength={imagesLen}
                      styles={styles}
                      blurBackground={blurBackground}
                      isActive={index === currentIndex}
                      imageProps={imageProps}
                      onFirstImageLoad={handleFirstImageLoad}
                      onImagePress={onImagePress}
                      firstImagePreloaded={firstImagePreloaded}
                      preloadPriority={preloadPriority}
                      isAdjacent={distanceToCurrent === 1}
                      fit={fit}
                      contentAspectRatio={contentAspectRatio ?? aspectRatio}
                      prepareBlur={prepareBlur}
                      skipImage={skipFirstSlideImage && index === 0}
                    />
                  </View>
                )
              })}
            </View>
          </View>
        </View>

        {controlsVisible && showArrows && imagesLen > 1 && (
          <NavArrows
            imagesLen={imagesLen}
            isMobile={isMobile}
            isTablet={isTablet}
            hideArrowsOnMobile={hideArrowsOnMobile}
            navOffset={navOffset}
            styles={styles}
            onPrev={onPrev}
            onNext={onNext}
          />
        )}

        {controlsVisible && imagesLen > 1 && (
          <View
            style={[styles.counter, isMobile && styles.counterMobile, POINTER_EVENTS_NONE]}
          >
            <View style={styles.counterContainer} testID="travel-slider-counter">
              <Text style={styles.counterText}>
                {currentIndex + 1}/{imagesLen}
              </Text>
            </View>
          </View>
        )}

        {controlsVisible && showDots && imagesLen > 1 && (
          <PaginationDots
            total={imagesLen}
            currentIndex={currentIndex}
            isMobile={isMobile}
            styles={styles}
          />
        )}
      </View>
      {imagesLen > 1 && (
        <View
          testID="travel-slider-manual-status"
          role="status"
          aria-live="polite"
          aria-atomic
          style={MANUAL_STATUS_STYLE}
        >
          <Text>{manualAnnouncement}</Text>
        </View>
      )}
      {showCaption && <SliderCaption caption={images[currentIndex]?.caption} currentIndex={currentIndex} total={imagesLen} />}
    </View>
  )
}

const SliderWeb = forwardRef(SliderWebComponent)
export default memo(SliderWeb)
