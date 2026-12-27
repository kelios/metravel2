import { Platform, View } from 'react-native'

import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { METRICS } from '@/constants/layout'
import { useResponsive } from '@/hooks/useResponsive'
import { translate as i18nT } from '@/i18n'
import { webDataSetProps } from '@/utils/webProps'

import { TRAVEL_FIRST_SCREEN, TRAVEL_FIRST_SCREEN_STYLES } from './travelFirstScreenLayout'
import { TRAVEL_WEB_LAYOUT_STYLES } from './travelRouterSsrStyles'
import {
  getTravelDetailsDesktopContentColumnStyle,
  getTravelDetailsDesktopLayoutStyle,
} from './travelDetailsCriticalShellModel'

const ROOT_TEST_ID = 'travel-details-loading'
const MOBILE_TITLE_LINE_PX = Math.round(
  TRAVEL_FIRST_SCREEN.titleFontSizePx * TRAVEL_FIRST_SCREEN.titleLineHeight,
)
const MOBILE_TITLE_BAR_PX = TRAVEL_FIRST_SCREEN.titleFontSizePx

export default function TravelDetailsLoadingFallback() {
  return Platform.OS === 'web' ? <WebTravelDetailsLoadingFallback /> : <NativeTravelDetailsLoadingFallback />
}

function WebTravelDetailsLoadingFallback() {
  return (
    <View
      testID={ROOT_TEST_ID}
      accessibilityRole="progressbar"
      accessibilityLabel={i18nT('travel:components.travel.details.TravelDetailsLoadingFallback.zagruzka_puteshestviya_a918061e')}
      {...webDataSetProps({ travelWebLayout: 'true', travelWebLoading: 'true' })}
      style={{ flex: 1 }}
    >
      <style data-travel-web-layout-styles="true">{TRAVEL_WEB_LAYOUT_STYLES + TRAVEL_FIRST_SCREEN_STYLES}</style>
      <View {...webDataSetProps({ travelWebContent: 'true' })}>
        <View style={getTravelDetailsDesktopLayoutStyle()}>
          <View {...webDataSetProps({ travelWebSidebar: 'true' })} style={{ flexShrink: 0, gap: DESIGN_TOKENS.spacing.md }}>
            <View style={{ padding: DESIGN_TOKENS.spacing.lg, gap: DESIGN_TOKENS.spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.md }}>
                <SkeletonLoader width={48} height={48} borderRadius={24} />
                <View style={{ flex: 1, gap: DESIGN_TOKENS.spacing.sm }}>
                  <SkeletonLoader width="50%" height={20} borderRadius={8} />
                  <SkeletonLoader width="70%" height={14} borderRadius={6} />
                </View>
                <SkeletonLoader width={34} height={34} borderRadius={10} />
              </View>
              <SkeletonLoader width="82%" height={42} borderRadius={21} />
            </View>
            <View style={{ gap: DESIGN_TOKENS.spacing.sm }}>
              {Array.from({ length: 8 }, (_, index) => (
                <SkeletonLoader key={index} width="100%" height={index === 0 ? 38 : 18} borderRadius={8} />
              ))}
            </View>
          </View>
          <View {...webDataSetProps({ travelWebLoadingColumn: 'true' })} style={getTravelDetailsDesktopContentColumnStyle()}>
            <div data-travel-breadcrumbs="" aria-hidden="true"><SkeletonLoader width="60%" height={12} borderRadius={4} /></div>
            <div data-travel-first-screen="heading" data-travel-loading-heading="true">
              <div data-travel-first-screen="title" data-travel-loading-title="true">
                <SkeletonLoader width="92%" height={MOBILE_TITLE_BAR_PX} borderRadius={8} />
                <div data-travel-loading-title-continuation="true">
                  <SkeletonLoader width="64%" height={MOBILE_TITLE_BAR_PX} borderRadius={8} />
                </div>
              </div>
              <div data-travel-first-screen="meta">
                <SkeletonLoader width="62%" height={TRAVEL_FIRST_SCREEN.metaLineHeightPx} borderRadius={6} />
              </div>
              <div data-travel-first-screen="favorite">
                <SkeletonLoader width={TRAVEL_FIRST_SCREEN.favoriteReserveWidthPx} height={TRAVEL_FIRST_SCREEN.favoriteReservePx} borderRadius={DESIGN_TOKENS.radii.pill} />
              </div>
            </div>
            <View testID="travel-details-hero-slider-container">
              <SkeletonLoader width="100%" height="100%" borderRadius={DESIGN_TOKENS.radii.xl} />
            </View>
            <View style={{ paddingVertical: DESIGN_TOKENS.spacing.lg, gap: DESIGN_TOKENS.spacing.lg }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm }}>
                <SkeletonLoader width={100} height={20} borderRadius={12} />
                <SkeletonLoader width={88} height={20} borderRadius={12} />
                <SkeletonLoader width={140} height={20} borderRadius={12} />
              </View>
              <View style={{ gap: DESIGN_TOKENS.spacing.sm }}>
                <SkeletonLoader width="100%" height={18} borderRadius={6} />
                <SkeletonLoader width="96%" height={18} borderRadius={6} />
                <SkeletonLoader width="92%" height={18} borderRadius={6} />
                <SkeletonLoader width="80%" height={18} borderRadius={6} />
              </View>
              {[320, 220, 220].map((height, index) => (
                <View key={index} style={{ gap: DESIGN_TOKENS.spacing.md }}>
                  <SkeletonLoader width={180} height={24} borderRadius={8} />
                  <SkeletonLoader width="100%" height={height} borderRadius={DESIGN_TOKENS.radii.lg} />
                </View>
              ))}
            </View>
          </View>
        </View>
      </View>
    </View>
  )
}

