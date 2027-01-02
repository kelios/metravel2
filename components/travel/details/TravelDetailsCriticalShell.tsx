import { travelBreadcrumbs } from '@/utils/travelSeo';
import { translate as i18nT } from '@/i18n';
import { useLocaleRevision } from '@/i18n/useLocaleRevision';
import React, { Suspense, useEffect, useLayoutEffect, useMemo } from 'react';
import { type ScrollViewInstance, Animated, Platform, StyleSheet, View } from 'react-native';
import type {
  LayoutChangeEvent,
  ScrollViewProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';

import { lazyWithRetry } from '@/utils/chunkReload';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import { useThemedColors } from '@/hooks/useTheme';
import { TravelViewVisitProvider } from '@/hooks/useTravelView';
import type { Travel } from '@/types/types';
import type { TravelSectionLink } from '@/components/travel/sectionLinks';
import {
  getTravelDetailsDesktopContentColumnStyle,
  getTravelDetailsDesktopLayoutStyle,
  getTravelDetailsDesktopSidebarContainerStyle,
  shouldShowTravelDetailsDesktopSidebar,
  shouldShowTravelDetailsSkeletonOverlay,
} from '@/components/travel/details/travelDetailsCriticalShellModel';

import type { AnchorsMap } from './TravelDetailsTypes';
import { resolveTravelAuthoredLocale } from './travelAuthoredLocale';
import TravelDetailsSkeletonOverlay from './TravelDetailsSkeletonOverlay';
import TravelDetailsHeroDeferredColumn, {
  TravelDetailsContentBlock,
  TravelDetailsHeroBlock,
} from './TravelDetailsHeroDeferredColumn';
import TravelHeroStickyNavNative from './TravelHeroStickyNavNative';
import { getActiveHeroQuickJumpKey, useTravelHeroExtrasModel } from './hooks/useTravelHeroExtrasModel';
import { TravelHeroFavoriteToggleSlot } from './TravelHeroSlots';
import { TravelArticleAnswer } from './TravelArticleAnswer';
import TravelDetailsScrollView from './TravelDetailsScrollView';
import {
  TravelArticleAnswerBodyContext,
  type ArticleChoiceTarget,
  useTravelArticleAnswer,
} from './useTravelArticleAnswer';
import { useTravelLoaderPayload } from './travelLoaderData';
import { TRAVEL_WEB_LAYOUT_STYLES } from './travelRouterSsrStyles';
import {
  TRAVEL_FIRST_SCREEN_STYLES,
  buildTravelFirstScreenMetaParts,
} from './travelFirstScreenLayout';
import { travelAuthorProfilePath } from '@/utils/travelAuthorProfile';
import { TravelCatalogResultsLink } from './TravelCatalogResultsLink';
import { useCatalogResultsHref } from './useCatalogResultsHref';
import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable';

// The single semantic <h1> precedes interactive gallery content in DOM order.
// The current SSG shell starts with a visible `.ssg-travel-h1`; on hydration it
// is demoted to a same-class div until shell teardown. Legacy cached pages may
// also carry `<h1 data-ssg-travel-h1>`, which the same effect removes.
// Sub-nav sits at index 1 of the native sticky ScrollView children
// (hero, sub-nav, content).
const STICKY_NAV_INDICES = [1];

// CSS reserves the web sidebar column before React knows the browser width.
// Its heavy subtree still waits for the real desktop breakpoint and remains
// lazy; native keeps its existing breakpoint-driven structure.
const CompactSideBarTravelLazy = lazyWithRetry(
  () => import('@/components/travel/CompactSideBarTravel'),
  { name: 'CompactSideBarTravel' },
);

// Serif — только desktop web; mobile web = системный sans, как на устройстве.
const MOBILE_WEB_SANS_FONT = {
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif',
} as const;

const TRAVEL_HEADING_WEB_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const WEB_VISIBLE_HEADING_STYLE = {
  // Exact parity with `.ssg-travel-h1` avoids a handoff shift at shell teardown.
  margin: '0 0 14px',
  fontFamily: TRAVEL_HEADING_WEB_FONT_FAMILY,
  fontWeight: '700',
  lineHeight: 1.25,
  letterSpacing: '-0.02em',
  maxWidth: 760,
} as const;

const useWebLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Formatting belongs to the heading's hydration boundary and follows locale changes. */
function FirstScreenMeta({ travel }: { travel: Travel }) {
  const metaParts = buildTravelFirstScreenMetaParts(travel, useLocaleRevision());
  const metaAuthor = metaParts.author;
  const metaDetails = metaParts.details;
  const firstScreenMeta = [metaAuthor, metaDetails].filter(Boolean).join(' · ');
  // #3237: имя автора в строке меты — ссылка на его профиль, уже в серверном HTML.
  // Обычный клик — переход внутри приложения, с модификатором — браузеру.
  const authorProfilePath = metaAuthor ? travelAuthorProfilePath(travel) : null;

  if (!firstScreenMeta) return null;
  return (
    <p data-testid="travel-details-first-screen-meta" data-travel-first-screen="meta">
      {authorProfilePath ? (
        <>
          <a
            href={authorProfilePath}
            data-travel-author-link="true"
            style={{ color: 'inherit' }}
            onClick={(event) => {
              if (!shouldHandleLinkClick(event as unknown as LinkPressEvent)) return;
              event.preventDefault();
              router.push(authorProfilePath as Href);
            }}
          >
            {metaAuthor}
          </a>
          {metaDetails ? ` · ${metaDetails}` : null}
        </>
      ) : firstScreenMeta}
    </p>
  );
}

function ArticleBreadcrumbs({ travel }: { travel: Travel }) {
  const items = travelBreadcrumbs(travel, useLocaleRevision());
  return (
    <nav data-travel-breadcrumbs="" aria-label={i18nT('navigation:components.layout.HeaderContextBar.breadcrumb_a3361b51')}>
      {items.map(({ name, href }) => href ? (
        <React.Fragment key={href}>
          <a href={href} title={name}>{name}</a>
          <span aria-hidden="true">›</span>
        </React.Fragment>
      ) : <span key="article" aria-current="page" title={name}>{name}</span>)}
    </nav>
  );
}

type TravelDetailsCriticalShellProps = {
  travel?: Travel;
  isMobile: boolean;
  screenWidth: number;
  wrapperStyle: StyleProp<ViewStyle>;
  // Shared travel-details StyleSheet object; typed loosely as it is threaded
  // untyped through the container/view-model layers.
  styles: any;
  skeletonPhase: 'loading' | 'fading' | 'hidden';
  skeletonFallback: React.ReactNode;
  scrollRef: React.RefObject<ScrollViewInstance | null>;
  scrollViewStyle: StyleProp<ViewStyle>;
  scrollEventHandler: ScrollViewProps['onScroll'];
  nativeScrollDepthHandler?: ScrollViewProps['onMomentumScrollEnd'];
  cancelNativeScroll?: () => void;
  handleContentSizeChange: (width: number, height: number) => void;
  handleLayout: (event: LayoutChangeEvent) => void;
  contentHorizontalPadding: number;
  anchors: AnchorsMap;
  onFirstImageLoad: () => void;
  sectionLinks: TravelSectionLink[];
  onQuickJump: (key: string) => void;
  onArticleChoice: (id: string, target: ArticleChoiceTarget) => void;
  deferHeroExtras: boolean;
  forceOpenKey: string | null;
  activeSection: string | null;
  closeMenu: () => void;
  onNavigate: (key: string) => void;
  menuWidthNum: number;
  animatedX: Animated.Value;
  sideMenuPlatformStyles: StyleProp<ViewStyle>;
  deferredContent: React.ReactNode;
  /** #2118: native-хром, привязанный к окну (бар действий, прогресс); монтируется вне ScrollView. */
  viewportOverlay?: React.ReactNode;
  mainAriaLabel: string;
  topNotice?: React.ReactNode;
};

export default function TravelDetailsCriticalShell({
  travel,
  isMobile,
  screenWidth,
  wrapperStyle,
  styles,
  skeletonPhase,
  skeletonFallback,
  scrollRef,
  scrollViewStyle,
  scrollEventHandler,
  nativeScrollDepthHandler,
  cancelNativeScroll,
  handleContentSizeChange,
  handleLayout,
  contentHorizontalPadding,
  anchors,
  onFirstImageLoad,
  sectionLinks,
  onQuickJump,
  onArticleChoice,
  deferHeroExtras,
  forceOpenKey,
  activeSection,
  closeMenu,
  onNavigate,
  menuWidthNum,
  animatedX,
  sideMenuPlatformStyles,
  deferredContent,
  viewportOverlay,
  mainAriaLabel,
  topNotice,
}: TravelDetailsCriticalShellProps) {
  const colors = useThemedColors();
  const catalogResultsHref = useCatalogResultsHref();
  const loaderPayload = useTravelLoaderPayload();
  const isRouterSsrTravel = Platform.OS === 'web' && Boolean(loaderPayload?.travel);
  const hasWebLayout = Platform.OS === 'web' && Boolean(travel);
  const { answer, cityNavigation, body: articleBody, onChoice } = useTravelArticleAnswer(travel, onArticleChoice);
  const practicalDetails = Platform.OS === 'web' && loaderPayload?.travel.id === travel?.id
    ? loaderPayload?.articlePracticalDetails
    : undefined;
  const travelId = travel?.id;
  const answerCard = useMemo(() => {
    const visibleAnswer = answer ?? (practicalDetails && { kind: 'practical' as const, ...practicalDetails });
    return visibleAnswer && travelId != null
      ? <>{cityNavigation ? <TravelArticleAnswer travelId={travelId} answer={cityNavigation} onChoice={onChoice} /> : null}<TravelArticleAnswer travelId={travelId} answer={visibleAnswer} onChoice={onChoice} /></>
      : null;
  }, [answer, cityNavigation, onChoice, practicalDetails, travelId]);

  // Drop legacy sr-only headings once the real React H1 has mounted. The current
  // SSG title is a visible normal-flow H1, so demote it to a same-class div
  // until shell teardown: this preserves geometry without leaving two H1s in
  // the hydrated DOM.
  useWebLayoutEffect(() => {
    if (Platform.OS !== 'web' || !travel) return;
    const stale = document.querySelectorAll('h1[data-ssg-travel-h1]');
    stale.forEach((node) => node.parentNode?.removeChild(node));

    document.querySelectorAll('#ssg-skeleton h1.ssg-travel-h1').forEach((node) => {
      const placeholder = document.createElement('div');
      placeholder.className = node.className;
      placeholder.textContent = node.textContent;
      node.parentNode?.replaceChild(placeholder, node);
    });
  }, [travel]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const root = document.getElementById('root');
    if (!root) return;

    // The outer SSG shell cannot reliably observe Safari's replaced LCP image.
    // Signal only after React's own first-screen skeleton has lifted.
    if (travel && skeletonPhase !== 'loading') {
      root.setAttribute('data-travel-details-ready', 'true');
    } else {
      root.removeAttribute('data-travel-details-ready');
    }

    return () => {
      root.removeAttribute('data-travel-details-ready');
    };
  }, [skeletonPhase, travel]);

  const showDesktopSidebar = shouldShowTravelDetailsDesktopSidebar(isMobile, screenWidth);
  const showSkeletonOverlay = !isRouterSsrTravel && shouldShowTravelDetailsSkeletonOverlay(travel);

  const desktopLayoutStyle = useMemo(
    () => getTravelDetailsDesktopLayoutStyle(),
    []
  );

  const desktopSidebarContainerStyle = useMemo(
    () => getTravelDetailsDesktopSidebarContainerStyle(menuWidthNum),
    [menuWidthNum]
  );

  const desktopSidebarAnimatedStyle = useMemo(
    () => [
      styles.sideMenuBase,
        sideMenuPlatformStyles,
      {
        position: 'relative' as const,
        top: 0,
        flex: 1,
        minHeight: 0,
        maxHeight: 'inherit' as const,
        overflowY: 'hidden' as const,
        overflowX: 'hidden' as const,
        display: 'flex' as const,
        flexDirection: 'column' as const,
        transform: [{ translateX: animatedX }],
        width: '100%' as any,
        zIndex: 1000,
      },
    ],
    [styles.sideMenuBase, sideMenuPlatformStyles, animatedX]
  );

  const desktopContentColumnStyle = useMemo(
    () => getTravelDetailsDesktopContentColumnStyle(),
    []
  );

  const nativeScrollBottom = useScrollBottomPadding(132);
  const scrollContentStyle = useMemo(
    () => [
      styles.scrollContent,
      // Web already reserves the bottom dock via `--mt-dock-h` in scrollContent;
      // only native needs an explicit reserve for the dock plus the sticky bar.
      isMobile && Platform.OS !== 'web' && typeof nativeScrollBottom === 'number'
        ? { paddingBottom: Math.max(DESIGN_TOKENS.spacing.xxl, nativeScrollBottom) }
        : null,
    ],
    [styles.scrollContent, isMobile, nativeScrollBottom]
  );

  const mainContainerStyle = useMemo(
    () => [styles.mainContainer, !hasWebLayout && isMobile && styles.mainContainerMobile],
    [styles.mainContainer, styles.mainContainerMobile, isMobile, hasWebLayout]
  );

  const contentWrapperStyle = useMemo(
    () => [
      styles.contentWrapper,
      { paddingHorizontal: contentHorizontalPadding },
      Platform.OS === 'web' && isMobile ? (MOBILE_WEB_SANS_FONT as any) : null,
    ],
    [styles.contentWrapper, contentHorizontalPadding, isMobile]
  );

  // Native (iOS/Android) has no `position: sticky`; the sub-nav is pinned via the
  // ScrollView's `stickyHeaderIndices`, which only works on a DIRECT child. On
  // mobile-native single-column layout we therefore hoist the sub-nav out of the
  // hero and render hero / sticky-nav / content as three direct ScrollView
  // children. Web and desktop keep the existing nested CSS-sticky column (#341).
  const useNativeStickyNav =
    !!travel && isMobile && Platform.OS !== 'web' && !showDesktopSidebar;

  // Rendered by the hero before the gallery for logical reading order. Memoized so
  // the stable hero element below is not invalidated by unrelated shell renders.
  const pageTitle = useMemo(() => Platform.OS === 'web' && travel ? (
    <>
      <ArticleBreadcrumbs travel={travel} />
      <div data-travel-first-screen="heading" data-travel-has-answer={answerCard ? "true" : undefined}>
        <h1
          data-testid="travel-details-title"
          lang={resolveTravelAuthoredLocale(travel)}
          data-travel-first-screen="title"
          data-router-travel-h1={isRouterSsrTravel ? 'true' : undefined}
          style={{
            ...WEB_VISIBLE_HEADING_STYLE,
            color: colors.text,
            fontSize: isMobile ? 28 : 34,
          } as any}
        >
          {travel.name}
        </h1>
        <FirstScreenMeta travel={travel} />
        <div data-travel-first-screen="favorite">
          <Suspense fallback={null}>
            <TravelHeroFavoriteToggleSlot travel={travel} isMobile={isMobile} />
          </Suspense>
        </div>
        {answerCard ? <div data-travel-first-screen="answer">{answerCard}</div> : null}
      </div>
    </>
  ) : null, [travel, isMobile, isRouterSsrTravel, colors.text, answerCard]);

  // Completed server boundaries keep the visible HTML while React hydrates the
  // hero and article independently. Stable elements prevent unrelated container
  // layout/chrome updates from pulling the pending article into urgent hydration.
  // Scrollspy also reports sections such as 'gallery' that have no hero chip.
  // Only a change to the highlighted chip should invalidate this SSR boundary.
  const { quickJumpLinks } = useTravelHeroExtrasModel(sectionLinks);
  const webHeroActiveKey = getActiveHeroQuickJumpKey(quickJumpLinks, activeSection, false);
  const webHeroBlock = useMemo(() => travel ? (
    <Suspense fallback={null}>
      <TravelDetailsHeroBlock
        travel={travel}
        anchors={anchors}
        isMobile={isMobile}
        deferHeroExtras={deferHeroExtras}
        onFirstImageLoad={onFirstImageLoad}
        onQuickJump={onQuickJump}
        sectionLinks={sectionLinks}
        activeKey={webHeroActiveKey}
        titleSlot={pageTitle}
      />
    </Suspense>
  ) : null, [travel, anchors, isMobile, deferHeroExtras, onFirstImageLoad, onQuickJump, sectionLinks, webHeroActiveKey, pageTitle]);

  const webContentBlock = useMemo(() => travel ? (
    <Suspense fallback={null}>
      <TravelDetailsContentBlock
        travel={travel}
        isMobile={isMobile}
        anchors={anchors}
        forceOpenKey={forceOpenKey}
      />
    </Suspense>
  ) : null, [travel, isMobile, anchors, forceOpenKey]);

  const contentColumn = travel ? (
    Platform.OS === 'web' ? (
      <>
        <TravelCatalogResultsLink href={catalogResultsHref} />
        {webHeroBlock}
        {webContentBlock}
        {deferredContent}
      </>
    ) : (
      <>
        {answerCard}
        <TravelDetailsHeroDeferredColumn
          travel={travel}
          anchors={anchors}
          isMobile={isMobile}
          onFirstImageLoad={onFirstImageLoad}
          sectionLinks={sectionLinks}
          onQuickJump={onQuickJump}
          deferHeroExtras={deferHeroExtras}
          forceOpenKey={forceOpenKey}
          deferredContent={deferredContent}
          activeKey={activeSection ?? undefined}
        />
      </>
    )
  ) : null;

  const nativeStickyChildren =
    useNativeStickyNav && travel
      ? [
          <View key="hero" style={contentWrapperStyle} collapsable={false}>
            {topNotice}
            {answerCard}
            <TravelDetailsHeroBlock
              travel={travel}
              anchors={anchors}
              isMobile={isMobile}
              deferHeroExtras={deferHeroExtras}
              onFirstImageLoad={onFirstImageLoad}
              onQuickJump={onQuickJump}
              sectionLinks={sectionLinks}
              activeKey={activeSection ?? undefined}
              suppressHeroQuickJumps
            />
          </View>,
          <TravelHeroStickyNavNative
            key="sticky-nav"
            sectionLinks={sectionLinks}
            onQuickJump={onQuickJump}
            contentHorizontalPadding={contentHorizontalPadding}
            activeKey={activeSection ?? undefined}
          />,
          <View key="content" style={contentWrapperStyle} collapsable={false}>
            <TravelDetailsContentBlock
              travel={travel}
              isMobile={isMobile}
              anchors={anchors}
              forceOpenKey={forceOpenKey}
            />
            {deferredContent}
          </View>,
        ]
      : null;

  return (
    <TravelViewVisitProvider>
    <TravelArticleAnswerBodyContext.Provider value={articleBody}>
    <View
      testID="travel-details-page"
      id="travel-main-content"
      role="main"
      aria-label={mainAriaLabel}
      style={wrapperStyle}
      {...(hasWebLayout || isRouterSsrTravel ? { dataSet: {
        ...(hasWebLayout ? { travelWebLayout: 'true' } : {}),
        ...(isRouterSsrTravel ? { routerSsr: 'travel' } : {}),
      } } : {})}
    >
      {hasWebLayout ? <style data-travel-web-layout-styles="true">{TRAVEL_WEB_LAYOUT_STYLES}</style> : null}
      {Platform.OS === 'web' && travel ? <style>{TRAVEL_FIRST_SCREEN_STYLES}</style> : null}
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <View style={mainContainerStyle}>
          {showSkeletonOverlay && (
            <TravelDetailsSkeletonOverlay
              skeletonFallback={skeletonFallback}
              skeletonPhase={skeletonPhase}
            />
          )}

          <TravelDetailsScrollView
            testID="travel-details-scroll"
            ref={scrollRef as any}
            contentContainerStyle={scrollContentStyle}
            keyboardShouldPersistTaps="handled"
            onScroll={scrollEventHandler}
            onTouchStart={Platform.OS !== 'web' ? cancelNativeScroll : undefined}
            onScrollBeginDrag={Platform.OS !== 'web' ? cancelNativeScroll : undefined}
            onScrollEndDrag={nativeScrollDepthHandler}
            onMomentumScrollEnd={nativeScrollDepthHandler}
            // Web only: on native the keyboard scroll view sets its own event rate.
            scrollEventThrottle={64}
            style={scrollViewStyle}
            nestedScrollEnabled
            stickyHeaderIndices={useNativeStickyNav ? STICKY_NAV_INDICES : undefined}
            onContentSizeChange={handleContentSizeChange}
            onLayout={handleLayout}
          >
            {useNativeStickyNav ? (
              nativeStickyChildren
            ) : (
              <View style={styles.contentOuter} collapsable={false}>
                <View
                  style={contentWrapperStyle}
                  collapsable={false}
                  {...(hasWebLayout ? { dataSet: { travelWebContent: 'true' } } : {})}
                >
                  {topNotice}
                  {travel && (showDesktopSidebar || hasWebLayout) ? (
                    <View style={desktopLayoutStyle} collapsable={false}>
                      <View style={desktopSidebarContainerStyle} {...(hasWebLayout ? { dataSet: { travelWebSidebar: 'true' } } : {})}>
                        {showDesktopSidebar ? (
                        <Animated.View
                          testID="travel-details-side-menu"
                          style={desktopSidebarAnimatedStyle}
                        >
                          <Suspense fallback={null}>
                            <CompactSideBarTravelLazy
                              travel={travel}
                              isMobile={isMobile}
                              refs={anchors}
                              links={sectionLinks}
                              closeMenu={closeMenu}
                              onNavigate={onNavigate}
                              activeSection={activeSection ?? undefined}
                            />
                          </Suspense>
                        </Animated.View>
                        ) : null}
                      </View>

                      <View style={desktopContentColumnStyle} collapsable={false}>
                        {contentColumn}
                      </View>
                    </View>
                  ) : travel ? (
                    contentColumn
                  ) : null}
                </View>
              </View>
            )}
          </TravelDetailsScrollView>
          {viewportOverlay ? (
            // #2118: слой окна — сосед ScrollView внутри безопасной зоны
            // (как оверлей скелетона): `bottom: 0` бара = верх home indicator,
            // а `useScrollBottomPadding` поднимает его над доком.
            <View
              testID="travel-details-viewport-overlay"
              pointerEvents="box-none"
              style={StyleSheet.absoluteFill}
            >
              {viewportOverlay}
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
    </TravelArticleAnswerBodyContext.Provider>
    </TravelViewVisitProvider>
  );
}
