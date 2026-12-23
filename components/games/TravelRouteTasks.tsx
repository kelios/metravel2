import Feather from '@expo/vector-icons/Feather'
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { Href } from 'expo-router'
import LinkPressable from '@/components/ui/LinkPressable'
import { formatInteger } from '@/i18n/format'
import { buildGoogleMapsUrl } from '@/components/MapPage/Map/mapLinks'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { selectRouteTaskStatus, useGameProgressStore } from '@/stores/gameProgressStore'
import type { Travel } from '@/types/types'
import { routeTaskProgressKey, type RouteTaskStatus } from '@/utils/games/gameProgressMerge'
import { parseRouteTasks, type RouteTask, type RouteTaskEdition, useGamesMediaManifest, useRouteTasks } from './gamesMedia'
import { gameEditionKey, gameProgressKey, gameSessionId, type GameActivity } from './gameActivity'
import { routeStampReady } from './passport/passport'
import { rememberEntry } from './passport/passportCache'
import { countRouteTaskStops, matchRouteTaskStops, type RouteTaskStop } from './routeTaskStops'
import { useGameProgressOwner } from './useGameProgressOwner'

const { spacing, touchTarget } = DESIGN_TOKENS

function StopTask({ task, lang, travelId, owner, onDone, articleHref }: {
  onDone: () => void
  task: RouteTaskStop; lang: string; travelId: number; owner: string | null; articleHref?: string | null
}) {
  // Отметка читается, когда готов владелец прогресса: SSR и первый рендер статьи видят задание без отметки.
  const status = useGameProgressStore(useMemo(() => selectRouteTaskStatus(owner, travelId, task.id), [owner, travelId, task.id]))
  const updateStatus = (next: RouteTaskStatus) => {
    if (!owner) return
    useGameProgressStore.getState().setRouteTask(owner, travelId, task.id, next)
    if (next === 'done') onDone()
  }
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [open, setOpen] = useState(false)
  const [mapFailed, setMapFailed] = useState(false)
  const mapUrl = task.coordinate ? buildGoogleMapsUrl(task.coordinate) : ''
  const showOnMap = async () => {
    if (!mapUrl) return
    setMapFailed(false)
    try {
      if (!await openExternalUrlInNewTab(mapUrl)) setMapFailed(true)
    } catch { setMapFailed(true) }
  }

  // Строка остановки вместо `<details>`: та же компактная строка с разделителем, название
  // на языке задания (`lang`), раскрытие — кнопкой с `aria-expanded` на web и в приложениях.
  return (
    <View style={[styles.stop, { borderTopColor: colors.border }]}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        onPress={() => setOpen(current => !current)}
        style={styles.stopHeader}
      >
        <Body lang={lang} style={styles.stopName}>{task.stopName}</Body>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} aria-hidden />
      </Pressable>
      {open && <View style={styles.task}>
        <Heading level={4} lang={lang}>{task.title}</Heading>
        <Body lang={lang}>{task.instruction}</Body>
        {mapUrl && task.coordinate ? (
          <View style={styles.location}>
            <Body muted variant="small">{t('gamesStatic:routeTaskCoordinates', { value: task.coordinate })}</Body>
            <Button label={t('gamesStatic:routeTaskMap')}
              accessibilityLabel={t('gamesStatic:routeTaskMapFor', { name: task.stopName })}
              variant="outline" size="sm" onPress={() => void showOnMap()} />
            {mapFailed && <Body accessibilityRole="alert">{t('gamesStatic:routeTaskMapFailed')}</Body>}
          </View>
        ) : (
          <View style={styles.location}>
            <Body muted variant="small">{t('gamesStatic:routeTaskMapUnavailable')}</Body>
            {articleHref && <LinkPressable href={articleHref as Href} style={styles.routeArticle}>
              <Body variant="strong" color={colors.primaryText}>{t('gamesStatic:routeArticle')}</Body>
            </LinkPressable>}
          </View>
        )}
        <ButtonGroup>
          <Button label={t('gamesStatic:skip')} variant={status === 'skipped' ? 'soft' : 'tonal'} disabled={!owner} onPress={() => updateStatus('skipped')} />
          <Button label={t('gamesStatic:routeTaskDone')} variant={status === 'done' ? 'soft' : 'primary'} disabled={!owner} onPress={() => updateStatus('done')} />
        </ButtonGroup>
        <Body muted aria-live="polite">
          {status === 'done' && t('gamesStatic:routeTaskDoneStatus')}
          {status === 'skipped' && t('gamesStatic:routeTaskSkippedStatus')}
        </Body>
      </View>}
    </View>
  )
}

type RouteTaskProps = {
  points: Travel['travelAddress']
  note: boolean
  articleHref?: string | null
}

