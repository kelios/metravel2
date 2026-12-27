import React, { Suspense, useMemo, useState } from 'react'
import { Platform, View } from 'react-native'

import type { Travel } from '@/types/types'
import type { TravelSectionLink } from '@/components/travel/sectionLinks'
import { resolveTravelAuthorName } from '@/components/listTravel/travelListItemHelpers'
import { resolveTravelAuthorId } from '@/utils/travelAuthorProfile'
import {
  QuickFactsSkeleton,
  QuickJumpSkeleton,
} from '@/components/travel/TravelDetailSkeletons'
import type { AnchorsMap } from './TravelDetailsTypes'
import { TRAVEL_HERO_LAYERS, useTravelDetailsHeroStyles } from './TravelDetailsHeroStyles'
import { useTravelHeroState } from '@/hooks/useTravelHeroState'
import { useTravelDetailsHeroCompositionModel } from './hooks/useTravelDetailsHeroCompositionModel'
import { useTravelHeroExtrasModel } from './hooks/useTravelHeroExtrasModel'
import {
  OptimizedLCPHero,
  OVERLAY_TRANSITION_MS,
} from './TravelDetailsOptimizedLCPHero'
import TravelAuthorQuickLink from './TravelAuthorQuickLink'
import {
  TravelHeroExtrasSlot,
  TravelHeroFactsSlot,
  TravelHeroJumpsSlot,
  TravelHeroFavoriteToggleSlot,
  TravelHeroInteractiveSliderSlot,
  TravelHeroSinglePhotoLinkSlot,
} from './TravelHeroSlots'
import { TravelDetailsDeferredTransition } from './TravelDetailsDeferredTransition'
import { useTravelSsgHeroHandoff } from './useTravelSsgHeroHandoff'
import { translate as i18nT } from '@/i18n'
import SliderCaption from '../sliderParts/SliderCaption'
import { useTravelLoaderPayload } from './travelLoaderData'
import { resolveTravelAuthoredLocale } from './travelAuthoredLocale'
import { TRAVEL_QUICK_JUMPS_WEB_PROPS, hasKnownWebFactCategoryTarget } from './travelFirstScreenLayout'

// #1499: раньше выбор делался здесь — `Platform.OS === 'web' ? Lazy : Static`.
// Статический импорт native-ветки остаётся ребром графа и в web-бандле, поэтому
// все три поддерева грузились eager вопреки `React.lazy`. Теперь выбор делает
// платформенная пара `TravelHeroSlots(.web).tsx`; Suspense-обвязка ниже не менялась.
const FavoriteToggleComponent = TravelHeroFavoriteToggleSlot
const ExtrasComponent = TravelHeroExtrasSlot
const InteractiveSliderComponent = TravelHeroInteractiveSliderSlot

const ABSOLUTE_FILL = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} as const

type Props = {
  travel: Travel
  anchors: AnchorsMap
  isMobile: boolean
  renderSlider?: boolean
  onFirstImageLoad: () => void
  sectionLinks: TravelSectionLink[]
  onQuickJump: (key: string) => void
  deferExtras?: boolean
  activeKey?: string
  suppressQuickJumps?: boolean
  /** The web heading precedes the gallery in reading order. */
  titleSlot?: React.ReactNode
}

