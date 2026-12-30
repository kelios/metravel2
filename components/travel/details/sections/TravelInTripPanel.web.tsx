import { lazy, memo, Suspense, useEffect, useMemo } from 'react'
import { View } from 'react-native'

import {
  ARTICLE_SLOT_PANEL_ID, articleSlotSource, type ArticleSlotSource,
} from '@/components/games/slot/articleSlotSource'
import ErrorBoundary from '@/components/ui/ErrorBoundary'
import type { Travel } from '@/types/types'
import { webDataSetProps } from '@/utils/webProps'
import { useTravelQuestTeaser } from './TravelQuestTeaserLine.web'

// Игровой чанк — общий модуль встроек игр (`gamesEmbedModules`), а не свой файл.
const TravelInTripBody = lazy(() => Promise.resolve(import('@/components/games/slot/gamesEmbedModules'))
  .then(m => ({ default: m.TravelInTripBody })))

/** Столько элементов показывает блок — то же число, что `ACTIVITY_SLOT_MAX` правил (сверяет тест). */
export const IN_TRIP_MAX_ROWS = 3

/** Состав резерва: строки-ссылки, строки заданий маршрута и подпись состава. */
export type InTripReserveLayout = { links: number; tasks: number; summary: boolean; print?: true }

/**
 * Какие строки покажет блок — по тем же данным, по которым его состав выбирают правила
 * (`composeSlotEntries`): занятия первого выпуска в порядке манифеста (раскраска первой),
 * занятия каталога сверх них, квест города — место ему гарантировано, лишними отбрасываются
 * занятия. Задания маршрута в своей статье — строка с кнопкой; виды занятий каталога до
 * ответа неизвестны — они считаются строками-ссылками, а подпись состава ставится, если строк
 * больше одной.
 */
export function inTripReserveLayout(source: ArticleSlotSource, withQuest: boolean): InTripReserveLayout {
  const extra = Math.max(0, source.catalogCount - source.firstRelease.length)
  const room = withQuest ? IN_TRIP_MAX_ROWS - 1 : IN_TRIP_MAX_ROWS
  const kinds: (string | null)[] = [...source.firstRelease, ...Array<null>(extra).fill(null)].slice(0, room)
  const tasks = kinds.filter(kind => kind === 'route-tasks').length
  const links = kinds.length - tasks + (withQuest ? 1 : 0)
  const known = new Set(kinds.filter(Boolean))
  if (withQuest) known.add('quest')
  const summary = kinds.includes(null) ? links + tasks > 1 : known.size > 1
  return { links, tasks, summary, ...(kinds.includes('coloring') ? { print: true as const } : {}) }
}

/** Значение `data-in-trip-reserve`: слова, по которым CSS складывает высоту («links-2 tasks-1 summary»). */
export function inTripReserveTokens({ links, tasks, summary, print }: InTripReserveLayout): string {
  return [`links-${links}`, `tasks-${tasks}`, ...(summary ? ['summary'] : []), ...(print ? ['print'] : [])].join(' ')
}

/**
 * #4275: панель «В дорогу» сразу после текста статьи. Рамка — идентификатор, к которому
 * ведёт строка-вход, и резерв высоты, чтобы блоки ниже не прыгали, когда занятия
 * загрузились. Она приходит общим чанком отложенных виджетов статьи
 * (`travelPageDeferredWidgets`): чанк маршрута статьи держит свой потолок, и в нём от
 * блока остаётся одна строка-вход. Содержимое, подбор квеста, запросы и API игр живут в
 * игровом чанке (`TravelInTripBody`).
 *
 * У статьи без занятий панели нет: игровой чанк не грузится и запросов за играми нет
 * (`articleSlotSource`). Если показать нечего или блок упал, страница убирает рамку целиком
 * (`onUnavailable`).
 */
function TravelInTripPanel({ travel, onUnavailable, onHydrated }: { travel: Travel; onUnavailable: () => void; onHydrated?: () => void }) {
  useEffect(() => { onHydrated?.() }, [onHydrated])
  const teaser = useTravelQuestTeaser()
  const source = useMemo(() => articleSlotSource(travel), [travel])
  if (!source) return null

  // Высоту резерва по ширине задаёт `app/global.css`: состав строк — в атрибуте, их высоты — в CSS.
  const reserve = <View testID="travel-in-trip-reserve" {...webDataSetProps({ inTripReserve: inTripReserveTokens(inTripReserveLayout(source, teaser !== null)) })} />

  return (
    <View nativeID={ARTICLE_SLOT_PANEL_ID} testID="travel-in-trip" tabIndex={-1}>
      <ErrorBoundary fallback={<></>} onError={onUnavailable}>
        <Suspense fallback={reserve}>
          <TravelInTripBody travel={travel} source={source} teaser={teaser} reserve={reserve} onUnavailable={onUnavailable} />
        </Suspense>
      </ErrorBoundary>
    </View>
  )
}

export default memo(TravelInTripPanel)
