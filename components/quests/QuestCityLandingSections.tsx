import React, { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  QuestLandingCityLinks,
  QuestLandingSection,
  useQuestLandingSectionStyles,
} from '@/components/quests/QuestLandingLayout'
import { useTranslation } from '@/i18n/LocaleProvider'
import { formatInteger } from '@/i18n/format'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { pluralizePoints, pluralizeQuest } from '@/screens/tabs/questsShared'
import { formatDistance } from '@/utils/distanceCalculator'
import { formatTravelTime } from '@/utils/travelTime'
import { questCityTransportText } from '@/utils/questCityPicker'
import QuestEditorialText from './QuestEditorialText'
import LazyActivitySlot from '@/components/games/slot/LazyActivitySlot'
import { slotTarget } from '@/components/games/slot/slotPlacement'
import type { QuestMeta } from '@/utils/questAdapters'
import type {
  NearbyQuestCityLandingGroup,
  QuestCityLandingGroup,
} from '@/utils/questCityAlias'
import type { QuestCityWalkModel, QuestCityWalkRoute } from '@/utils/questCityWalk'
import { questPoiPriceKind } from '@/utils/questPoiPrice'

type Props = {
  city: QuestCityLandingGroup<QuestMeta>
  nearbyCities: NearbyQuestCityLandingGroup<QuestMeta>[]
  /** Заметки о местах города; `null`, пока бандлы квестов не загружены. */
  walk: QuestCityWalkModel | null
  /** Канонический id города каталога: контекст рельса игр (#4278). */
  cityId?: string | null
}

const DIFFICULTY_KEYS: Record<string, string> = {
  easy: 'quests:app.tabs.quests.city.index.routeDifficultyEasy',
  medium: 'quests:app.tabs.quests.city.index.routeDifficultyMedium',
  hard: 'quests:app.tabs.quests.city.index.routeDifficultyHard',
}

/**
 * Copy owned by the city page below the catalog grid (#2654).
 *
 * Only what the cards do not already say: place notes from the quests (#1569),
 * how each route is laid out, and links to nearby quest cities. The static
 * generator mirrors exactly these sections, so the crawler reads what a person
 * sees after hydration; template filler («самостоятельная прогулка», «как
 * спланировать») is gone from both.
 */