function TravelHeroSectionInner({
  travel,
  anchors,
  isMobile,
  renderSlider = true,
  onFirstImageLoad,
  sectionLinks,
  onQuickJump,
  deferExtras = false,
  activeKey,
  suppressQuickJumps = false,
  titleSlot = null,
}: Props) {
  const styles = useTravelDetailsHeroStyles()
  const photoArticle = useMemo(() => ({slug:travel.slug, publication_status:travel.publication_status,
    publish:travel.publish, moderation:travel.moderation}), [travel.slug,travel.publication_status,travel.publish,travel.moderation])
  const [currentSlide, setCurrentSlide] = useState({ travelId: travel.id, index: 0 })
  const currentIndex = currentSlide.travelId === travel.id ? currentSlide.index : 0
  if (currentSlide.travelId !== travel.id) {
    setCurrentSlide({ travelId: travel.id, index: 0 })
  }
  const handleIndexChanged = React.useCallback((index: number) => {
    setCurrentSlide(previous => previous.travelId === travel.id && previous.index === index
      ? previous
      : { travelId: travel.id, index })
  }, [travel.id])
  const authoredLocale = resolveTravelAuthoredLocale(travel)
  const safetyAuthorId = useMemo(() => resolveTravelAuthorId(travel), [travel])
  const authorName = useMemo(() => resolveTravelAuthorName(travel, travel.userName), [travel])

  const {
    firstImg,
    heroHeight,
    heroSliderImages,
    heroAlt,
    aspectRatio,
    webHeroLoaded,
    overlayUnmounted,
    isOverlayFading,
    handleWebHeroLoad,
    handleSliderImageLoad,
    extrasReady,
    sliderUpgradeAllowed,
  } = useTravelHeroState(travel, isMobile, onFirstImageLoad, deferExtras)

  const heroKey = JSON.stringify([travel.id, firstImg?.id, firstImg?.url, firstImg?.updated_at])
  const [loadedCover, setLoadedCover] = useState<{ key: string; src: string }>()
  const firstImageSrc = loadedCover?.key === heroKey ? loadedCover.src : undefined
  const handleCoverLoad = React.useCallback((src?: string) => {
    if (src) setLoadedCover({ key: heroKey, src })
    handleWebHeroLoad()
  }, [heroKey, handleWebHeroLoad])

  const {
    active: ssgHeroHandoffActive,
    hostRef: ssgHeroHostRef,
    release: releaseSsgHero,
  } = useTravelSsgHeroHandoff(handleWebHeroLoad)

  const {
    fullscreenIndex,
    fullscreenVisible,
    handleCloseFullscreen,
    handleImagePress,
    shouldRenderWebOptimizedHero: useLcpOverlayFlow,
    shouldRenderWebSlider: mountSliderUnderOverlay,
    sliderPreloadCount,
  } = useTravelDetailsHeroCompositionModel({
    firstImg,
    heroSliderImages,
    isMobile,
    renderSlider,
    sliderUpgradeAllowed,
    webHeroLoaded: webHeroLoaded || ssgHeroHandoffActive,
  })

  const { quickJumpLinks, showQuickJumps } = useTravelHeroExtrasModel(sectionLinks)
  const willRenderQuickJumps = !suppressQuickJumps && showQuickJumps && quickJumpLinks.length > 0
  const showFavoriteToggle = !deferExtras && Platform.OS !== 'web'

  const isWeb = Platform.OS === 'web'
  const loaderPayload = useTravelLoaderPayload()
  const shouldRenderMobileAuthor = isMobile || (isWeb && Boolean(firstImg) && Boolean(loaderPayload?.travel))
  const heroContainerStyle = useMemo(
    () => [
      styles.sliderContainer,
      !isWeb ? { height: heroHeight } : null,
      isWeb ? ({ overflow: 'hidden' } as const) : null,
    ],
    [styles.sliderContainer, heroHeight, isWeb],
  )
  const authorQuickLink = useMemo(() => (isWeb ? (
    <div data-travel-mobile-author="true">
      {shouldRenderMobileAuthor ? <TravelAuthorQuickLink travel={travel} /> : null}
    </div>
  ) : isMobile ? <TravelAuthorQuickLink travel={travel} /> : null), [isWeb, shouldRenderMobileAuthor, travel, isMobile])
  // #3467: заголовок, автор и быстрые факты — свои Suspense-границы (в SSR только маркеры
  // <!--$-->): тап по галерее в окне гидратации не дорисовывает их синхронно, тап по
  // заголовку или автору — галерею. Элементы стабильны: перерисовка героя с теми же
  // данными (состояние галереи в layout-эффектах тапа) не меняет пропсы негидратированной
  // границы, иначе React обязан догидратировать её тем же синхронным приоритетом.
  // The LCP cover is already painted. Input targets the slider container beneath
  // the pointer-transparent overlay, so its image can hydrate independently.
  const coverBoundary = useMemo(() => isWeb && firstImg ? (
    <Suspense fallback={null}>
      <OptimizedLCPHero
        img={firstImg}
        alt={heroAlt}
        viewportHeight
        media={firstImg.media}
        onLoad={handleCoverLoad}
      />
    </Suspense>
  ) : null, [isWeb, firstImg, heroAlt, handleCoverLoad])
  // Number formatting in the caption initializes Intl on the first render. A
  // tap on the adjacent photo can leave the server-rendered caption in place.
  const currentCaption = heroSliderImages[currentIndex]?.caption
  const slideCount = heroSliderImages.length
  const captionBoundary = useMemo(() => (
    <Suspense fallback={null}>
      <SliderCaption caption={currentCaption} currentIndex={currentIndex} total={slideCount} />
    </Suspense>
  ), [currentCaption, currentIndex, slideCount])
  const titleBoundary = useMemo(() => <Suspense fallback={null}>{titleSlot}</Suspense>, [titleSlot])
  const authorBoundary = useMemo(() => <Suspense fallback={null}>{authorQuickLink}</Suspense>, [authorQuickLink])
  const extrasSlot = useMemo(() => (
    <ExtrasSlot
      key={travel.id}
      styles={styles}
      extrasReady={extrasReady}
      willRenderQuickJumps={willRenderQuickJumps}
      quickJumpChipCount={quickJumpLinks.length}
      travel={travel}
      isMobile={isMobile}
      sectionLinks={sectionLinks}
      onQuickJump={onQuickJump}
      activeKey={activeKey}
      suppressQuickJumps={suppressQuickJumps}
    />
  ), [styles, extrasReady, willRenderQuickJumps, quickJumpLinks.length, travel, isMobile, sectionLinks, onQuickJump, activeKey, suppressQuickJumps])

  const sliderUnderOverlayStyle = useMemo(
    () => [
      ABSOLUTE_FILL,
      {
        opacity: ssgHeroHandoffActive || overlayUnmounted ? 1 : 0,
        // The adopted SSG image stays as the already-painted LCP foreground,
        // while the transparent first slider slide owns the gallery chrome.
        // Keep the regular React slider below its LCP overlay, but raise it
        // above the adopted SSG node so counter, arrows and dots are available
        // immediately instead of looking like the gallery disappeared.
        ...(ssgHeroHandoffActive ? { zIndex: TRAVEL_HERO_LAYERS.sliderDuringSsgHandoff } : null),
        // pointerEvents всегда 'auto': под-оверлейный слайдер должен принимать
        // touch/свайп даже до снятия оверлея (оверлей сверху сам pointerEvents:'none').
        // Без этого pointer-events:none на дереве слайдера убивает свайп пальцем.
        pointerEvents: 'auto' as const,
        ...(isWeb ? null : { transition: `opacity ${OVERLAY_TRANSITION_MS}ms ease` }),
      },
    ],
    [overlayUnmounted, isWeb, ssgHeroHandoffActive],
  )

  const lcpOverlayStyle = useMemo(
    () => [
      ABSOLUTE_FILL,
      {
        zIndex: TRAVEL_HERO_LAYERS.lcpOverlay,
        opacity: isOverlayFading ? 0 : 1,
        pointerEvents: 'none' as const,
        ...(isWeb ? null : { transition: `opacity ${OVERLAY_TRANSITION_MS}ms ease` }),
      },
    ],
    [isOverlayFading, isWeb],
  )

  const sliderUnderOverlayWebProps = useMemo(
    () => (isWeb ? ({ dataSet: { travelHeroSliderUnder: 'true' } } as any) : null),
    [isWeb],
  )
  const lcpOverlayWebProps = useMemo(
    () => (isWeb ? ({ dataSet: { travelHeroOverlay: 'true' } } as any) : null),
    [isWeb],
  )

  const sectionAndStable = useMemo(
    () => [styles.sectionContainer, styles.contentStable, { marginBottom: 0 }],
    [styles.sectionContainer, styles.contentStable],
  )

  if (!firstImg) {
    return (
      <>
        {titleSlot}
        {authorQuickLink}
        {extrasSlot}
      </>
    )
  }

  return (
    <>
      {titleBoundary}

      <View
        testID="travel-details-hero"
        ref={anchors.gallery}
        accessibilityRole="none"
        accessibilityLabel={i18nT('travel:components.travel.details.TravelDetailsHero.geroyskiy_blok_s_izobrazheniem_i_knopkoy_hoc_24d94fd3')}
        {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'gallery' } } : null)}
        style={sectionAndStable}
      >
        <View
          testID="travel-details-hero-slider-container"
          style={heroContainerStyle}
          collapsable={false}
        >
          {useLcpOverlayFlow ? (
            <>
              {mountSliderUnderOverlay && (
                <View style={sliderUnderOverlayStyle} collapsable={false} {...(sliderUnderOverlayWebProps || {})}>
                  <Suspense fallback={null}>
                    <InteractiveSliderComponent
                      key={travel.id}
                      visible
                      galleryImages={heroSliderImages}
                      photoArticle={photoArticle}
                      isMobile={isMobile}
                      aspectRatio={aspectRatio as number}
                      preloadCount={sliderPreloadCount}
                      controlsVisible
                      onFirstImageLoad={handleSliderImageLoad}
                      firstImagePreloaded={webHeroLoaded || ssgHeroHandoffActive}
                      onImagePress={handleImagePress}
                      onIndexChanged={handleIndexChanged}
                      firstImageSrc={firstImageSrc}
                      onInteractionStart={releaseSsgHero}
                      skipFirstSlideImage={ssgHeroHandoffActive}
                      fullscreenVisible={fullscreenVisible}
                      fullscreenIndex={fullscreenIndex}
                      onCloseFullscreen={handleCloseFullscreen}
                      safetyAuthorId={safetyAuthorId}
                      authorName={authorName}
                      authoredLocale={authoredLocale}
                    />
                  </Suspense>
                </View>
              )}
              {ssgHeroHandoffActive ? (
                <View
                  ref={ssgHeroHostRef}
                  style={lcpOverlayStyle}
                  collapsable={false}
                  {...(lcpOverlayWebProps || {})}
                />
              ) : !overlayUnmounted ? (
                <View style={lcpOverlayStyle} collapsable={false} {...(lcpOverlayWebProps || {})}>
                  {coverBoundary}
                </View>
              ) : null}
            </>
          ) : (
            <Suspense fallback={null}>
              <InteractiveSliderComponent
                key={travel.id}
                visible
                galleryImages={heroSliderImages}
                photoArticle={photoArticle}
                isMobile={isMobile}
                aspectRatio={aspectRatio as number}
                preloadCount={sliderPreloadCount}
                onFirstImageLoad={onFirstImageLoad}
                firstImagePreloaded={renderSlider && (Platform.OS === 'web')}
                onImagePress={handleImagePress}
                onIndexChanged={handleIndexChanged}
                fullscreenVisible={fullscreenVisible}
                fullscreenIndex={fullscreenIndex}
                onCloseFullscreen={handleCloseFullscreen}
                safetyAuthorId={safetyAuthorId}
                authorName={authorName}
                authoredLocale={authoredLocale}
              />
            </Suspense>
          )}

          {isWeb && extrasReady && (webHeroLoaded || ssgHeroHandoffActive) && slideCount === 1 && (
            <Suspense fallback={null}>
              <TravelHeroSinglePhotoLinkSlot
                photoArticle={photoArticle}
                image={firstImg}
                viewer={isMobile ? undefined : {
                  visible: fullscreenVisible, onOpen: () => handleImagePress(0), onClose: handleCloseFullscreen,
                  safetyAuthorId, authorName, authoredLocale,
                }}
              />
            </Suspense>
          )}
          {showFavoriteToggle && (
            <Suspense fallback={null}>
              <FavoriteToggleComponent travel={travel} isMobile={isMobile} />
            </Suspense>
          )}
        </View>
        {captionBoundary}
      </View>

      {authorBoundary}

      <Suspense fallback={null}>{extrasSlot}</Suspense>
    </>
  )
}

