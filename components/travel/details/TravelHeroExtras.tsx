import React, { useCallback } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'

import type { TravelSectionLink } from '@/components/travel/sectionLinks'
import type { Travel } from '@/types/types'
import OfflineSaveControl from '@/components/offline/OfflineSaveControl'
import { getTravelRouteWaypoints, hasTravelRouteForNavigation } from '@/utils/travelNavigatorLinks'
import QuickFacts from '@/components/travel/QuickFacts'
import TravelStatusButton from '@/components/travel/TravelStatusButton'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useBreakpoints } from '@/hooks/useResponsive'
import { loadTravelOfflineAdapter } from '@/services/offline/loadTravelOfflineAdapter'

import { useTravelDetailsHeroStyles } from './TravelDetailsHeroStyles'
import TravelHeroQuickJumps from './TravelHeroQuickJumps'
import { TRAVEL_QUICK_JUMPS_WEB_PROPS } from './travelFirstScreenLayout'
import TravelRouteActions from './TravelRouteActions'
import { useTravelHeroExtrasModel } from './hooks/useTravelHeroExtrasModel'
import { translate as i18nT } from '@/i18n'
import { buildTravelPath } from '@/utils/travelSeo'

// The web action shares the existing deferred extras entry. Platform
// resolution chooses the no-op native implementation, not browser code.
export { default as TravelHeroSinglePhotoLink } from './PhotoSingleLink'


type FactsProps = {
  travel: Travel
  isMobile: boolean
  onQuickJump: (key: string) => void
  onInitialDictionaryReady?: () => void
}
type JumpsProps = {
  isMobile: boolean
  sectionLinks: TravelSectionLink[]
  onQuickJump: (key: string) => void
  activeKey?: string
  suppressQuickJumps?: boolean
}

function useActualHeroMobile(parentIsMobile: boolean) {
  // Use the measured width when the deferred web extras replace their SSR shell.
  const webBreakpoints = useBreakpoints({ clientOnly: true })
  return Platform.OS === 'web' && webBreakpoints.width > 0
    ? webBreakpoints.isMobile
    : parentIsMobile
}

function FactsContent({ travel, isMobile, onQuickJump, onInitialDictionaryReady }: FactsProps) {
  const styles = useTravelDetailsHeroStyles()
  const router = useRouter()
  const chooseNavigatorPoint = useCallback(() => onQuickJump('points'), [onQuickJump])
  // Категории точек путешествия (Озеро/Река/Скала…) — это таксономия «Что посмотреть»
  // (categoryTravelAddress), как в фильтре карты, а не активити-категории путешествия.
  const handleCategoryPress = useCallback((category: string) => {
    router.push({ pathname: '/travelsby', params: { categoryTravelAddress: category } })
  }, [router])
  // Офлайн-копия — такое же действие уровня страницы, как «Добавить в план», поэтому
  // живёт с ним в одном ряду под галереей, а не отдельной плашкой над всей страницей.
  const handleSaveOffline = useCallback(
    async (includePhotos: boolean) => {
      // #1552: тяжёлый адаптер нужен только после явного действия читателя.
      const { saveTravelOffline } = await loadTravelOfflineAdapter()
      return saveTravelOffline(travel, { pinned: true, includePhotos })
    },
    [travel],
  )

  return (
    <View
      testID="travel-details-quick-facts"
      role="group"
      aria-label={i18nT('travel:components.travel.details.TravelHeroExtras.kratkie_fakty_e2e737ad')}
      style={[
        styles.sectionContainer,
        styles.contentStable,
        styles.quickFactsContainer,
        Platform.OS !== 'web' && !isMobile && actionStyles.summaryDesktop,
      ]}
    >
      <QuickFacts travel={travel} onCategoryPress={handleCategoryPress} filterCategoriesById={Platform.OS === 'web'} onInitialDictionaryReady={onInitialDictionaryReady} />
      {/* Факты — одна строка, действия — отдельный ряд одной высоты: на
          широком web чипы по 36 px, на мобильном web и на любом native
          (планшет тоже) — тач-таргет, как у OfflineSaveControl и
          TravelRouteActions (`!isWeb || isMobile`). */}
      <View style={actionStyles.row}>
        <TravelStatusButton
          travelId={travel.id}
          travelTitle={travel.name}
          travelUrl={buildTravelPath(travel) ?? ''}
          travelImageUrl={travel.travel_image_thumb_url}
          travelCountry={travel.countryName}
          travelYear={travel.year}
          travelMonthName={travel.monthName}
          size={Platform.OS === 'web' && !isMobile ? 'sm' : 'md'}
          style={[actionStyles.status, isMobile && actionStyles.statusMobile]}
        />
        {travel.id ? (
          <OfflineSaveControl
            type="travel"
            sourceId={travel.id}
            onSave={handleSaveOffline}
            webTravelGpxAvailable={Platform.OS === 'web' &&
              hasTravelRouteForNavigation(getTravelRouteWaypoints(travel.travelAddress))}
            compact={isMobile}
            webIsMobile={Platform.OS === 'web' ? isMobile : undefined}
            style={[actionStyles.offline, isMobile && actionStyles.offlineMobile]}
          />
        ) : null}
        {/* #2902: навигатор и GPX — тот же уровень действий; без ≥2 точек не рисуются. */}
        <TravelRouteActions travel={travel} isMobile={isMobile} onChoosePoint={chooseNavigatorPoint} style={actionStyles.routeActions} />
      </View>
    </View>
  )
}

