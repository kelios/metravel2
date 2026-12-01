import React, { Suspense, useEffect, useMemo } from 'react'
import { Dimensions, Platform, View } from 'react-native'
import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router'

import QuestCountryLandingSections from '@/components/quests/QuestCountryLandingSections'
import QuestPublicPageFrame from '@/components/quests/QuestPublicPageFrame'
import { toCountrySelectionId } from '@/utils/questCatalogSelection'
import { QuestPageColumns } from '@/components/quests/QuestPageColumns'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import {
  getQuestLandingRouteParam,
  QUEST_LANDING_DESCRIPTION_META_TARGETS,
  QuestLandingGrid,
  QuestLandingHeader,
  QuestLandingLoading,
  QuestLandingScroll,
  QuestLandingSectionTitle,
  renderQuestLandingStructuredData,
  useQuestLandingHeadMeta,
  useQuestLandingNotFoundRedirect,
  useQuestLandingSsgFallbackCleanup,
} from '@/components/quests/QuestLandingLayout'
import type { QuestLandingMetaTarget } from '@/components/quests/QuestLandingLayout'
import { useDockReservePx } from '@/components/layout/bottomChromeInset'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { useQuestReturnVisit } from '@/hooks/useQuestReturnVisit'
import { useQuestsList } from '@/hooks/useQuestsApi'
import { useBreakpoints } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { useLocale, useTranslation } from '@/i18n/LocaleProvider'
import { getStyles } from '@/screens/tabs/QuestsScreen.styles'
import { pluralizeQuest } from '@/screens/tabs/questsShared'
import { resolveQuestCatalogAddressState } from '@/utils/questAddressState'
import { buildQuestCountryLandingGroups, questCountryHubIndexVerdict } from '@/utils/questCountryLanding'

import { buildBrandedSeoTitle } from '@/utils/questSeo'
import { buildCanonicalUrl, buildOgImageUrl, QUESTS_OG_IMAGE_PATH } from '@/utils/seo'
import { shellRouteMetadata } from '@/utils/seoRoutes/routeMetadata'

const COUNTRY_HEADER_BLOCK_STYLE = { gap: 8, width: '100%', maxWidth: 840 } as const
// Экран неизвестного адреса (#2896) — отдельный ленивый чанк, не вес маршрута страны
// (ROUTE-BUNDLE-001): нужен только на неизвестном alias.
const QuestNotFoundScreen = React.lazy(() => import('@/components/quests/QuestNotFoundScreen'))
// Ошибка загрузки каталога (#2914) — тоже отдельный ленивый чанк.
const QuestLandingLoadError = React.lazy(() => import('@/components/quests/QuestLandingLoadError'))

type Props = {
  /** SSR-loader ответил «нет такого адреса» на клиентский запрос данных (#2896). */
  notFound?: boolean
}

