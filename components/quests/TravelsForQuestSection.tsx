import React, { useMemo } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useRouter, type Href } from 'expo-router'

import QuestEditorialText, { renderQuestEditorialText } from './QuestEditorialText'
import UnifiedTravelCard from '@/components/ui/UnifiedTravelCard'
import { useProgressiveLoad, type ProgressiveLoadConfig } from '@/hooks/useProgressiveLoading'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { useTravelsForQuest } from '@/hooks/useTravelsForQuest'
import type { TravelLocationQuery } from '@/utils/travelForLocation'
import { resolveTravelCityName } from '@/utils/travelDisplayLocation'
import { translate as i18nT } from '@/i18n'
import { buildTravelPath, buildTravelPathFromTravel } from '@/utils/routePaths'


const MAX_TRAVELS = 4
// The existing near-location endpoint measures from a single coordinate: the
// first actual quest stop. Keep the web detail block local and say so in its copy;
// a country, title match or an unverified semantic neighbour is not evidence.
const MAX_QUEST_START_DISTANCE_KM = 3

// Web detail only. The near-location body is ~300 KB and the cards sit below
// the first screen, inside the quest scroller. No timer: a fallback would
// download it for every open. City hub (`nearQuestStart` false) stays eager.
// Native loads at once. Registry: docs/RULES.md, web loading policy.
const NEAR_QUEST_LOAD_CONFIG: ProgressiveLoadConfig = {
  priority: 'low',
  threshold: 0,
  disableFallbackOnWeb: true,
}

type Props = {
  cityName?: string | null
  countryName?: string | null
  countryCode?: string | null
  /** Координаты точек квеста для матчинга travel по близости. */
  coords?: Array<{ lat: number; lng: number }>
  /** The public web quest detail may only show articles near its first stop. */
  nearQuestStart?: boolean
  /**
   * Статья, у которой на странице уже есть свой вход: на хабе города — статья-маршрут
   * из выбора квеста (`utils/questCityRouteArticles.js`). Раздел её не повторяет,
   * как серверный HTML (`scripts/lib/questWebProjection.js`), #3524.
   */
  excludeTravelId?: number | null
}

/**
 * Блок «Путешествия по этому городу» на странице квеста — обратная
 * перелинковка квест → travel-статьи того же города/рядом.
 */