function TaskStops({ edition, points, note, data, articleHref }: RouteTaskProps & {
  edition: Pick<RouteTaskEdition, 'id' | 'travelId' | 'title' | 'dataUrl'> & { locale: string }
  data: RouteTask[]
}) {
  const { t } = useTranslation()
  const owner = useGameProgressOwner()
  const stops = useMemo(() => matchRouteTaskStops(data, points), [data, points])
  const marks = useGameProgressStore(state => owner ? state.byOwner[owner]?.routeTasks : undefined)
  const counts = owner ? countRouteTaskStops(stops, edition.travelId, marks) : null

  const checkCompletion = () => {
    if (!owner) return
    const store = useGameProgressStore.getState()
    const { travelId, id, title, dataUrl } = edition
    const keys = data.map(task => routeTaskProgressKey(travelId, task.id))
    if (!routeStampReady(keys, store.byOwner[owner].routeTasks)) return
    const key = gameProgressKey({ kind: 'route-tasks', id, legacyId: id })
    rememberEntry(key, { places: [{ key: 'travel:' + travelId, label: title }], stops: keys })
    store.completeGame(owner, key, dataUrl, null, new Date().toISOString())
  }

  if (!stops.length) return <Body>{t('gamesStatic:routeTasksUnavailable')}</Body>
  return (
    <>
      {note && <Body muted>{t('gamesStatic:routeTasksNote')}</Body>}
      {counts ? (
        <View style={styles.summary} accessibilityLiveRegion="polite" aria-live="polite" aria-atomic testID="route-task-summary">
          <Body variant="strong">{t('gamesStatic:routeTaskSummaryDone', {value: formatInteger(counts.done)})}</Body>
          <Body variant="strong">{t('gamesStatic:routeTaskSummarySkipped', {value: formatInteger(counts.skipped)})}</Body>
          <Body variant="strong">{t('gamesStatic:routeTaskSummaryRemaining', {value: formatInteger(counts.remaining)})}</Body>
        </View>
      ) : <Body muted aria-live="polite">{t('gamesStatic:routeTaskSummaryLoading')}</Body>}
      {stops.length < data.length && <Body muted>{t('gamesStatic:routeTaskStopsMissing')}</Body>}
      {stops.map(task => <StopTask key={task.id} task={task} lang={edition.locale} travelId={edition.travelId} owner={owner} onDone={checkCompletion} articleHref={articleHref} />)}
    </>
  )
}

function PublishedRouteTasks({ edition, points, note, articleHref }: RouteTaskProps & { edition: RouteTaskEdition }) {
  const { t } = useTranslation()
  const { data, isPending, isError, isFetching, refetch } = useRouteTasks(edition)

  // Задания раскрываются под своей строкой блока «В дорогу» (#4275): заголовок и рамку
  // даёт строка, второй заголовок «Задания по маршруту» повторил бы её.
  return (
    <View style={styles.section} testID="travel-route-tasks">
      {isPending && <Body aria-live="polite">{t('gamesStatic:walkLoading')}</Body>}
      {!data && isError && (
        <View style={styles.error}>
          <Body accessibilityRole="alert">{t('gamesStatic:walkLoadError')}</Body>
          <Button
            label={t('gamesStatic:retry')}
            variant="soft"
            size="sm"
            loading={isFetching}
            onPress={() => { void refetch() }}
          />
        </View>
      )}
      {data && <TaskStops edition={edition} points={points} note={note} data={data} articleHref={articleHref} />}
    </View>
  )
}

/**
 * `note` — подсказка «Открывайте остановки в любом порядке» над списком. Строка блока
 * «В дорогу» уже показывает её подписью и передаёт `note={false}`.
 */
export default function TravelRouteTasks({ travelId, points, note = true, saved, articleHref }: {
  travelId: number
  points: Travel['travelAddress']
  note?: boolean
  saved?: GameActivity
  articleHref?: string | null
}) {
  const { t } = useTranslation()
  const { data } = useGamesMediaManifest({ enabled: !saved })
  if (saved) {
    const edition = {
      id: gameSessionId(saved), travelId, title: saved.title, locale: saved.contentLocale,
      dataUrl: saved.payloadUrl ?? gameEditionKey(saved),
    }
    let tasks: RouteTask[]
    try {
      tasks = parseRouteTasks(saved.payload, edition)
    } catch {
      return <Body>{t('offline:gamesNeedNetwork')}</Body>
    }
    return (
      <View style={styles.section} testID="travel-route-tasks">
        <TaskStops edition={edition} points={points} note={note} data={tasks} articleHref={articleHref} />
      </View>
    )
  }
  const edition = data?.routeTasks.find(item => item.travelId === travelId)
  return edition
    ? <PublishedRouteTasks key={`${edition.travelId}:${edition.dataUrl}`} edition={edition} points={points} note={note} articleHref={articleHref} />
    : null
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  location: { gap: spacing.xs, alignItems: 'flex-start' },
  routeArticle: { minHeight: touchTarget.minHeight, justifyContent: 'center' },
  stop: { borderTopWidth: 1 },
  stopHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touchTarget.minHeight, paddingVertical: spacing.sm },
  stopName: { flex: 1 },
  task: { gap: spacing.sm, paddingBottom: spacing.sm },
  error: { alignItems: 'flex-start', gap: spacing.sm },
})
