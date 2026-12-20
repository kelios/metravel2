import { useMemo, type ReactNode } from 'react'

import ActivitySlotLine from './ActivitySlotLine'
import ActivitySlotSection from './ActivitySlotSection'
import type { ActivitySlotPlacement, SlotTarget } from './slotPlacement'
import type { ActivitySlotContext } from './useSlotActivities'

/** Вид блока вне статьи: панель (квест), рельс (город квестов) или линия с листом (место). */
export type ActivitySlotBodyVariant = 'panel' | 'rail' | 'line' | 'sheet'

export type ActivitySlotBodyProps = {
  target: SlotTarget
  placement: ActivitySlotPlacement
  variant: ActivitySlotBodyVariant
  /** Язык содержания поверхности (квеста). */
  pageLocale?: string | null
  reserve?: ReactNode
  onUnavailable: () => void
}

/**
 * Игровой чанк блока занятий для квеста, города квестов и карточки места (#4278, #4281):
 * единственная цель ленивого импорта рамки `LazyActivitySlot`, поэтому все три поверхности
 * делят один файл сборки и не тянут API игр в свои чанки.
 */
export default function ActivitySlotBody({ target, placement, variant, pageLocale = null, reserve, onUnavailable }: ActivitySlotBodyProps) {
  const context = useMemo<ActivitySlotContext>(() => ({ kind: 'target', target, pageLocale }), [target, pageLocale])
  if (variant === 'line') return <ActivitySlotLine context={context} placement={placement} onUnavailable={onUnavailable} />
  return (
    <ActivitySlotSection
      context={context}
      placement={placement}
      variant={variant}
      reserve={reserve}
      onUnavailable={onUnavailable}
    />
  )
}
