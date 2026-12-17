import { useEffect, useRef, useState } from 'react'
import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View, type TextInstance, type ViewInstance } from 'react-native'

import { ApiError } from '@/api/client'
import { ResponsiveContainer } from '@/components/layout'
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useHydrationReady } from '@/hooks/useHydrationReady'
import { usePlaceRequest, usePlaceRequests } from '@/hooks/usePlaceRequests'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { formatNumber } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import {
  buildPlaceRequestsHref,
  normalizePlaceContributionSource,
  normalizePlaceRequestId,
  normalizePlaceRequestRegion,
  PLACE_REQUESTS_PATH,
  PLACE_REQUEST_REGIONS,
} from '@/utils/placeRequestCreateIntent'
import { buildCanonicalUrl } from '@/utils/seo'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { recoverWebFocus } from '@/utils/webFocusRecovery'

import PlaceRequestCard from './PlaceRequestCard'

const REGION_LABELS = {
  brest: 'places:contributions.regions.brest',
  vitebsk: 'places:contributions.regions.vitebsk',
  gomel: 'places:contributions.regions.gomel',
  grodno: 'places:contributions.regions.grodno',
  minsk: 'places:contributions.regions.minsk',
  mogilev: 'places:contributions.regions.mogilev',
} as const
const REGIONS = PLACE_REQUEST_REGIONS
const STEPS = [
  'places:contributions.stepPhoto',
  'places:contributions.stepStory',
  'places:contributions.stepPublish',
  'places:contributions.stepInstagram',
] as const

