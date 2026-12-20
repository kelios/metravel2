import { lazy, memo, Suspense, useMemo } from 'react'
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
 * Резерв по ширине (#4410): служебная часть панели (заголовок, подзаголовок, ссылка в каталог,
 * поля) и высота строки. На телефоне строка-ссылка с плиткой 48 px — 64–80 px, а строка
 * заданий маршрута с кнопкой под текстом — 120 px; с 768 px кнопка встаёт в ряд, строки
 * 48–64 px. Замер 20.12.2026, статья 201 (раскраска + задания маршрута): панель 389 px на
 * 390 и 306 px на 1440. Значения живут в `app/global.css` (`[data-in-trip-reserve]`, сверяет
 * тест): ширину знает CSS, поэтому серверная разметка и гидратация совпадают.
 */
export const IN_TRIP_RESERVE = {
  phone: { chrome: 196, row: 96 },
  wide: { chrome: 178, row: 64 },
} as const
/** С этой ширины действует `IN_TRIP_RESERVE.wide`. */
export const IN_TRIP_RESERVE_WIDE_MIN = 768

/** Сколько строк держит резерв: занятия статьи и квест, не больше лимита блока. */
export function inTripReservedRows(source: ArticleSlotSource, withQuest: boolean): number {
  return Math.min(IN_TRIP_MAX_ROWS, (source.firstRelease.length || source.catalogCount) + (withQuest ? 1 : 0))
}

/**
 * Высота, которую рамка держит под блок до ответа: блоки ниже не прыгают, когда занятия
 * загрузились. Правила блока сюда не подключаются: они живут в игровом чанке, а рамка —
 * в общем чанке отложенных виджетов статьи. На странице её задаёт CSS по `data-in-trip-reserve`.
 */
export function inTripReservedHeight(source: ArticleSlotSource, withQuest: boolean, tier: keyof typeof IN_TRIP_RESERVE = 'phone'): number {
  const { chrome, row } = IN_TRIP_RESERVE[tier]
  return chrome + inTripReservedRows(source, withQuest) * row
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
function TravelInTripPanel({ travel, onUnavailable }: { travel: Travel; onUnavailable: () => void }) {
  const teaser = useTravelQuestTeaser()
  const source = useMemo(() => articleSlotSource(travel), [travel])
  if (!source) return null

  // Высоту резерва по ширине задаёт `app/global.css`: строк — в атрибуте, служебная часть и строка — в CSS.
  const reserve = <View testID="travel-in-trip-reserve" {...webDataSetProps({ inTripReserve: String(inTripReservedRows(source, teaser !== null)) })} />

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
