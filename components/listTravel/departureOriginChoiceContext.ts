import { createContext } from 'react'

/**
 * #3918: что каталог делает после явного выбора города «Расстояния от».
 * Публичный каталог выбирает расстояние только без явной сортировки и
 * снимает его при очистке города. Вне каталога меняется только город.
 */
export const DepartureOriginChoiceContext = createContext<((action: 'choose' | 'clear') => void) | null>(null)