function JumpsContent({ isMobile, sectionLinks, onQuickJump, activeKey, suppressQuickJumps }: JumpsProps) {
  const styles = useTravelDetailsHeroStyles()
  const { quickJumpLinks, showQuickJumps } = useTravelHeroExtrasModel(sectionLinks)
  if (suppressQuickJumps || !showQuickJumps || !quickJumpLinks.length) return null
  return (
    <View
      style={[
        styles.sectionContainer,
        styles.contentStable,
        styles.quickJumpWrapper,
        isMobile && styles.quickJumpStickyMobile,
      ]}
      {...(Platform.OS === 'web' ? TRAVEL_QUICK_JUMPS_WEB_PROPS : null)}
    >
      <TravelHeroQuickJumps
        links={quickJumpLinks}
        isMobile={isMobile}
        onQuickJump={onQuickJump}
        activeKey={activeKey}
      />
    </View>
  )
}

// Separate lazy named exports from the same existing web chunk allow the
// facts/actions to be measured without enclosing the sticky navigation.
export function TravelHeroFacts(props: FactsProps) {
  const isMobile = useActualHeroMobile(props.isMobile)
  return <FactsContent {...props} isMobile={isMobile} />
}

export function TravelHeroJumps(props: JumpsProps) {
  const isMobile = useActualHeroMobile(props.isMobile)
  return <JumpsContent {...props} isMobile={isMobile} />
}

export function TravelHeroExtras(props: FactsProps & JumpsProps) {
  const isMobile = useActualHeroMobile(props.isMobile)
  return <>
    <FactsContent {...props} isMobile={isMobile} />
    <JumpsContent {...props} isMobile={isMobile} />
  </>
}

const actionStyles = StyleSheet.create({
  // Web применяет общий отступ чипов и SSR-каркаса в travelFirstScreenLayout.
  // Здесь оставляем прежний отступ для широкого native.
  summaryDesktop: {
    marginBottom: DESIGN_TOKENS.spacing.md,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.xs,
  },
  status: {
    flexBasis: 'auto',
    flexShrink: 1,
    minWidth: 0,
  },
  statusMobile: {
    flexGrow: 1,
  },
  offline: {
    alignSelf: 'center',
    marginBottom: 0,
  },
  routeActions: {
    flexShrink: 0,
  },
  offlineMobile: {
    // Иконка сохраняет тач-таргет и не сжимается, когда статус занимает остаток.
    flexShrink: 0,
  },
})

export default React.memo(TravelHeroExtras)
