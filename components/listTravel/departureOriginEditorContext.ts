import { createContext } from 'react'

/**
 * Ряд управления каталогом (`CatalogControlsRow`) узнаёт, что редактор
 * «Расстояния от» открыт, и отдаёт ему всю строку: иначе ширина редактора
 * менялась бы с числом подсказок, и быстрые фильтры прыгали бы на его строку
 * и обратно по мере ввода. Вне ряда (главная, карта) контекста нет.
 */
export const DepartureOriginEditorContext = createContext<((open: boolean) => void) | null>(null)