function NativeTravelDetailsLoadingFallback() {
  // useResponsive is hydration-safe (width=0 during SSR/first client render, matching
  // the width-0 SSG snapshot) → avoids React #418 on /travels/<slug> (project_travel_hydration_418).
  // At width=0, isMobile is true → neutral mobile branch.
  const { width, height } = useResponsive()
  const isMobile = width < METRICS.breakpoints.tablet
  const isTablet = width >= METRICS.breakpoints.tablet && width < METRICS.breakpoints.desktop
  const isDesktop = width >= METRICS.breakpoints.desktop
  // Web only: native renders no in-content h1 above the gallery.
  const titleAboveHero = isMobile && Platform.OS === 'web'
  const desktopSidebarWidth = Math.max(320, Math.min(Math.round(width * 0.24), 360))
  // CSS knows the viewport on the first frame, before useResponsive leaves its SSR snapshot.
  const mobileHeroHeight = titleAboveHero
    ? 'clamp(260px, 56vh, 420px)'
    : Math.max(260, Math.min(Math.round(height * 0.56), 420))
  const heroHeight = isMobile
    ? mobileHeroHeight
    : Math.max(360, Math.min(Math.round(height * 0.7), 750))

  return (
    <View
      testID={ROOT_TEST_ID}
      accessibilityRole="progressbar"
      accessibilityLabel={i18nT('travel:components.travel.details.TravelDetailsLoadingFallback.zagruzka_puteshestviya_a918061e')}
      style={{ flex: 1 }}
    >
      {isDesktop ? (
        <View
          style={{
            width: '100%',
            maxWidth: 1600,
            alignSelf: 'center',
            paddingHorizontal: DESIGN_TOKENS.spacing.lg,
            paddingTop: DESIGN_TOKENS.spacing.md,
            paddingBottom: DESIGN_TOKENS.spacing.xl,
            flexDirection: 'row',
            gap: DESIGN_TOKENS.spacing.md,
            alignItems: 'flex-start',
          }}
        >
          <View style={{ width: desktopSidebarWidth, flexShrink: 0, gap: DESIGN_TOKENS.spacing.md }}>
            <View
              style={{
                borderRadius: DESIGN_TOKENS.radii.xl,
                backgroundColor: 'transparent',
                padding: DESIGN_TOKENS.spacing.lg,
                gap: DESIGN_TOKENS.spacing.md,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.md }}>
                <SkeletonLoader width={48} height={48} borderRadius={24} />
                <View style={{ flex: 1, gap: DESIGN_TOKENS.spacing.sm }}>
                  <SkeletonLoader width="50%" height={20} borderRadius={8} />
                  <SkeletonLoader width="70%" height={14} borderRadius={6} />
                </View>
                <SkeletonLoader width={34} height={34} borderRadius={10} />
                <SkeletonLoader width={34} height={34} borderRadius={10} />
              </View>
              <SkeletonLoader width="82%" height={42} borderRadius={21} />
            </View>

            <View style={{ gap: DESIGN_TOKENS.spacing.sm }}>
              {Array.from({ length: 8 }).map((_, index) => (
                <SkeletonLoader
                  key={`travel-sidebar-line-${index}`}
                  width="100%"
                  height={index === 0 ? 38 : 18}
                  borderRadius={index === 0 ? 16 : 8}
                />
              ))}
            </View>
          </View>

          <View style={{ flex: 1, minWidth: 0, gap: DESIGN_TOKENS.spacing.lg }}>
            <SkeletonLoader width="100%" height={heroHeight} borderRadius={DESIGN_TOKENS.radii.xl} />

            <View style={{ gap: DESIGN_TOKENS.spacing.md }}>
              {/* Desktop order: gallery → h1 row with «Хочу поехать» → facts/actions. */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: DESIGN_TOKENS.spacing.md }}>
                <SkeletonLoader width="56%" height={36} borderRadius={10} />
                <SkeletonLoader width={160} height={44} borderRadius={DESIGN_TOKENS.radii.pill} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm }}>
                <SkeletonLoader width={110} height={20} borderRadius={12} />
                <SkeletonLoader width={110} height={20} borderRadius={12} />
                <SkeletonLoader width={240} height={20} borderRadius={12} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm }}>
                <SkeletonLoader width={120} height={18} borderRadius={12} />
                <SkeletonLoader width={96} height={18} borderRadius={12} />
                <SkeletonLoader width={150} height={18} borderRadius={12} />
                <SkeletonLoader width={116} height={18} borderRadius={12} />
              </View>
            </View>

            <View style={{ gap: DESIGN_TOKENS.spacing.sm }}>
              <SkeletonLoader width="42%" height={22} borderRadius={8} />
              <SkeletonLoader width="100%" height={18} borderRadius={6} />
              <SkeletonLoader width="96%" height={18} borderRadius={6} />
              <SkeletonLoader width="92%" height={18} borderRadius={6} />
              <SkeletonLoader width="84%" height={18} borderRadius={6} />
            </View>

            <View style={{ gap: DESIGN_TOKENS.spacing.md }}>
              <SkeletonLoader width={200} height={24} borderRadius={8} />
              <SkeletonLoader width="100%" height={220} borderRadius={DESIGN_TOKENS.radii.lg} />
            </View>
            <View style={{ gap: DESIGN_TOKENS.spacing.md }}>
              <SkeletonLoader width={200} height={24} borderRadius={8} />
              <SkeletonLoader width="100%" height={220} borderRadius={DESIGN_TOKENS.radii.lg} />
            </View>
          </View>
        </View>
      ) : (
        <>
          {titleAboveHero ? (
            // #2904: mobile first screen opens with the h1 (typically 2 lines) and the meta
            // line above the gallery — the loading state keeps that geometry.
            <View
              testID="travel-details-loading-first-screen"
              style={{
                paddingHorizontal: DESIGN_TOKENS.spacing.md,
                paddingTop: TRAVEL_FIRST_SCREEN.titleMarginTopPx,
              }}
            >
              <View
                style={{
                  height: MOBILE_TITLE_LINE_PX * TRAVEL_FIRST_SCREEN.titleReserveLines,
                  justifyContent: 'space-around',
                  marginBottom: TRAVEL_FIRST_SCREEN.titleMarginBottomPx,
                }}
              >
                <SkeletonLoader width="92%" height={MOBILE_TITLE_BAR_PX} borderRadius={8} />
                <SkeletonLoader width="64%" height={MOBILE_TITLE_BAR_PX} borderRadius={8} />
              </View>
              <View style={{ marginBottom: TRAVEL_FIRST_SCREEN.metaMarginBottomPx }}>
                <SkeletonLoader width="62%" height={TRAVEL_FIRST_SCREEN.metaLineHeightPx} borderRadius={6} />
              </View>
            </View>
          ) : null}
          <SkeletonLoader width="100%" height={heroHeight} borderRadius={0} />

          <View
            style={{
              width: '100%',
              maxWidth: 1600,
              alignSelf: 'center',
              paddingHorizontal: isMobile ? DESIGN_TOKENS.spacing.md : DESIGN_TOKENS.spacing.lg,
              paddingTop: DESIGN_TOKENS.spacing.lg,
              paddingBottom: DESIGN_TOKENS.spacing.xl,
              gap: DESIGN_TOKENS.spacing.lg,
            }}
          >
            <View style={{ gap: DESIGN_TOKENS.spacing.md }}>
              {titleAboveHero ? null : (
                <SkeletonLoader width={isMobile ? '82%' : '68%'} height={isMobile ? 30 : 36} borderRadius={10} />
              )}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm }}>
                <SkeletonLoader width={100} height={20} borderRadius={12} />
                <SkeletonLoader width={88} height={20} borderRadius={12} />
                <SkeletonLoader width={140} height={20} borderRadius={12} />
              </View>
              {!isMobile && isTablet ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm }}>
                  <SkeletonLoader width={110} height={18} borderRadius={12} />
                  <SkeletonLoader width={96} height={18} borderRadius={12} />
                  <SkeletonLoader width={150} height={18} borderRadius={12} />
                </View>
              ) : null}
            </View>

            <View style={{ gap: DESIGN_TOKENS.spacing.sm }}>
              <SkeletonLoader width="100%" height={18} borderRadius={6} />
              <SkeletonLoader width="96%" height={18} borderRadius={6} />
              <SkeletonLoader width="92%" height={18} borderRadius={6} />
              <SkeletonLoader width="80%" height={18} borderRadius={6} />
            </View>

            <View style={{ gap: DESIGN_TOKENS.spacing.md }}>
              <SkeletonLoader width={180} height={24} borderRadius={8} />
              <SkeletonLoader width="100%" height={320} borderRadius={DESIGN_TOKENS.radii.lg} />
            </View>

            <View style={{ gap: DESIGN_TOKENS.spacing.md }}>
              <SkeletonLoader width={180} height={22} borderRadius={8} />
              <SkeletonLoader width="100%" height={220} borderRadius={DESIGN_TOKENS.radii.lg} />
            </View>
            <View style={{ gap: DESIGN_TOKENS.spacing.md }}>
              <SkeletonLoader width={180} height={22} borderRadius={8} />
              <SkeletonLoader width="100%" height={220} borderRadius={DESIGN_TOKENS.radii.lg} />
            </View>
          </View>
        </>
      )}
    </View>
  )
}