export function TravelsForQuestSection({ cityName, countryName, countryCode, coords, nearQuestStart = false, excludeTravelId = null }: Props) {
  const router = useRouter()
  const colors = useThemedColors()
  // Узкая раскладка включается только ПОСЛЕ гидратации. До неё `useResponsive`
  // отдаёт SSR-снимок {0,0}, а нулевая ширина проходит проверку `isMobile`, —
  // на десктопе первый кадр рисовал бы карточки во всю ширину ряда и следующий
  // кадр возвращал их к потолку 320 (тот самый «нулевой» кадр из #1282). При
  // тёплом кэше `useTravelsForQuest` карточки на этом кадре уже есть, так что
  // скачок видимый. На native `isHydrated` истинен сразу, поведение прежнее.
  const { isHydrated, isMobile } = useResponsive()
  const isNarrowLayout = isHydrated && isMobile
  const styles = useMemo(() => createStyles(colors, isNarrowLayout), [colors, isNarrowLayout])

  const query = useMemo<TravelLocationQuery>(() => {
    if (!nearQuestStart) return { cityName, countryName, countryCode, coords }
    const first = coords?.[0]
    const hasFirst = first && Number.isFinite(first.lat) && Number.isFinite(first.lng)
      && Math.abs(first.lat) <= 90 && Math.abs(first.lng) <= 180 && (first.lat !== 0 || first.lng !== 0)
    // Coordinate-only ranking: city/country scores can outrank actual nearby travel addresses.
    return { coords: hasFirst ? [first] : [] }
  }, [cityName, countryName, countryCode, coords, nearQuestStart])
  const hasScope = !nearQuestStart || Boolean(query.coords?.length)
  const { shouldLoad: sectionVisible, setElementRef } = useProgressiveLoad({
    ...NEAR_QUEST_LOAD_CONFIG,
    enabled: nearQuestStart && hasScope,
  })
  const travelsReady = !nearQuestStart || sectionVisible
  const { matches: found, loading } = useTravelsForQuest(query, {
    // One bounded response. Allow a small buffer before applying the 3 km/unique filters.
    limit: (nearQuestStart ? MAX_TRAVELS * 2 : MAX_TRAVELS) + (excludeTravelId == null ? 0 : 1),
    enabled: hasScope && travelsReady,
    authoritativeOnly: nearQuestStart,
  })
  const matches = useMemo(() => {
    if (!hasScope || !travelsReady) return []
    const seen = new Set<number>()
    return found.filter(({ travel, distanceKm }) => {
      const id = Number(travel.id)
      if (id === excludeTravelId) return false
      if (!nearQuestStart) return true
      if (!Number.isFinite(id) || seen.has(id) || !Number.isFinite(distanceKm)
        || distanceKm < 0 || distanceKm > MAX_QUEST_START_DISTANCE_KM) return false
      seen.add(id)
      return true
    }).slice(0, MAX_TRAVELS)
  }, [hasScope, travelsReady, found, excludeTravelId, nearQuestStart])

  if (!matches.length) {
    // 1px, not 0: the observer never fires on a target with no area, and there is no timer.
    if (nearQuestStart && hasScope && (!sectionVisible || loading)) {
      return <View ref={setElementRef} style={styles.anchor} testID="quest-travels-anchor" />
    }
    return null
  }

  const heading = nearQuestStart
    ? i18nT('aiPicksStatic:similar.questTitle')
    : cityName
      ? i18nT('quests:components.quests.TravelsForQuestSection.puteshestviya_value1_0b7c9157', { value1: cityName })
      : i18nT('quests:components.quests.TravelsForQuestSection.puteshestviya_po_etomu_gorodu_53e4e897')
  const subtitle = nearQuestStart
    ? i18nT('quests:components.quests.TravelsForQuestSection.nearQuestStart')
    : i18nT('quests:components.quests.TravelsForQuestSection.istorii_i_marshruty_avtorov_po_etim_mestam_8d58fef3')

  return (
    <View
      style={styles.section}
      accessibilityLabel={heading}
      accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
    >
      <QuestEditorialText
        countryCode={countryCode ?? undefined}
        style={styles.title}
        accessibilityRole={Platform.OS === 'web' ? ('heading' as any) : undefined}
        aria-level={2 as any}
      >
        {heading}
      </QuestEditorialText>
      <Text style={styles.subtitle}>{subtitle}</Text>

      <View style={styles.grid}>
        {matches.map(({ travel }) => {
          const countries =
            travel.countryName?.split(',').map((c) => c.trim()).filter(Boolean) ?? []
          // `cityName` — подпись первой точки маршрута, а не город: в metaText
          // с numberOfLines={1} она приходит обрезанным адресом, поэтому
          // адресоподобное значение уступает место списку стран.
          const metaText =
            resolveTravelCityName(travel.cityName) ||
            (countries.length ? countries.join(', ') : null)
          return (
            <View
              key={String(travel.id)}
              style={styles.cardWrapper}
              testID={`quest-travel-card-slot-${travel.id}`}
            >
              <UnifiedTravelCard
                testID={`quest-travel-card-${travel.id}`}
                title={travel.name}
                renderText={renderQuestEditorialText}
                imageUrl={travel.travel_image_thumb_url}
                metaText={metaText}
                onPress={() => {
                  const path = buildTravelPathFromTravel(travel, { encode: false })
                  if (path) router.push(path as Href)
                }}
                // #3500: `<a href>` у слоя карточки вместо `<div role="link">`, который краулер
                // превращал в `<страница>/null`. Только slug: прямой заход на `/travels/<id>` — 404 (#1512).
                webHref={buildTravelPath(travel.slug) ?? undefined}
                imageHeight={170}
                mediaFit="contain"
                mediaProps={{
                  blurBackground: true,
                  allowCriticalWebBlur: true,
                  // #1221: без `optimizeWeb: false` карточка просит ступень под свой
                  // слот. С ним `travel_image_thumb_url` уходил голым, и ownership-роут
                  // отдавал мастер с `no-store` вместо `immutable`-производной.
                }}
                style={styles.card}
              />
            </View>
          )
        })}
      </View>
    </View>
  )
}

function createStyles(colors: ThemedColors, isNarrowLayout: boolean) {
  return StyleSheet.create({
    section: {
      marginTop: 24,
      gap: 4,
    },
    anchor: {
      width: '100%',
      height: 1,
    },
    title: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.text,
    },
    subtitle: {
      fontSize: 13,
      color: colors.textMuted,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: 12,
      gap: 12,
    },
    cardWrapper: {
      flexGrow: 1,
      flexBasis: 220,
      minWidth: 200,
      // Потолок ширины нужен многоколоночной сетке на десктопе. На телефоне в
      // ряду всегда одна карточка, и потолок 320 оставлял её прижатой влево, а
      // справа — полосу пустоты (отзыв TestFlight 1.0.5 (8) «Блок смещен
      // визуально»). На узкой раскладке карточка занимает ряд целиком.
      maxWidth: isNarrowLayout ? undefined : 320,
    },
    card: {
      backgroundColor: colors.surface,
      // Web keeps equal-height cards via CSS %; on native Yoga can't resolve a
      // percent height inside a wrap-row within an unbounded ScrollView — it
      // inflates the box into a huge empty surface block. Row `align-items:
      // stretch` already equalises heights on native, so omit the percent there.
      ...Platform.select({ web: { height: '100%' as const } }),
    },
  })
}

export default React.memo(TravelsForQuestSection)
