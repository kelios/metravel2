import React, { Suspense, memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, RefreshControl, ScrollView, StyleSheet, View, type DimensionValue } from 'react-native'
import { useIsFocused } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/context/AuthContext'
import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import { useThemedColors } from '@/hooks/useTheme'
import { ResponsiveContainer, ResponsiveStack } from '@/components/layout'
import ContributionBanner from '@/components/common/ContributionBanner'
import HomeHero from './HomeHero'
import HomeQuickActions from './HomeQuickActions'
import HomeUnfinishedQuest from './HomeUnfinishedQuest'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { hapticImpact } from '@/utils/haptics'
import { fetchMyTravels, unwrapMyTravelsPayload } from '@/api/travelUserQueries'
import { queryKeys } from '@/api/queryKeys'
import { useProgressiveLoad, type ProgressiveLoadConfig } from '@/hooks/useProgressiveLoading'
import { observeHomeRailScroll } from './homeRailScroll'
import { useHomeViewport } from './useHomeViewport'
import { HOME_WEB_SCROLL_DOCK_CLIP, homeWebScrollEndPadding } from './homeScrollDockClip'
import { buildCanonicalUrl } from '@/utils/seo'
import { useQuestDiscovery } from '@/components/quests/runtime/QuestDiscoveryContext'
import { webDataSetProps } from '@/utils/webProps'
import { getAdventNow, isAdventEntryVisible } from '@/constants/advent'
import { useLocalCalendarDate } from '@/hooks/useLocalCalendarDate'
import {
  EmailSubscriptionForm,
  HomeAdventPromoSection,
  HomeAppPromoSection,
  HomeBottomCtaSection,
  HomeFAQSection,
  HomeInspirationSections,
  HomeNewRoutesSection,
  HomePopularRoutesSection,
  HomeQuestsPromoSection,
  HomeWeekendRoutesSection,
} from './homeDeferredSections'

const IS_WEB = Platform.OS === 'web'

const WEB_SCROLL_STYLE = IS_WEB
  ? ({
      WebkitOverflowScrolling: 'touch',
      touchAction: 'pan-y',
      overscrollBehaviorY: 'contain',
      // #2359: клип прокрутки = клип SSG-оболочки над доком, иначе React-копия
      // hero перехватывает LCP у раннего SSG-кадра (homeScrollDockClip.ts).
      marginBottom: HOME_WEB_SCROLL_DOCK_CLIP,
    } as any)
  : undefined

type PageSectionProps = {
  children: React.ReactNode
  marginTop: number | string
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | 'full' | number
  padding?: boolean
}

type DeferredSectionProps = {
  children: React.ReactNode
  fallback: React.ReactNode
  marginTop: number | string
  minHeight?: number | string
  container?: { maxWidth?: PageSectionProps['maxWidth']; padding?: boolean }
  priority?: ProgressiveLoadConfig['priority']
  rootMargin?: string
  forceLoad?: boolean
  routeSlot?: 'weekends' | 'feed'
  preserveSsrGeometry?: 'quest' | 'weekend'
}

function ResolvedSsrSection({ children, onReady }: { children: React.ReactNode; onReady: () => void }) {
  useEffect(onReady, [onReady])
  return <>{children}</>
}

