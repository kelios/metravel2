import { lazy, memo, Suspense, useMemo } from 'react'
import { View } from 'react-native'

import {
  ARTICLE_SLOT_PANEL_ID, articleSlotSource, type ArticleSlotSource,
} from '@/components/games/slot/articleSlotSource'
import ErrorBoundary from '@/components/ui/ErrorBoundary'
import type { Travel } from '@/types/types'
import { useTravelQuestTeaser } from './TravelQuestTeaserLine.web'

// Игровой чанк — общий модуль встроек игр (`gamesEmbedModules`), а не свой файл.
const TravelInTripBody = lazy(() => Promise.resolve(import('@/components/games/slot/gamesEmbedModules'))
  .then(m => ({ default: m.TravelInTripBody })))

/** Столько элементов показывает блок — то же число, что `ACTIVITY_SLOT_MAX` правил (сверяет тест). */
export const IN_TRIP_MAX_ROWS = 3
/**
 * Высота одного элемента в резерве (#4410): строка-ссылка с плиткой 48 px — 64–80 px, строка
 * заданий маршрута на телефоне с кнопкой под текстом — 120 px; в среднем с зазором ~96 px.
 */
const RESERVED_ROW_HEIGHT = 96
/**
 * Заголовок, подзаголовок, ссылка в каталог, поля и внешние отступы панели. Замер 20.12.2026,
 * статья 201 (раскраска + задания маршрута): панель 389 px на 390 и 306 px на 1440.
 */
const RESERVED_CHROME_HEIGHT = 196

/**
 * Высота, которую рамка держит под блок до ответа: блоки ниже не прыгают, когда занятия
 * загрузились. Правила блока сюда не подключаются: они живут в игровом чанке, а рамка —
 * в общем чанке отложенных виджетов статьи.
 */
export function inTripReservedHeight(source: ArticleSlotSource, withQuest: boolean): number {
  const rows = Math.min(IN_TRIP_MAX_ROWS, (source.firstRelease.length || source.catalogCount) + (withQuest ? 1 : 0))
  return RESERVED_CHROME_HEIGHT + rows * RESERVED_ROW_HEIGHT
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

  const reserve = <View style={{ minHeight: inTripReservedHeight(source, teaser !== null) }} />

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
