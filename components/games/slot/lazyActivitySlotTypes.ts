import type { ReactNode } from 'react'
import type { ActivitySlotBodyVariant } from './ActivitySlotBody'
import type { ActivitySlotPlacement, SlotTarget } from './slotPlacement'

export type LazyActivitySlotProps = {
  /** `null` — у поверхности нет контекста, который примет бэкенд: блока и запроса нет. */
  target: SlotTarget | null
  placement: ActivitySlotPlacement
  variant: ActivitySlotBodyVariant
  pageLocale?: string | null
  /**
   * Высота, которую рамка держит до ответа. По умолчанию 0: блоки стоят ниже первого экрана
   * или в конце карточки, и пустой резерв при «показать нечего» сдвинул бы больше, чем блок.
   */
  reserveHeight?: number
  pendingFallback?: ReactNode
  unavailableFallback?: ReactNode
  testID?: string
}
