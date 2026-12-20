import { memo, useMemo } from 'react'

import LazyActivitySlot from '@/components/games/slot/LazyActivitySlot'
import { slotTarget } from '@/components/games/slot/slotPlacement'
import { useQuestContentLocale } from '@/hooks/useQuestContentLocale'

/**
 * #4278: игры по квесту на его интро («Пока едете к старту») и финале («Продолжить день»).
 * Контекст `quest` бэкенд расширяет до города и страны квеста; показ — только при точном или
 * городском совпадении. Место показа выбирает `questSlotPlacement`: во время прохождения
 * блока нет. Язык квеста — язык поверхности: текстовые занятия на нём остаются в блоке.
 */
function QuestGamesSlot({ questId, placement }: { questId: string | undefined; placement: 'quest_page' | 'quest_finale' }) {
  const pageLocale = useQuestContentLocale()
  const target = useMemo(() => slotTarget('quest', questId), [questId])
  return <LazyActivitySlot target={target} placement={placement} variant="panel" pageLocale={pageLocale} />
}

export default memo(QuestGamesSlot)
