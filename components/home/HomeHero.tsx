import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, View } from 'react-native'
import { useRouter, type Href } from 'expo-router'

import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { ResponsiveContainer } from '@/components/layout'
import { useAuthStore } from '@/stores/authStore'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { rememberHomeHeroSearch } from '@/utils/homeSearchQuery'
import { openExternalUrl, openExternalUrlInNewTab } from '@/utils/externalLinks'
import { getSiteBaseUrl } from '@/utils/seo'
import { resolveSitePath } from '@/utils/siteLinks'
import { createHomeHeroStyles } from './homeHeroStyles'
import { useHomeViewport } from './useHomeViewport'
import HomeHeroBookLayout from './HomeHeroBookLayout'
import HomeHeroMoodRail from './HomeHeroMoodRail'
import HomeHeroPopularSection from './HomeHeroPopularSection'
import {
  BOOK_IMAGES,
  buildFilterPath,
  HERO_HIGHLIGHTS,
  HOME_HERO_BOOK_LAYOUT_MIN_WIDTH,
  MOOD_CARDS,
  resolveHeroHighlightGuestHref,
  type HeroHighlight,
  type HeroHighlightPressEvent,
} from './homeHeroContent'
import {
  shouldDisableHomeHeroSliderBlur,
  useHomeHeroSlider,
} from './useHomeHeroSlider'
import { HOME_HERO_MEDIA_SLOT_RATIO, type QuickFilterParams } from './homeHeroShared'
import { translate as i18nT } from '@/i18n'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { getHomeBookWidth, HOME_BOOK_GEOMETRY, resolveHomeBookGeometry } from './homeBookGeometry'
import { useQuestDiscovery } from '@/components/quests/runtime/QuestDiscoveryContext'
import { shouldHandleLinkClick } from '@/components/ui/LinkPressable'
import { HomeResponsivePart, homeDataMark } from './HomeHeroParts'


const IS_WEB = Platform.OS === 'web'
const WIDTH_STABILIZE_THRESHOLD = 50
const BOOK_WIDTH_STABILIZE_THRESHOLD = 20
const TABLET_LAYOUT_MIN_WIDTH = 770
const STACKED_CTA_MAX_WIDTH = 1180
const COMPACT_BOOK_MAX_HEIGHT = HOME_BOOK_GEOMETRY.compactHeight
const SLIDER_MEDIA_WIDTH_NARROW = 480
const SLIDER_MEDIA_WIDTH_WIDE = 500
const SLIDER_MEDIA_WIDTH_COMPACT = 380
const SLIDER_DESKTOP_BREAKPOINT = 1480
const NAV_FEEDBACK_MS = 700

interface HomeHeroProps {
  travelsCount?: number
  /** HERO-06: legacy prop, retained for compatibility */
  travelsCountLoading?: boolean
}


function detectDisableHeroSliderBlur() {
  if (!IS_WEB || typeof navigator === 'undefined') return false
  const touch = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0
  return shouldDisableHomeHeroSliderBlur(String(navigator.userAgent || ''), touch)
}

const getBookSlideSource = (slide: (typeof BOOK_IMAGES)[number]) => slide.source

