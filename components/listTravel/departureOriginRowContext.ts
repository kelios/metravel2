import { createContext } from 'react'

export type DepartureOriginRow = {
  /** Город выбран, и ширины хватает: рядом с ним стоит подпись «Расстояния от:». */
  labelled: boolean
  /**
   * Редактор города открыт: ряд отдаёт ему всю строку, иначе ширина редактора
   * менялась бы с числом подсказок, и быстрые фильтры прыгали бы по мере ввода.
   */
  onEditingChange: (open: boolean) => void
}

/** Ряд управления каталогом (`CatalogControlsRow`). Вне ряда (главная, карта) контекста нет. */
export const DepartureOriginRowContext = createContext<DepartureOriginRow | null>(null)
