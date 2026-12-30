import { useCallback, useState } from 'react'

/** Потолок рядов вне кадра: у каждой порции свой пул, и без него длинный список копил бы узлы. */
export const WEB_RECYCLE_POOL_ROWS = 24

/**
 * Тип ряда для пула FlashList — порция, с которой ряд пришёл (#5531).
 *
 * Внутри порции ряды переиспользуются как раньше: ячейка меняет `src`, и фото не
 * мигает. Но первый ряд новой порции в чужой узел не попадает. Тот узел стоял за
 * экраном, и его перестановку сразу в кадр браузер засчитывает сдвигом макета.
 *
 * Цена: среднюю высоту FlashList ведёт по типам, и до замера ряды новой порции
 * считаются ниже настоящих. Поэтому следующая страница может запроситься чуть
 * раньше; лишних запросов нет — их число ограничивает `shouldAutoContinueCatalog`.
 */
export function useRowArrivalTypes(rowCount: number) {
  // Границы порций по возрастанию. Список короче прежнего — новая выдача, счёт с начала;
  // более длинная новая выдача лишь продолжит счёт, это безвредно.
  const [ends, setEnds] = useState([rowCount])
  const last = ends[ends.length - 1]
  if (rowCount !== last) setEnds(rowCount > last && last > 0 ? [...ends, rowCount] : [rowCount])
  return useCallback((_row: unknown, index: number) => {
    const portion = ends.findIndex(end => index < end)
    return `portion-${portion < 0 ? ends.length : portion}`
  }, [ends])
}
