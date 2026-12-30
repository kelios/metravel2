import { useCallback, useState } from 'react'
import { Platform } from 'react-native'

import { PLACES_PAGE_SIZE } from './PlacesScreen.helpers'

/**
 * Первая страница и две автоматические, как у каталога маршрутов (#4373). Число
 * повторено, а не импортировано: общий модуль двух каталогов перестраивает чанки.
 * Равенство с `CATALOG_AUTO_PAGE_LIMIT` держит тест хука.
 */
export const PLACES_AUTO_PAGE_LIMIT = 3

type Input = {
  /** Условия выдачи: новая выдача снова догружается сама. */
  listKey: string
  active: boolean
  query: { data?: { pages: readonly unknown[] }; isPlaceholderData: boolean; isFetchingNextPage: boolean; isPaused: boolean }
  shown: number
  total: number
  hasMore: boolean
  failed: boolean
  loadMore: () => void
}

/**
 * Продолжение каталога мест на web без сдвига макета (#5531).
 *
 * Пока страницы догружаются сами, место следующей занимают скелетоны, а под
 * списком ничего нет: карточкам нечего выталкивать. Подвал с кнопкой появляется
 * после бюджета или сбоя и больше не исчезает — нажатая кнопка держит фокус.
 * После догрузки он живёт и без кнопки: итог «показано N из N» принимает фокус (#3687).
 */
export function usePlacesListContinuation({
  listKey, active, query, shown, total, hasMore, failed, loadMore,
}: Input) {
  const [manualKey, setManualKey] = useState<string | null>(null)
  // Без сети запрос стоит на паузе и `failed` не выставляет: вместо скелетонов показывается подвал.
  // Сбой запоминается: фоновое перечитывание снимет `failed`, а кнопка должна остаться.
  if (failed && manualKey !== listKey) setManualKey(listKey)
  const isWeb = Platform.OS === 'web'
  const loadedPages = query.data?.pages.length ?? 0
  const autoContinue = isWeb && hasMore && !failed && !query.isPaused && manualKey !== listKey && loadedPages < PLACES_AUTO_PAGE_LIMIT
  const loadMoreManually = useCallback(() => {
    setManualKey(listKey)
    loadMore()
  }, [listKey, loadMore])
  return {
    autoContinue,
    footer: !autoContinue && (hasMore || (!query.isPlaceholderData && loadedPages > 1))
      ? { shown, total, failed, hasMore, onPress: loadMoreManually } : null,
    grid: {
      pendingCount: isWeb && !query.isPaused && (autoContinue || query.isFetchingNextPage) ? Math.max(0, Math.min(PLACES_PAGE_SIZE, total - shown)) : 0,
      onEndApproach: autoContinue && active ? loadMore : undefined,
    },
  }
}