export default function QuestCityLandingSections({ city, nearbyCities, walk, cityId = null }: Props) {
  const colors = useThemedColors()
  const { t } = useTranslation()
  const styles = useQuestLandingSectionStyles(colors)
  const placeStyles = useMemo(() => createPlaceStyles(colors), [colors])
  const cityName = city.cityName || city.segment

  // Тот же состав фраз, что печатает SSG (`buildQuestCityRoutesHtml`):
  // страница до гидратации и после обязана читаться одинаково.
  const routeParagraphs = useMemo(() => {
    const describeRoute = (route: QuestCityWalkRoute): string => {
      const difficultyKey = DIFFICULTY_KEYS[route.difficulty]
      const summary = [
        route.pointCount > 0 ? pluralizePoints(route.pointCount) : '',
        route.durationMin > 0
          ? t('quests:app.tabs.quests.city.index.routeDuration', {
              value1: formatTravelTime(route.durationMin),
            })
          : '',
        difficultyKey
          ? t('quests:app.tabs.quests.city.index.routeDifficulty', { value1: t(difficultyKey) })
          : '',
      ].filter(Boolean)

      return [
        route.title && summary.length > 0
          ? t('quests:app.tabs.quests.city.index.routeSummary', {
              value1: route.title,
              value2: summary.join(', '),
            })
          : '',
        questCityTransportText(route.questId, t, true),
        route.optionalCount > 0
          ? t('quests:app.tabs.quests.city.index.routeOptional', {
              value1: pluralizePoints(route.optionalCount),
            })
          : '',
        route.startLocation && route.finishLocation
          ? t('quests:app.tabs.quests.city.index.routeEnds', {
              value1: route.startLocation,
              value2: route.finishLocation,
            })
          : '',
        route.museumCount > 0
          ? t('quests:app.tabs.quests.city.index.routeMuseums', {
              value1: formatInteger(route.museumCount),
            })
          : '',
        route.petFriendly ? t('quests:app.tabs.quests.city.index.routePet') : '',
      ]
        .filter(Boolean)
        .join(' ')
    }

    return (walk?.routes ?? [])
      .map((route) => ({ questId: route.questId, text: describeRoute(route) }))
      .filter((paragraph) => paragraph.text.length > 0)
  }, [walk, t])

  const walkPlaces = walk?.places ?? []
  const gamesTarget = useMemo(() => slotTarget('city', cityId), [cityId])

  return (
    <>
      {/* #4278: рельс «Ещё в этом городе: игры и раскраски» сразу после списка квестов.
          Только при занятиях города; викторина страны одна блока не даёт (макет, 3.2). */}
      <LazyActivitySlot target={gamesTarget} placement="city_landing" variant="rail" />
      {walkPlaces.length > 0 ? (
        <QuestLandingSection
          styles={styles}
          colors={colors}
          testID="quest-city-walk"
          icon="camera"
          title={t('quests:app.tabs.quests.city.index.walkTitle', { value1: cityName })}
        >
          <QuestEditorialText style={styles.body}>{t('quests:app.tabs.quests.city.index.walkLead')}</QuestEditorialText>
          {walkPlaces.map((place) => (
            <View key={`${place.questId}-${place.pointIndex}`} style={placeStyles.place}>
              <QuestEditorialText
                accessibilityRole="header"
                {...({ 'aria-level': 3 } as Record<string, unknown>)}
                style={placeStyles.placeTitle}
              >
                {place.location ? `${place.title} — ${place.location}` : place.title}
              </QuestEditorialText>
              {place.sentences.length > 0 && (
                <QuestEditorialText style={styles.body}>{place.sentences.join(' ')}</QuestEditorialText>
              )}
              {place.openingHours ? (
                <QuestEditorialText style={styles.note}>
                  {t('quests:app.tabs.quests.city.index.walkOpeningHours', {
                    value1: place.openingHours,
                  })}
                </QuestEditorialText>
              ) : null}
              {place.ticketPrice ? (
                <QuestEditorialText style={styles.note}>
                  {t(
                    questPoiPriceKind(place) === 'ticket'
                      ? 'quests:app.tabs.quests.city.index.walkTicket'
                      : 'quests:app.tabs.quests.city.index.walkPrice',
                    { value1: place.ticketPrice },
                  )}
                </QuestEditorialText>
              ) : null}
            </View>
          ))}
        </QuestLandingSection>
      ) : null}

      {routeParagraphs.length > 0 ? (
        <QuestLandingSection
          styles={styles}
          colors={colors}
          testID="quest-city-routes"
          icon="list"
          title={t('quests:app.tabs.quests.city.index.routesStructureTitle')}
        >
          {routeParagraphs.map((paragraph) => (
            <QuestEditorialText key={paragraph.questId} style={styles.body}>
              {paragraph.text}
            </QuestEditorialText>
          ))}
        </QuestLandingSection>
      ) : null}

      {nearbyCities.length > 0 ? (
        <QuestLandingSection
          styles={styles}
          colors={colors}
          testID="quest-city-nearby"
          icon="navigation"
          title={t('quests:app.tabs.quests.city.index.nearbyTitle')}
        >
          <QuestEditorialText style={styles.body}>
            {t('quests:app.tabs.quests.city.index.nearbyLead', { value1: cityName })}
          </QuestEditorialText>
          <QuestLandingCityLinks
            styles={styles}
            colors={colors}
            links={nearbyCities.map((nearby) => ({
              key: nearby.segment,
              href: `/quests/${nearby.segment}`,
              a11yLabel: t('quests:app.tabs.quests.city.index.nearbyA11y', {
                value1: nearby.cityName || nearby.segment,
                value2: formatDistance(nearby.distanceKm),
              }),
              name: nearby.cityName || nearby.segment,
              meta: <>{pluralizeQuest(nearby.quests.length)} · {formatDistance(nearby.distanceKm)}</>,
            }))}
          />
        </QuestLandingSection>
      ) : null}
    </>
  )
}

function createPlaceStyles(colors: ThemedColors) {
  return StyleSheet.create({
    place: {
      gap: 4,
      marginTop: 4,
    },
    placeTitle: {
      fontSize: 15,
      lineHeight: 22,
      fontWeight: '700',
      color: colors.text,
    },
  })
}