export default function PlaceRequestsScreen() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const router = useRouter()
  const { isMobile, isDesktop } = useResponsive()
  const bottomPadding = useScrollBottomPadding(DESIGN_TOKENS.spacing.xl)
  const searchParams = useLocalSearchParams()
  const hydrationReady = useHydrationReady()
  // The static document has no query parameters. Wait for hydration before
  // selecting a route mode or fetching, so a detail link never loads the list.
  const params = hydrationReady ? searchParams : undefined
  const source = normalizePlaceContributionSource(params?.source)
  const selectedRegion = normalizePlaceRequestRegion(params?.region)
  const requestId = normalizePlaceRequestId(params?.request)
  const isDetail = params?.request !== undefined
  const urlFocusId = !isDetail ? normalizePlaceRequestId(params?.focus) : null
  const collection = usePlaceRequests(hydrationReady && !isDetail)
  const detail = usePlaceRequest(requestId)
  const items = hydrationReady ? collection.data ?? [] : []
  const regions = [...new Set([...REGIONS, ...items.map(({ region }) => region)])]
  const visibleItems = selectedRegion ? items.filter(({ region }) => region === selectedRegion) : items
  const isUnavailable = isDetail && (!requestId || detail.error instanceof ApiError && detail.error.status === 404)
  const currentQuery = isDetail ? detail : collection
  const gridItemWidth = isDesktop ? '32%' : isMobile ? '100%' : '48%'

  // #3699: подробности и подборка — один экран, и при выходе из подробностей
  // кнопка «К подборке мест» исчезает вместе с фокусом. Помним открытое место
  // и, когда подборка снова на экране, возвращаем фокус на его «Подробнее о
  // месте», а если карточки больше нет (другая область, место закрыто) — на
  // заголовок подборки.
  const [returnFocusId, setReturnFocusId] = useState<string | null>(null)
  const consumedUrlFocus = useRef<string | null>(null)
  const scrollUrlFocus = useRef(false)
  if (isDetail && requestId && returnFocusId !== requestId) setReturnFocusId(requestId)
  if (!isDetail && urlFocusId && consumedUrlFocus.current !== urlFocusId) {
    consumedUrlFocus.current = urlFocusId
    scrollUrlFocus.current = true
    if (returnFocusId !== urlFocusId) setReturnFocusId(urlFocusId)
  }
  const returnFocusRef = useRef<ViewInstance>(null)
  const listHeadingRef = useRef<TextInstance>(null)
  const listReady = hydrationReady && !isDetail && !collection.isPending
  useEffect(() => {
    if (!listReady || !returnFocusId) return
    const card = returnFocusRef.current as unknown as (HTMLElement & { scrollIntoView?: (options?: ScrollIntoViewOptions) => void }) | null
    recoverWebFocus(
      card,
      listHeadingRef.current as unknown as HTMLElement | null,
    )
    if (scrollUrlFocus.current) {
      card?.scrollIntoView?.({ block: 'center', inline: 'nearest' })
      scrollUrlFocus.current = false
    }
    setReturnFocusId(null)
  }, [listReady, returnFocusId])

  const getRegionLabel = (value: string) => {
    const region = REGIONS.find((entry) => entry === value)
    return region ? t(REGION_LABELS[region]) : value
  }

  function clearDetail() {
    router.replace(buildPlaceRequestsHref(source, { region: selectedRegion }) as Href)
  }

  const invitationCards = isDetail ? (detail.data ? [detail.data] : []) : visibleItems
  const showError = hydrationReady && !isUnavailable && currentQuery.isError
  const isPending = !hydrationReady || (!isUnavailable && currentQuery.isPending)

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: asBottomDimension(bottomPadding) }}
      testID="place-requests-screen"
    >
      <InstantSEO
        title={t('places:contributions.seoTitle')}
        description={t('places:contributions.seoDescription')}
        canonical={buildCanonicalUrl(PLACE_REQUESTS_PATH)}
      />
      <ResponsiveContainer maxWidth="xl" style={styles.page}>
        <View style={styles.hero} {...SCREEN_CONTENT_FIRST_PROPS}>
          <View style={styles.kicker}>
            <Feather name="heart" color={colors.primaryDark} size={16} />
            <Body variant="small" color={colors.primaryText}>{t('places:contributions.statusOpen')}</Body>
          </View>
          <Heading level={1}>{t('places:contributions.title')}</Heading>
          <Body variant="large" muted>{t('places:contributions.intro')}</Body>
        </View>

        <View style={styles.collection}>
          <Heading
            level={2}
            ref={listHeadingRef}
            {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as object) : null)}
          >
            {t('places:contributions.placesTitle')}
          </Heading>
          {isDetail ? (
            <Button
              label={t('places:contributions.backToRequests')}
              onPress={clearDetail}
              variant="secondary"
              style={styles.backButton}
            />
          ) : (
            <View style={styles.filters}>
              <Chip label={t('places:contributions.allRegions')} selected={!selectedRegion} onPress={() => router.setParams({ region: undefined })} />
              {regions.map((region) => (
                <Chip
                  key={region}
                  label={getRegionLabel(region)}
                  selected={region === selectedRegion}
                  onPress={() => router.setParams({ region })}
                />
              ))}
            </View>
          )}

          {isUnavailable || isPending || showError || !invitationCards.length ? (
            <View
              accessibilityLiveRegion="polite"
              style={[styles.state, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              {isPending ? <ActivityIndicator color={colors.primary} /> : null}
              <Body muted>
                {isUnavailable ? t('places:contributions.unavailable')
                  : isPending ? t('places:contributions.loading')
                    : showError ? t('places:contributions.loadError')
                      : selectedRegion ? t('places:contributions.emptyRegion') : t('places:contributions.empty')}
              </Body>
              {showError ? (
                <Button label={t('places:contributions.retry')} onPress={() => { void currentQuery.refetch() }} />
              ) : !isDetail && !isPending && selectedRegion ? (
                <Button label={t('places:contributions.resetFilter')} onPress={() => router.setParams({ region: undefined })} variant="secondary" />
              ) : null}
            </View>
          ) : isDetail ? (
            <View style={styles.detailSlot}>
              {invitationCards.map((request) => (
                <PlaceRequestCard
                  key={request.id}
                  request={request}
                  regionLabel={getRegionLabel(request.region)}
                  source={source}
                  selectedRegion={selectedRegion}
                  recoverHeadingFocus
                />
              ))}
            </View>
          ) : (
            <View style={styles.grid}>
              {invitationCards.map((request) => (
                <View key={request.id} style={[styles.gridItem, { width: gridItemWidth }]}>
                  <PlaceRequestCard
                    request={request}
                    regionLabel={getRegionLabel(request.region)}
                    source={source}
                    selectedRegion={selectedRegion}
                    readMoreHref={buildPlaceRequestsHref(source, { region: selectedRegion, requestId: request.id })}
                    readMoreRef={request.id === returnFocusId ? returnFocusRef : undefined}
                  />
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={[styles.steps, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Heading level={2}>{t('places:contributions.stepsTitle')}</Heading>
          <View style={styles.stepsGrid}>
            {STEPS.map((step, index) => (
              <View key={step} style={[styles.step, { width: isMobile ? '100%' : '49%' }]}>
                <View style={[styles.stepIndex, { backgroundColor: colors.primarySoft }]}>
                  <Body variant="strong" color={colors.primaryText}>{formatNumber(index + 1)}</Body>
                </View>
                <Body style={styles.stepText}>{t(step)}</Body>
              </View>
            ))}
          </View>
        </View>
      </ResponsiveContainer>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { gap: DESIGN_TOKENS.spacing.xl, paddingBottom: DESIGN_TOKENS.spacing.lg },
  hero: { maxWidth: 760, gap: DESIGN_TOKENS.spacing.sm },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
  collection: { gap: DESIGN_TOKENS.spacing.md },
  backButton: { alignSelf: 'flex-start' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm },
  state: {
    gap: DESIGN_TOKENS.spacing.sm,
    alignItems: 'flex-start',
    padding: DESIGN_TOKENS.spacing.lg,
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.lg,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    columnGap: '2%',
    rowGap: DESIGN_TOKENS.spacing.lg,
  },
  gridItem: { alignSelf: 'stretch' },
  detailSlot: { width: '100%', maxWidth: 760 },
  steps: {
    gap: DESIGN_TOKENS.spacing.md,
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.xl,
    padding: DESIGN_TOKENS.spacing.lg,
  },
  stepsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: '2%',
    rowGap: DESIGN_TOKENS.spacing.md,
  },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: DESIGN_TOKENS.spacing.sm },
  stepIndex: {
    width: 32,
    height: 32,
    borderRadius: DESIGN_TOKENS.radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1 },
})