const HomeHero = memo(function HomeHero({
  travelsCount = 0,
  travelsCountLoading = false,
}: HomeHeroProps) {
  // Props are retained for the parent's contract; not consumed in this layout.
  void travelsCount
  void travelsCountLoading

  const router = useRouter()
  const discovery = useQuestDiscovery()
  const responsiveWeb = IS_WEB && discovery?.view === 'home'
  const colors = useThemedColors()
  const observedViewport = useHomeViewport({ clientOnly: !responsiveWeb })
  // The responsive document has one logical tree. CSS owns its geometry before
  // hydration; a later dimension update must not change copy, assets or nodes.
  const {
    isSmallPhone,
    isPhone,
    isLargePhone,
    isTablet,
    isDesktop,
    width: rawWidth,
    height: viewportHeight,
    isPortrait,
  } = responsiveWeb ? { ...observedViewport, width: 1440, height: 900,
    isSmallPhone: false, isPhone: false, isLargePhone: false, isTablet: false,
    isDesktop: true, isPortrait: false } : observedViewport

  // Stabilize width — ignore <50px jitters (e.g. mobile address bar collapse).
  const stableWidthRef = useRef(rawWidth)
  if (Math.abs(rawWidth - stableWidthRef.current) > WIDTH_STABILIZE_THRESHOLD) {
    stableWidthRef.current = rawWidth
  }
  const width = stableWidthRef.current

  const isMobile = isSmallPhone || isPhone || isLargePhone
  const isLandscape = !isPortrait && isMobile
  const detectedDisableHeroSliderBlur = useMemo(detectDisableHeroSliderBlur, [])
  const disableHeroSliderBlur = responsiveWeb || detectedDisableHeroSliderBlur

  const isNarrowLayout = isMobile || (IS_WEB && width < HOME_HERO_BOOK_LAYOUT_MIN_WIDTH)
  const showSideSlider = IS_WEB && width >= HOME_HERO_BOOK_LAYOUT_MIN_WIDTH && isDesktop
  const isTabletLayout =
    IS_WEB && width >= TABLET_LAYOUT_MIN_WIDTH && width < HOME_HERO_BOOK_LAYOUT_MIN_WIDTH && !isMobile

  const sliderIconColor = colors.textOnDark ?? DESIGN_TOKENS.colors.textOnDark
  const sliderMediaWidth = isDesktop
    ? width < SLIDER_DESKTOP_BREAKPOINT
      ? SLIDER_MEDIA_WIDTH_NARROW
      : SLIDER_MEDIA_WIDTH_WIDE
    : SLIDER_MEDIA_WIDTH_COMPACT
  // #1541: высота кадра больше не своя константа — она следует из ширины и
  // общей пропорции набора, иначе слот и растр расходятся и возвращается поле.
  const sliderHeight = Math.round(sliderMediaWidth / HOME_HERO_MEDIA_SLOT_RATIO)

  // #1541: узкая раскладка показывает тот же набор BOOK_IMAGES, что и слайдер,
  // поэтому её слоты считаются от той же пропорции — иначе один и тот же
  // ландшафтный кадр снова получает поле, просто на другом брейкпоинте.
  const featuredCardWidth = useMemo(() => {
    if (!IS_WEB) return undefined
    const horizontalPadding = isMobile ? 32 : 48
    return Math.max(280, Math.min(width - horizontalPadding, 800))
  }, [isMobile, width])

  const popularCardWidth = useMemo(() => {
    if (!isMobile) return 215
    const available = Math.max(width - 32, 288)
    return Math.max(136, Math.floor((available - 14) / 2))
  }, [isMobile, width])

  const popularCardHeight = useMemo(
    () => Math.round(popularCardWidth / HOME_HERO_MEDIA_SLOT_RATIO),
    [popularCardWidth],
  )

  const bookWrapperWidthRef = useRef(0)
  const [bookWrapperWidth, setBookWrapperWidth] = useState(0)
  const handleBookWrapperLayout = useCallback(
    (e: { nativeEvent: { layout: { width: number } } }) => {
      const nextWidth = e.nativeEvent.layout.width
      if (Math.abs(nextWidth - bookWrapperWidthRef.current) > BOOK_WIDTH_STABILIZE_THRESHOLD) {
        bookWrapperWidthRef.current = nextWidth
        setBookWrapperWidth(nextWidth)
      }
    },
    [],
  )

  const resolvedBookWrapperWidth = useMemo(() => {
    if (!showSideSlider) return 0
    if (bookWrapperWidth > 0) return bookWrapperWidth
    return getHomeBookWidth(width)
  }, [bookWrapperWidth, showSideSlider, width])

  const bookHeight = useMemo(() => {
    if (resolvedBookWrapperWidth <= 0) return 0
    return resolveHomeBookGeometry(width, viewportHeight, resolvedBookWrapperWidth).height
  }, [resolvedBookWrapperWidth, viewportHeight, width])

  const isCompactBookLayout = showSideSlider && bookHeight > 0 && bookHeight <= COMPACT_BOOK_MAX_HEIGHT
  // The book draws the quick ideas as full or compact page notes while they
  // fit; when neither fits, the ordinary rail below the book keeps them (#2773).
  const [reportedPageNotes, setReportedPageNotes] = useState<boolean | null>(null)
  const bookShowsPageNotes = showSideSlider && (reportedPageNotes ?? !isNarrowLayout)
  const useStackedCtas =
    isMobile || isCompactBookLayout || (showSideSlider && width < STACKED_CTA_MAX_WIDTH)

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const pendingActionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!IS_WEB || typeof window === 'undefined') return
    const mediaQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const sync = () => setPrefersReducedMotion(Boolean(mediaQuery?.matches))
    sync()
    mediaQuery?.addEventListener?.('change', sync)
    return () => mediaQuery?.removeEventListener?.('change', sync)
  }, [])

  useEffect(() => {
    return () => {
      if (pendingActionTimerRef.current) clearTimeout(pendingActionTimerRef.current)
    }
  }, [])

  const heroSliderAutoplay = responsiveWeb
    ? observedViewport.width >= HOME_HERO_BOOK_LAYOUT_MIN_WIDTH && observedViewport.isDesktop
    : showSideSlider
  const {
    autoplayPaused,
    currentSlide,
    handleNextSlide,
    handlePrevSlide,
    loadedSlides,
    markSlideAsLoaded,
    renderedSlideIndices,
    setAutoplayFocused,
    setAutoplayHovered,
    toggleAutoplay,
    topWaveAnimatedStyle,
    bottomWaveAnimatedStyle,
    visibleSlide,
  } = useHomeHeroSlider({
    slides: BOOK_IMAGES,
    // Geometry is CSS-owned, while autoplay remains a desktop-only effect.
    showSideSlider: heroSliderAutoplay,
    resetWhenInactive: responsiveWeb,
    sliderMediaWidth,
    sliderHeight,
    prefersReducedMotion,
    getSlideSource: getBookSlideSource,
  })

  const showNavigationFeedback = useCallback((key: string) => {
    setPendingAction(key)
    if (pendingActionTimerRef.current) clearTimeout(pendingActionTimerRef.current)
    pendingActionTimerRef.current = setTimeout(
      () => setPendingAction((current) => (current === key ? null : current)),
      NAV_FEEDBACK_MS,
    )
  }, [])

  const handleOpenSearch = useCallback(() => {
    showNavigationFeedback('search')
    queueAnalyticsEvent('HomeClick_OpenSearch')
    router.push('/search' as any)
  }, [router, showNavigationFeedback])

  const handleSearchSubmit = useCallback(
    (rawQuery: string) => {
      const href = rememberHomeHeroSearch(rawQuery)
      queueAnalyticsEvent('HomeClick_HeroSearch', { hasQuery: href !== '/search' })
      router.push(href as any)
    },
    [router],
  )

  const handleQuickFilterPress = useCallback(
    (label: string, filters?: QuickFilterParams, route: string = '/search') => {
      showNavigationFeedback(`filter:${label}`)
      queueAnalyticsEvent('HomeClick_QuickFilter', { label, source: 'home-hero' })
      router.push(buildFilterPath(route, filters) as any)
    },
    [router, showNavigationFeedback],
  )

  // #2901: href ссылки — адрес для вошедшего (одинаков в SSR и после гидратации),
  // гостя на клике уводим на вход по намерению с возвратом туда же. Состояние
  // входа читается в момент клика: подписка перерисовывала бы весь hero.
  const handleHighlightPress = useCallback(
    (item: HeroHighlight, event: HeroHighlightPressEvent) => {
      queueAnalyticsEvent('home_highlight_click', { id: item.id })
      const guestHref = resolveHeroHighlightGuestHref(item, useAuthStore.getState().isAuthenticated)
      // Ctrl/Cmd/Shift-клик гостя — браузеру (новая вкладка по href), как у вошедшего.
      if (!guestHref || !shouldHandleLinkClick(event)) return
      event.preventDefault()
      router.push(guestHref as Href)
    },
    [router],
  )

  const handleOpenArticle = useCallback(
    (href?: string | null) => {
      if (!href) {
        queueAnalyticsEvent('HomeClick_OpenSearch')
        router.push('/search' as any)
        return
      }
      queueAnalyticsEvent('HomeClick_BookCover', { href })
      // #2144: на web ссылка на свой сайт — SPA-переход; на native решение
      // «экран приложения или браузер» принимает только `openExternalUrl`
      // (хост сайта + экран `app/`, якорь отброшен), своего разбора хоста нет.
      if (IS_WEB) {
        const sitePath = resolveSitePath(href)
        if (sitePath) {
          router.push(sitePath as any)
          return
        }
        openExternalUrlInNewTab(href)
        return
      }
      void openExternalUrl(href, { allowRelative: true, baseUrl: getSiteBaseUrl() })
    },
    [router],
  )

  const styles = useMemo(
    () =>
      createHomeHeroStyles({
        colors,
        isMobile,
        isSmallPhone,
        isNarrowLayout,
        isTablet,
        isDesktop,
        viewportWidth: width,
        showSideSlider,
        sliderHeight,
        isLandscape,
        bookHeight,
        stackHeroButtons: useStackedCtas,
        isTabletLayout,
      }),
    [
      colors,
      isMobile,
      isSmallPhone,
      isNarrowLayout,
      isTablet,
      isDesktop,
      width,
      showSideSlider,
      sliderHeight,
      isLandscape,
      bookHeight,
      useStackedCtas,
      isTabletLayout,
    ],
  )

  // Адаптивный документ всегда несёт полную строку; короткие — только у измеренной раскладки.
  const heroSubtitle = !responsiveWeb && isMobile
    ? i18nT('home:components.home.HomeHero.realnye_marshruty_po_belarusi_i_evrope_s_fot_9e18c02e')
    : !responsiveWeb && showSideSlider && bookHeight > 0 && bookHeight < COMPACT_BOOK_MAX_HEIGHT
      ? i18nT('home:components.home.HomeHero.realnye_marshruty_po_belarusi_i_evrope_s_fot_3bbf5fae')
      : i18nT('home:components.home.HomeHero.realnye_marshruty_po_belarusi_i_evrope_ot_te_3f0b1078')
  const moodRail = <HomeHeroMoodRail
    colors={colors} styles={styles} isMobile={responsiveWeb || isMobile} isWeb={IS_WEB}
    moodCards={MOOD_CARDS} onQuickFilterPress={handleQuickFilterPress} />

  return (
    <View testID="home-hero" {...SCREEN_CONTENT_FIRST_PROPS} style={styles.container}
      {...homeDataMark(responsiveWeb, 'homeResponsiveHero')}>
      <ResponsiveContainer maxWidth={1920} padding clientOnly={!responsiveWeb}
        dataSet={responsiveWeb ? { homeHeroContainer: true } : undefined}>
        <View style={styles.heroShell}>
          <HomeHeroBookLayout
            responsiveWeb={responsiveWeb}
            responsiveMoodRail={responsiveWeb
              ? <HomeResponsivePart enabled name="homeResponsiveMoodRail">{moodRail}</HomeResponsivePart>
              : undefined}
            colors={colors}
            styles={styles}
            isWeb={IS_WEB}
            isNarrowLayout={isNarrowLayout}
            isTabletLayout={isTabletLayout}
            bookHeight={bookHeight}
            showSideSlider={showSideSlider}
            width={width}
            sliderHeight={sliderHeight}
            sliderMediaWidth={sliderMediaWidth}
            sliderIconColor={sliderIconColor}
            disableHeroSliderBlur={disableHeroSliderBlur}
            heroSubtitle={heroSubtitle}
            moodCards={MOOD_CARDS}
            heroHighlights={HERO_HIGHLIGHTS}
            bookImages={BOOK_IMAGES}
            currentSlide={currentSlide}
            renderedSlideIndices={renderedSlideIndices}
            visibleSlide={visibleSlide}
            loadedSlides={loadedSlides}
            useStackedCtas={useStackedCtas}
            topWaveAnimatedStyle={topWaveAnimatedStyle}
            bottomWaveAnimatedStyle={bottomWaveAnimatedStyle}
            onBookWrapperLayout={handleBookWrapperLayout}
            onQuickFilterPress={handleQuickFilterPress}
            onHighlightPress={handleHighlightPress}
            onOpenArticle={handleOpenArticle}
            onOpenSearch={handleOpenSearch}
            onSearchSubmit={handleSearchSubmit}
            isMobile={isMobile}
            pendingAction={pendingAction}
            onPrevSlide={handlePrevSlide}
            onNextSlide={handleNextSlide}
            onMarkSlideLoaded={markSlideAsLoaded}
            // Стрелки на responsive web есть в статическом HTML при любой ширине
            // окна. Кнопка паузы должна быть в том же кадре: живая ширина
            // включает только таймер, иначе гидратация на 768 расходится с
            // серверным документом, снятым при 1440 (#4010).
            showAutoplayControl={showSideSlider}
            prefersReducedMotion={prefersReducedMotion}
            autoplayPaused={autoplayPaused}
            onToggleAutoplay={toggleAutoplay}
            onAutoplayHoverChange={setAutoplayHovered}
            onAutoplayFocusChange={setAutoplayFocused}
            onPageNotesVisibilityChange={setReportedPageNotes}
          />
          {!responsiveWeb && !bookShowsPageNotes && moodRail}
        </View>

        {(responsiveWeb || (!showSideSlider && !isTabletLayout)) && (
          <HomeResponsivePart enabled={responsiveWeb} name="homeResponsivePopular">
          <HomeHeroPopularSection
            responsiveWeb={responsiveWeb}
            hideFeatured={responsiveWeb}
            colors={colors}
            styles={styles}
            isWeb={IS_WEB}
            useMobileGrid={responsiveWeb || isMobile}
            featuredCardWidth={featuredCardWidth}
            popularCardWidth={popularCardWidth}
            popularCardHeight={popularCardHeight}
            bookImages={BOOK_IMAGES}
            onOpenArticle={handleOpenArticle}
          />
          </HomeResponsivePart>
        )}
      </ResponsiveContainer>
    </View>
  )
})

export default HomeHero
