import Feather from '@expo/vector-icons/Feather'
import { useQuery } from '@tanstack/react-query'
import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { queryKeys } from '@/api/queryKeys'
import { fetchTravel } from '@/api/travelDetailsQueries'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { buildTravelPath, buildTravelPathFromTravel } from '@/utils/routePaths'
import GameIntro from './GameIntro'
import TravelRouteTasks from './TravelRouteTasks'
import type { GameActivity } from './gameActivity'
import { useGamesMediaManifest } from './gamesMedia'

const { radii, spacing } = DESIGN_TOKENS

/** Статья маршрута, к которой привязаны задания: id для точек и slug для ссылки. */
export function routeTaskTravel(activity: Pick<GameActivity, 'bindings'>): { id: number; slug: string | null } | null {
  const binding = activity.bindings?.find(item => item.targetType === 'travel' && /^\d+$/.test(item.targetId))
  return binding ? { id: Number(binding.targetId), slug: binding.travelSlug } : null
}

/**
 * Задания по маршруту на своей странице (#4272): остановки статьи (`TravelRouteTasks`, отметки —
 * в сторе на устройстве) в рамке страницы под её заголовком и ссылка на статью маршрута.
 * `TravelRouteTasks` берёт выпуск заданий только из манифеста: занятие, которое есть лишь в
 * каталоге, получает понятное состояние со ссылкой на статью, а не пустой экран.
 * Модуль ленивый: код статьи не попадает в чанк остальных занятий.
 */
export default function GameRouteTasksPage({ activity }: { activity: GameActivity }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const travel = routeTaskTravel(activity)
  const travelId = travel?.id ?? 0
  const manifest = useGamesMediaManifest()
  const published = manifest.data?.routeTasks.some(edition => edition.travelId === travelId) ?? false
  const article = useQuery({
    queryKey: queryKeys.travel(travelId),
    queryFn: ({ signal }) => fetchTravel(travelId, { signal }),
    enabled: published,
  })
  // Адрес статьи — по slug: `/travels/<id>` статьи не открывает. Нет slug в привязке — берём из статьи.
  const articlePath = travel?.slug ? buildTravelPath(travel.slug) : buildTravelPathFromTravel(article.data)
  const unavailable = !travel || manifest.isError || (manifest.data !== undefined && !published)

  return (
    <View style={styles.page}>
      <GameIntro activity={activity}>
        {articlePath && (
          <LinkPressable href={articlePath as Href} style={styles.link}>
            <Body variant="strong" color={colors.primaryText}>{t('gamesStatic:routeArticle')}</Body>
            <Feather name="arrow-right" size={18} color={colors.primaryText} aria-hidden />
          </LinkPressable>
        )}
      </GameIntro>
      {unavailable ? (
        <View style={styles.unavailable} testID="game-route-unavailable">
          <Body>{t('gamesStatic:activityRouteUnavailable')}</Body>
          <LinkPressable href="/games" style={styles.link}>
            <Body variant="strong" color={colors.primaryText}>{t('gamesStatic:allGames')}</Body>
          </LinkPressable>
        </View>
      ) : (
        <View style={[styles.frame, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Heading level={2}>{t('gamesStatic:activityRouteStopsTitle')}</Heading>
          {article.data ? <TravelRouteTasks travelId={travelId} points={article.data.travelAddress} articleHref={articlePath} />
            : article.isError ? <Body accessibilityRole="alert">{t('gamesStatic:walkLoadError')}</Body>
              : <Body aria-live="polite">{t('gamesStatic:walkLoading')}</Body>}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg },
  frame: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: radii.lg },
  unavailable: { gap: spacing.sm, alignItems: 'flex-start' },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: 44 },
})
