import React, { Suspense, memo, useCallback, useEffect, useMemo, useState } from 'react'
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
import { queueAnalyticsEvent } from '@/utils/analytics'
import { hapticImpact } from '@/utils/haptics'
import { fetchMyTravels, unwrapMyTravelsPayload } from '@/api/travelUserQueries'
import { queryKeys } from '@/api/queryKeys'
import { useProgressiveLoad, type ProgressiveLoadConfig } from '@/hooks/useProgressiveLoading'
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

// Ключи секций главной, чей queryKey[0] не начинается с 'home-'.
// Используются в предикате pull-to-refresh, чтобы не сбрасывать глобальный кэш.
const HOME_INVALIDATE_KEYS = new Set<string>([
  'my-travels-count',
  'quests',
])

const FAQ_PLACEHOLDER_STYLE = { minHeight: 360 } as const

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
}: DeferredSectionProps) {
  const { shouldLoad, setElementRef } = useProgressiveLoad({
    priority,
    rootMargin,
    threshold: 0,
    disableFallbackOnWeb: priority !== 'immediate' && priority !== 'high',
  })
  const content = forceLoad || shouldLoad ? <Suspense fallback={fallback}>{children}</Suspense> : fallback
  const wrapped = container ? (
    <ResponsiveContainer maxWidth={container.maxWidth ?? 'xl'} padding={container.padding ?? true}>
      {content}
    </ResponsiveContainer>
  ) : (
    content
  )

  return (
    <View
      ref={setElementRef}
      style={{ marginTop: marginTop as DimensionValue,
        ...(Platform.OS === 'web' && minHeight ? { minHeight: minHeight as DimensionValue } : {}) }}
    >
      {wrapped}
    </View>
  )
}

const SectionSkeleton = memo(function SectionSkeleton() {
  return (
    <ResponsiveContainer padding>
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

type FallbackProps = {
  colors: ReturnType<typeof useThemedColors>
  isMobile: boolean
  padH: number
  padV: number
}

const skeletonShellStyle = (padH: number, padV: number) =>
  ({
    paddingHorizontal: padH,
    paddingVertical: padV,
    maxWidth: 1200,
    alignSelf: 'center' as const,
    width: '100%' as const,
  })

const FaqFallback = memo(function FaqFallback({
  colors,
  isMobile,
  padH,
  padV,
}: FallbackProps) {
  return (
    <View style={FAQ_PLACEHOLDER_STYLE}>
      <View style={skeletonShellStyle(padH, padV)}>
        <SkeletonLoader
          width={100}
          height={28}
          borderRadius={8}
          style={{ alignSelf: 'center', marginBottom: isMobile ? 20 : 32 }}
        />
        <View style={{ gap: isMobile ? 8 : 12 }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View
              key={i}
              style={{
                backgroundColor: colors.surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                padding: isMobile ? 12 : 16,
              }}
            >
              <SkeletonLoader
                width={i % 2 === 0 ? '70%' : '55%'}
                height={16}
                borderRadius={4}
              />
            </View>
          ))}
        </View>
      </View>
    </View>
  )
})

function Home() {
  const discovery = useQuestDiscovery()
  const responsiveHome = IS_WEB && discovery?.view === 'home'
  const isFocused = useIsFocused()
  // #2866, #3481: анонс и окно адвента — после гидратации, чтобы статический HTML и первый клиентский рендер совпали.
  const [homeMounted, setHomeMounted] = useState(false)
  useEffect(() => {
    setHomeMounted(true)
  }, [])
  const adventNow = useLocalCalendarDate({ readNow: getAdventNow })
  const adventActive = homeMounted && isAdventEntryVisible(adventNow)
  const { isAuthenticated, userId } = useAuth()
  const colors = useThemedColors()
  const queryClient = useQueryClient()
  const { isSmallPhone, isPhone } = useHomeViewport({ clientOnly: !responsiveHome })
  const isMobile = isSmallPhone || isPhone

  const [refreshing, setRefreshing] = useState(false)
  const onRefresh = useCallback(async () => {
    hapticImpact('light')
    setRefreshing(true)
    try {
      // Инвалидируем только ключи секций главной, а не весь кэш приложения
      // (иначе pull-to-refresh сбрасывал бы travel-деталь, карту, профиль и т.д.).
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const first = query.queryKey[0]
          if (typeof first !== 'string') return false
          return (
            first.startsWith('home-') ||
            HOME_INVALIDATE_KEYS.has(first)
          )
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
        ? {
            gap: { hero: 28, howItWorks: 32, weekends: 36, history: 24, sections: 40, faq: 48, finalCta: 24 },
            padH: 8,
            padV: 36,
          }
        : {
            gap: { hero: 48, howItWorks: 56, weekends: 64, history: 40, sections: 72, faq: 80, finalCta: 40 },
            padH: 24,
            padV: 64,
          },
    [isMobile],
  )
  const { gap, padH, padV } = layout
  const sectionGap = (name: 'hero' | 'weekends' | 'sections' | 'faq' | 'finalCta') =>
    responsiveHome ? `var(--home-gap-${name === 'finalCta' ? 'final' : name})` : gap[name]
  const sectionHeight = (name: 'weekends' | 'feed', phone: number, desktop: number) =>
    responsiveHome ? `var(--home-height-${name})` : isMobile ? phone : desktop

  // Маркер скролла есть и без SSR: нижние секции монтируются только после прокрутки этого узла.
  return (
    <ScrollView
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
        <View style={styles.quickActions}>
          <HomeQuickActions />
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
      >
        <HomeQuestsPromoSection enabled={isFocused} />
      </DeferredSection>

      <DeferredSection marginTop={sectionGap('weekends')} minHeight={sectionHeight('weekends', 520, 560)} container={{}} fallback={<SectionSkeleton />}>
        <HomeWeekendRoutesSection enabled={isFocused} />
      </DeferredSection>

      <ContributionBanner variant="author-home" />

      {/* `normal`, а не `high`: секция лежит глубоко под первыми экранами, и
          её ранний маунт добавил бы лишний запрос рядом с LCP. Поведение то
          же, что и раньше — до #1475 `high` в useProgressiveLoad вообще
          ничем не отличался от `normal`. */}
      <DeferredSection
        marginTop={sectionGap('weekends')}
        minHeight={sectionHeight('feed', 500, 540)}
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
        minHeight={sectionHeight('feed', 500, 540)}
        container={{}}
        fallback={<SectionSkeleton />}
        priority="low"
      >
        <HomeNewRoutesSection enabled={isFocused} />
      </DeferredSection>

      <DeferredSection marginTop={sectionGap('sections')} minHeight={320} fallback={<SectionSkeleton />} priority="low">
        <HomeInspirationSections />
      </DeferredSection>

      <DeferredSection
        marginTop={sectionGap('faq')}
        minHeight={360}
        fallback={<FaqFallback colors={colors} isMobile={isMobile} padH={padH} padV={padV} />}
        priority="low"
      >
        <HomeFAQSection />
      </DeferredSection>

      <DeferredSection marginTop={sectionGap('sections')} minHeight={240} fallback={null} priority="low">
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
    quickActions: { marginTop: isMobile ? 16 : 20 },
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
