import { translate as i18nT } from '@/i18n'
import { formatDistance } from '@/utils/distanceCalculator'
import { formatTravelTime } from '@/utils/travelTime'

import type { QuestLegInfo } from './questStepDistance'

/** «1,0 км · примерно 12 мин пешком» — расстояние и время через i18n-форматтеры. */
export const legSummaryText = (leg: QuestLegInfo): string => {
  const params = { value1: formatDistance(leg.km), value2: formatTravelTime(leg.walkMinutes) }
  return leg.mode === 'bike'
    ? i18nT('quests:components.quests.questWizardStepCard.legSummaryBike', params)
    : i18nT('quests:components.quests.questWizardStepCard.legSummaryFoot', params)
}