// The first content feed remains eager. Everything below it is mounted when it
// approaches the viewport, so API responses for several card grids do not land
// in one long main-thread task during LCP. Native keeps the existing eager
// behavior because useProgressiveLoad resolves every enabled section there.
//
// #1475: `rootMargin` расширяет только root наблюдателя (viewport) и НЕ
// отменяет обрезку промежуточным скроллером. Home рендерится внутри RNW
// `ScrollView` (`overflow-y: auto`), поэтому обещанные 600px предзагрузки до
// секции не доходят: IntersectionObserver считает её невидимой, пока её
// физически не проскроллят в этот контейнер. Для секций первых экранов
// (`priority="high"`) этого мало — на mobile 390 hero занимает ~1360px, и блок
// квестов не монтировался вообще, пока пользователь не доскроллит. Такие
// секции монтируем ещё и по таймеру после первой отрисовки (fallbackDelay
// хука, 1s — заведомо позже LCP), оставляя IO как более ранний триггер.
function DeferredSection({
  children,
  fallback,
  marginTop,
  minHeight,
  container,
  priority = 'immediate',
  rootMargin = '600px 0px',
  forceLoad = false,
  routeSlot,
  preserveSsrGeometry,
}: DeferredSectionProps) {
  // These sections are already present in SSR. Attaching the observer ref
  // schedules an urgent state update before their lazy boundaries hydrate,
  // discarding visible server HTML. Only genuinely deferred web sections
  // need the observer/timer; forceLoad already renders its contents.
  const eagerWeb = IS_WEB && (forceLoad || priority === 'immediate')
  const { shouldLoad, setElementRef } = useProgressiveLoad({
    priority: eagerWeb ? 'immediate' : priority,
    rootMargin,
    threshold: 0,
    disableFallbackOnWeb: priority !== 'immediate' && priority !== 'high',
  })
  // In selective hydration an unrelated urgent context update may still make
  // React replace a ready SSR boundary with its fallback. Hold the actual
  // server-rendered slot's height only while that fallback is present. Neither
  // the empty/error result nor later ordinary refetches keep this boot reserve.
  const ssrSlot = useRef<HTMLElement | null>(null)
  const measureSsr = useCallback((node: unknown) => {
    if (!(node instanceof HTMLElement)) { ssrSlot.current = null; return }
    ssrSlot.current = node
    const marker = preserveSsrGeometry === 'quest' ? '[data-home-quest-promo]' : '[data-home-showcase]'
    if (!node.querySelector(marker)) return
    const height = node.getBoundingClientRect().height
    if (height > 0) node.style.setProperty('--home-ssr-measured-height', `${height}px`)
  }, [preserveSsrGeometry])
  const clearSsr = useCallback(() => { ssrSlot.current?.style.removeProperty('--home-ssr-measured-height') }, [])
  const preserve = IS_WEB && eagerWeb && !!preserveSsrGeometry
  const pendingContent = preserve ? <View {...webDataSetProps({ homeSsrFallback: true })}>{fallback}</View> : fallback
  const resolvedContent = preserve ? <ResolvedSsrSection onReady={clearSsr}>{children}</ResolvedSsrSection> : children
  const content = forceLoad || shouldLoad ? <Suspense fallback={pendingContent}>{resolvedContent}</Suspense> : pendingContent
  const wrapped = container ? (
    <ResponsiveContainer
      maxWidth={container.maxWidth ?? 'xl'}
      padding={container.padding ?? true}
      dataSet={container.maxWidth == null && container.padding !== false ? { homeDeferredContainer: true } : undefined}
    >
      {content}
    </ResponsiveContainer>
  ) : (
    content
  )

  return (
    <View
      {...(IS_WEB && routeSlot ? webDataSetProps({ homeRouteSlot: routeSlot }) : {})}
      ref={preserve ? measureSsr : eagerWeb ? undefined : setElementRef}
      style={{ marginTop: marginTop as DimensionValue,
        ...(IS_WEB && { minHeight: routeSlot ? 'var(--home-route-reserve, 0px)' as DimensionValue : minHeight as DimensionValue }) }}
    >
      {wrapped}
    </View>
  )
}

const SectionSkeleton = memo(function SectionSkeleton() {
  return (
    <ResponsiveContainer padding dataSet={{ homeDeferredSkeleton: true }}>
      <ResponsiveStack direction="vertical" gap={24}>
        <SkeletonLoader width={300} height={40} borderRadius={8} />
        <ResponsiveStack direction="responsive" gap={20} wrap>
          {[0, 1, 2].map((i) => (
            <SkeletonLoader key={i} width="30%" height={280} borderRadius={12} />
          ))}
        </ResponsiveStack>
      </ResponsiveStack>
    </ResponsiveContainer>
  )
})