type ExtrasSlotProps = {
  styles: ReturnType<typeof useTravelDetailsHeroStyles>
  extrasReady: boolean
  willRenderQuickJumps: boolean
  quickJumpChipCount: number
  travel: Travel
  isMobile: boolean
  sectionLinks: TravelSectionLink[]
  onQuickJump: (key: string) => void
  activeKey?: string
  suppressQuickJumps?: boolean
}

function ExtrasSlot({
  styles,
  extrasReady,
  willRenderQuickJumps,
  quickJumpChipCount,
  travel,
  isMobile,
  sectionLinks,
  onQuickJump,
  activeKey,
  suppressQuickJumps,
}: ExtrasSlotProps) {
  // The article-keyed slot owns a one-way reveal latch; subsequent dictionary
  // refetches use the measured flow rather than returning to the skeleton.
  const [factsReady, setFactsReady] = useState(false)
  const markFactsReady = React.useCallback(() => setFactsReady(true), [])
  const hasWebCategoryTarget = useMemo(
    () => Platform.OS === 'web' && hasKnownWebFactCategoryTarget(travel),
    [travel],
  )
  const factsSkeleton = (
    <View
      testID="travel-details-quick-facts"
      role="group"
      aria-label={i18nT('travel:components.travel.details.TravelDetailsHero.kratkie_fakty_7082c16b')}
      style={[
        styles.sectionContainer,
        styles.contentStable,
        styles.quickFactsContainer,
      ]}
    >
      <QuickFactsSkeleton hasWebCategoryTarget={hasWebCategoryTarget} />
    </View>
  )
  const jumpsSkeleton = willRenderQuickJumps ? (
    <View
      style={[
        styles.sectionContainer,
        styles.contentStable,
        styles.quickJumpWrapper,
      ]}
      {...(Platform.OS === 'web' ? { dataSet: { ...TRAVEL_QUICK_JUMPS_WEB_PROPS.dataSet, travelQuickJumpsPlaceholder: 'true' } } : null)}
    >
      <QuickJumpSkeleton chipCount={quickJumpChipCount} />
    </View>
  ) : null

  if (Platform.OS === 'web') {
    // Keep the existing facts reserve in flow across the lazy module swap;
    // only its actual height is published by the shared scroll anchor owner.
    // The sticky jumps must stay a sibling, never an absolute runtime child.
    return (
      <>
        <TravelDetailsDeferredTransition
          key={travel.id}
          testID="travel-details-hero-facts-transition"
          isMobile={isMobile}
          pending={!extrasReady}
          placeholder={factsSkeleton}
          runtimeFrameReady={factsReady}
          allowEmptyRuntime
          deferInitialGrowth
          deferOffscreenShrink
        >
          <Suspense fallback={factsSkeleton}>
            <TravelHeroFactsSlot travel={travel} isMobile={isMobile} onQuickJump={onQuickJump} onInitialDictionaryReady={factsReady ? undefined : markFactsReady} />
          </Suspense>
        </TravelDetailsDeferredTransition>
        {willRenderQuickJumps && (extrasReady ? (
          <Suspense fallback={jumpsSkeleton}>
            <TravelHeroJumpsSlot
              sectionLinks={sectionLinks}
              isMobile={isMobile}
              onQuickJump={onQuickJump}
              activeKey={activeKey}
              suppressQuickJumps={suppressQuickJumps}
            />
          </Suspense>
        ) : jumpsSkeleton)}
      </>
    )
  }
  const skeleton = <>{factsSkeleton}{jumpsSkeleton}</>

  if (!extrasReady) return skeleton

  return (
    <Suspense fallback={skeleton}>
      <ExtrasComponent
        travel={travel}
        isMobile={isMobile}
        sectionLinks={sectionLinks}
        onQuickJump={onQuickJump}
        activeKey={activeKey}
        suppressQuickJumps={suppressQuickJumps}
      />
    </Suspense>
  )
}

export const TravelHeroSection = React.memo(TravelHeroSectionInner)
export { OptimizedLCPHero }
export const __testables = { OptimizedLCPHero, TravelHeroSection, ExtrasSlot }
