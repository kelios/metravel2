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

/**
 * Резерв по видам строк и ширине (#4410). Служебная часть — поля, рамка, заголовок и ссылка
 * «Все игры в дорогу»; подпись состава («Раскраска и квест») — ещё одна строка, когда видов
 * больше одного. Строки с зазором 12 px: строка-ссылка (раскраска, игра каталога, квест) и
 * строка заданий маршрута — на телефоне её кнопка уходит под текст. Замер прода 20.12.2026
 * (статьи 133, 200, 201; 390, 768 и 1440 px): строка-ссылка 80–82 px на телефоне и 64 px с
 * 768, строка заданий 120 и 48 px, заголовок 21 и 25–26 px. Значения живут в
 * `app/global.css` (`[data-in-trip-reserve]`, сверяет тест): ширину знает CSS, поэтому
 * серверная разметка и гидратация совпадают.
 */
export const IN_TRIP_RESERVE = {
  phone: { chrome: 143, summary: 22, link: 93, tasks: 132, print: 24 },
  wide: { chrome: 148, summary: 22, link: 76, tasks: 60, print: 24 },
} as const
/** С этой ширины действует `IN_TRIP_RESERVE.wide`. */
export const IN_TRIP_RESERVE_WIDE_MIN = 768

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
 * Высота, которую рамка держит под блок до ответа: блоки ниже не прыгают, когда занятия
 * загрузились. Правила блока сюда не подключаются: они живут в игровом чанке, а рамка —
 * в общем чанке отложенных виджетов статьи. На странице её задаёт CSS по `data-in-trip-reserve`.
 */
export function inTripReservedHeight(source: ArticleSlotSource, withQuest: boolean, tier: keyof typeof IN_TRIP_RESERVE = 'phone'): number {
  const { chrome, summary, link, tasks, print } = IN_TRIP_RESERVE[tier]
  const layout = inTripReserveLayout(source, withQuest)
  return chrome + (layout.summary ? summary : 0) + layout.links * link + layout.tasks * tasks + (layout.print ? print : 0)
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