function Home() {
  const discovery = useQuestDiscovery()
  const responsiveHome = IS_WEB && discovery?.view === 'home'
  const isFocused = useIsFocused()
  // #2866, #3481: анонс и окно адвента — после гидратации, чтобы статический HTML и первый клиентский рендер совпали.
  const [homeMounted, setHomeMounted] = useState(false)
  useEffect(() => {
    // The server-rendered lazy sections may still be hydrating. An urgent
    // update here replaces their already-visible HTML with fallback skeletons.
    if (IS_WEB) startTransition(() => setHomeMounted(true))
    else setHomeMounted(true)
  }, [])
  const adventNow = useLocalCalendarDate({ readNow: getAdventNow })
  const adventActive = homeMounted && isAdventEntryVisible(adventNow)
  // The guest authReady update must not re-render unresolved SSR boundaries.
  // Subscribe only to the identity that Home actually uses.
  const { isAuthenticated, userId } = useAuth((state) => ({
    isAuthenticated: state.isAuthenticated, userId: state.userId,
  }))
  const colors = useThemedColors()
  const queryClient = useQueryClient()
  const { isSmallPhone, isPhone } = useHomeViewport({ clientOnly: !responsiveHome })
  const isMobile = isSmallPhone || isPhone

  const [refreshing, setRefreshing] = useState(false)
  const onRefresh = useCallback(async () => {
    // Pull-to-refresh есть только у native (`refreshControl` ниже); на web тело
    // обработчика — мёртвый код, и сборка не везёт его в чанк главной.
    if (IS_WEB) return
    hapticImpact('light')
    setRefreshing(true)
    try {
      // Инвалидируем только ключи секций главной, а не весь кэш приложения
      // (иначе pull-to-refresh сбрасывал бы travel-деталь, карту, профиль и т.д.).
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const first = query.queryKey[0]
          if (typeof first !== 'string') return false
          // Ключи секций главной, чей queryKey[0] не начинается с 'home-':
          // глобальный кэш (travel-деталь, карта, профиль) не сбрасываем.
          return first.startsWith('home-') || first === 'my-travels-count' || first === 'quests'
        },
      })
    } finally {
      setRefreshing(false)
    }
  }, [queryClient])

  const { data: myTravelsData, isLoading: travelsCountLoading } = useQuery({
    queryKey: queryKeys.myTravelsCount(userId),
    queryFn: async (): Promise<{ items: Record<string, unknown>[]; total: number }> => {
      if (!userId) return { items: [], total: 0 }
      const payload = await fetchMyTravels({ user_id: userId, perPage: 1, throwOnError: true })
      return unwrapMyTravelsPayload(payload)
    },
    enabled: isAuthenticated && !!userId && isFocused,
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })

  const travelsCount = myTravelsData?.total

  useEffect(() => {
    if (!isFocused) return
    queueAnalyticsEvent('HomeViewed', {
      authState: isAuthenticated ? 'authenticated' : 'guest',
    })
  }, [isFocused, isAuthenticated])

  const styles = useMemo(() => createStyles(colors, isMobile), [colors, isMobile])

  const layout = useMemo(
    () =>
      isMobile
        ? { gap: { hero: 28, weekends: 36, sections: 40, faq: 48, finalCta: 24 } }
        : { gap: { hero: 48, weekends: 64, sections: 72, faq: 80, finalCta: 40 } },
    [isMobile],
  )
  const { gap } = layout
  // The FAQ reserve uses this CSS variable as its slot marker, including web without SSR.
  const sectionGap = (name: 'hero' | 'weekends' | 'sections' | 'faq' | 'finalCta') =>
    responsiveHome || (IS_WEB && name === 'faq') ? `var(--home-gap-${name === 'finalCta' ? 'final' : name})` : gap[name]
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  useEffect(() => {
    const root = scrollRef.current
    return IS_WEB && root instanceof HTMLElement ? observeHomeRailScroll(root) : undefined
  }, [])

  // Маркер скролла есть и без SSR: нижние секции монтируются только после прокрутки этого узла.
  return (
    <ScrollView
      ref={scrollRef}
      {...(IS_WEB ? webDataSetProps({ homeRuntimeLayout: true }) : {})}
      style={[styles.container, WEB_SCROLL_STYLE]}
      contentContainerStyle={[styles.contentContainer, responsiveHome && { paddingBottom: 'var(--home-scroll-end)' as DimensionValue }]}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={IS_WEB ? 32 : 16}
      nestedScrollEnabled={Platform.OS === 'android'}
      refreshControl={
        IS_WEB ? undefined : (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        )
      }
    >
      <HomeHero
        travelsCount={travelsCount}
        travelsCountLoading={isAuthenticated && travelsCountLoading}
      />

      {!IS_WEB && (
        <View style={{ marginTop: isMobile ? 16 : 20 }}>
          <HomeQuickActions />
          <HomeUnfinishedQuest />
        </View>
      )}

      {/* #2866, #3481: адвент-календарь — в анонсе с 24.11 и в окне кампании 01.12–07.01. Окно читается
          после гидратации (статический HTML один на весь год), вне окна ни обёртки,
          ни чанка нет; внутри — lazy-чанк за Suspense, без отложенной секции.
          #3563: на время анонса и кампании баннер стоит перед квестами — на месте
          за блоком квестов его почти никто не долистывал (01.12: y≈2600 на телефоне).
          На телефоне и ноутбуке hero выше первого экрана, и появление баннера после
          гидратации видимое не сдвигает; на мониторах выше ~900 px верх квестов
          в первом экране — CLS там сверяется пробой после выката. */}
      {adventActive ? (
        <Suspense fallback={null}>
          <HomeAdventPromoSection enabled={isFocused} topGap={sectionGap('hero')} />
        </Suspense>
      ) : null}

      {/* Городские квесты — флагманский актив, поэтому идут сразу после hero
          (в кампанию адвента — после его баннера), в пределах первых экранов
          прокрутки (INV2-05). Секция остаётся lazy:
          пока грузится/пусто — рисует null, так что hero-текст остаётся LCP. */}
      <DeferredSection
        marginTop={sectionGap('hero')}
        minHeight={360}
        fallback={null}
        priority="high"
        forceLoad={responsiveHome}
        preserveSsrGeometry={responsiveHome ? 'quest' : undefined}
      >
        <HomeQuestsPromoSection enabled={isFocused} />
      </DeferredSection>

      <DeferredSection marginTop={sectionGap('weekends')} routeSlot="weekends" container={{}} fallback={<SectionSkeleton />} preserveSsrGeometry={responsiveHome ? 'weekend' : undefined}>
        <HomeWeekendRoutesSection enabled={isFocused} />
      </DeferredSection>

      <ContributionBanner variant="author-home" />

      {/* `normal`, а не `high`: секция лежит глубоко под первыми экранами, и
          её ранний маунт добавил бы лишний запрос рядом с LCP. Поведение то
          же, что и раньше — до #1475 `high` в useProgressiveLoad вообще
          ничем не отличался от `normal`. */}
      <DeferredSection
        marginTop={sectionGap('weekends')}
        routeSlot="feed"
        container={{}}
        fallback={<SectionSkeleton />}
        priority="normal"
      >
        <HomePopularRoutesSection enabled={isFocused} />
      </DeferredSection>

      {IS_WEB && (
        <DeferredSection marginTop={sectionGap('sections')} minHeight={320} fallback={null} priority="low">
          <HomeAppPromoSection />
        </DeferredSection>
      )}

      <DeferredSection
        marginTop={sectionGap('weekends')}
        routeSlot="feed"
        container={{}}
        fallback={<SectionSkeleton />}
        priority="low"
      >
        <HomeNewRoutesSection enabled={isFocused} />
      </DeferredSection>

      <DeferredSection marginTop={sectionGap('sections')} minHeight={320} fallback={<SectionSkeleton />} priority="low">
        <HomeInspirationSections />
      </DeferredSection>

      {/* FAQ глубоко под первым экраном: заглушка — общий скелетон секций, место держит minHeight. */}
      <DeferredSection marginTop={sectionGap('faq')} minHeight={360} fallback={<SectionSkeleton />} priority="low">
        <HomeFAQSection />
      </DeferredSection>

      <DeferredSection marginTop={sectionGap('sections')} minHeight="var(--home-height-subscribe)" fallback={null} priority="low">
        <EmailSubscriptionForm source="home" pageUrl={buildCanonicalUrl('/')} clientOnly />
      </DeferredSection>

      <DeferredSection marginTop={sectionGap('finalCta')} minHeight={300} fallback={<SectionSkeleton />} priority="low">
        <HomeBottomCtaSection travelsCount={travelsCount} />
      </DeferredSection>
    </ScrollView>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>, isMobile: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    contentContainer: {
      flexGrow: 1,
      // On web also reserve the floating cookie banner height (ConsentBanner publishes
      // --mt-consent-h) so the bottom CTA/sections are not hidden behind it on mobile
      // (D-004). max() keeps the existing base padding when the banner is absent/shorter.
      paddingBottom: Platform.select({
        web: homeWebScrollEndPadding(isMobile ? 96 : 120) as any,
        ios: 96,
        android: 88,
        default: 120,
      }),
    },
  })

export default memo(Home)