export default function QuestsByCountryScreen({ notFound: loaderNotFound = false }: Props) {
  useQuestReturnVisit()

  const params = useLocalSearchParams<{ country?: string | string[] }>()
  const countryParam = getQuestLandingRouteParam(params.country).trim().toLowerCase()
  const navigation = useNavigation()
  const isFocused = useIsFocused()
  const colors = useThemedColors()
  const { locale } = useLocale()
  const { t } = useTranslation()
  const { quests, loading, failed, refetch, refetching } = useQuestsList({ trackRefetching: true })

  const countryGroups = useMemo(
    () => buildQuestCountryLandingGroups(quests, { locale }),
    [locale, quests],
  )
  const country = useMemo(
    () => countryGroups.find((candidate) => candidate.countryAlias === countryParam) ?? null,
    [countryGroups, countryParam],
  )
  const countryQuests = useMemo(() => country?.quests ?? [], [country])

  // Лендинг страны — только web; native уходит в каталог. Неизвестный alias на
  // web — терминальный экран «не найдено», а не редирект и не пустота (#2896).
  useQuestLandingNotFoundRedirect(Platform.OS !== 'web')
  // Маркер loader'а лишь не ждёт каталога; страну, которую каталог разрешил, он не накрывает.
  // Упавший каталог — ошибка с повтором, а не «не найдено» (#2914); сбой фонового
  // обновления при данных в кеше каталог не отнимает.
  // Сами состояния сводит общий контракт адреса квеста (#3227).
  const addressState = resolveQuestCatalogAddressState(
    Boolean(country), loading, failed && quests.length === 0, loaderNotFound,
  )
  const notFound = Platform.OS === 'web' && addressState === 'not_found'
  const loadError = Platform.OS === 'web' && addressState === 'error'

  useEffect(() => {
    if (country?.countryName) navigation.setOptions({ title: country.countryName })
  }, [country?.countryName, navigation])

  const { width: bpWidth, isMobile } = useBreakpoints()
  const height = Platform.OS === 'web' ? 0 : Dimensions.get('window').height
  const dockPx = useDockReservePx()
  const s = useMemo(() => getStyles(colors, bpWidth, height, dockPx), [bpWidth, colors, height, dockPx])
  const countryName = country?.countryName || countryParam
  const canonical = buildCanonicalUrl(`/quests/country/${country?.countryAlias || countryParam}`)
  // Счётчик и заголовок страны нужны мете, разметке и шапке: считаем один раз (#3551).
  const questCountLabel = pluralizeQuest(countryQuests.length)
  const pageTitle = t('quests:app.tabs.quests.country.index.title', { value1: countryName })
  const seoTitle = useMemo(
    () => buildBrandedSeoTitle(t('quests:app.tabs.quests.country.index.seoTitle', {
      value1: countryName,
    })),
    [countryName, t],
  )
  const seoDescription = useMemo(
    () => t('quests:app.tabs.quests.country.index.metaDescription', {
      value1: countryName,
      value2: questCountLabel,
      value3: country?.cities.length ?? 0,
    }),
    [country?.cities.length, countryName, questCountLabel, t],
  )
  const managedMetaTargets = useMemo<QuestLandingMetaTarget[]>(() => [
    ...QUEST_LANDING_DESCRIPTION_META_TARGETS.map((target) => ({ ...target, content: seoDescription })),
    {
      selector: 'meta[property="og:url"]',
      attributes: { property: 'og:url' },
      content: canonical,
    },
  ], [canonical, seoDescription])
  useQuestLandingHeadMeta(Boolean(country) && isFocused && Platform.OS === 'web', managedMetaTargets)
  // Статический блок страны из SSG (`section[data-ssg-quest-country]`) — сосед #root,
  // гидратация его не снимает; стиль `rnw-styles-ready` лишь прячет его, и в DOM
  // оставался второй, скрытый H1. Снимаем, когда экран страны нарисован (#2087).
  useQuestLandingSsgFallbackCleanup(!loading && Boolean(country) && isFocused && Platform.OS === 'web', 'country')

  const structuredData = useMemo(() => {
    if (!country || countryQuests.length === 0) return null
    return renderQuestLandingStructuredData({
      quests: countryQuests,
      name: pageTitle,
      crumbName: countryName,
      catalogCrumbName: t('quests:screens.tabs.QuestsSeoIntroFaq.eyebrow'),
      canonical,
      keyPrefix: 'quests-country',
    })
  }, [canonical, country, countryName, countryQuests, pageTitle, t])

  if (notFound) {
    return (
      <Suspense fallback={<QuestLandingLoading styles={s} colors={colors} />}>
        <QuestNotFoundScreen kind="country" segment={countryParam} quests={quests} styles={s} />
      </Suspense>
    )
  }

  if (loadError) {
    return (
      <Suspense fallback={<QuestLandingLoading styles={s} colors={colors} />}>
        <QuestLandingLoadError styles={s} onRetry={refetch} retrying={refetching} />
      </Suspense>
    )
  }

  if (loading || !country || Platform.OS !== 'web') {
    return <QuestLandingLoading styles={s} colors={colors} />
  }

  return (
    <QuestPublicPageFrame selectedCityId={toCountrySelectionId(country.countryCode)}>
    <QuestLandingScroll styles={s} isMobile={isMobile}>
      <QuestPageColumns>
      <View style={{ gap: DESIGN_TOKENS.spacing.md, minWidth: 0 }}>
      {isFocused ? (
        <InstantSEO
          headKey={`quests-country-${country.countryAlias}`}
          title={seoTitle}
          description={seoDescription}
          canonical={canonical}
          ogType="website"
          robots={questCountryHubIndexVerdict(country).indexable ? 'index, follow' : 'noindex, follow'}
          image={buildOgImageUrl(QUESTS_OG_IMAGE_PATH)}
          additionalTags={structuredData}
        />
      ) : null}

      <QuestLandingHeader
        colors={colors}
        backLabel={t('quests:app.tabs.quests.country.index.back')}
        eyebrowIcon="globe"
        eyebrow={t('quests:app.tabs.quests.country.index.eyebrow')}
        title={pageTitle}
        lead={t('quests:app.tabs.quests.country.index.lead', {
          value1: countryName,
          value2: questCountLabel,
        })}
        meta={
          <>
            {questCountLabel} · {t('quests:app.tabs.quests.country.index.cityCount', {
              value1: country.cities.length,
            })}
          </>
        }
        blockStyle={COUNTRY_HEADER_BLOCK_STYLE}
      />

      <QuestCountryLandingSections country={country} />

      <QuestLandingSectionTitle colors={colors}>
        {t('quests:app.tabs.quests.country.index.routesTitle', { value1: countryName })}
      </QuestLandingSectionTitle>
      <QuestLandingGrid
        styles={s}
        quests={countryQuests}
      />
      </View>
      </QuestPageColumns>
    </QuestLandingScroll>
    </QuestPublicPageFrame>
  )
}

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  return shellRouteMetadata()
}
