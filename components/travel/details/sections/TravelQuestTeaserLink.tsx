import { memo, useCallback } from 'react'
import type { Href } from 'expo-router'

import { translate as i18nT, translatePlural } from '@/i18n'
import { trackQuestCardClicked } from '@/utils/growthFunnelAnalytics'
import TravelTeaserLinkRow from './TravelTeaserLinkRow'
import { TRAVEL_QUEST_TEASER_SOURCE, type TravelQuestTeaser } from './travelQuestTeaser'

/** «<Город>: N бесплатных квестов-прогулок»; без числа, когда точное число квестов города неизвестно. */
export function travelQuestTeaserLabel(teaser: TravelQuestTeaser): string {
  return teaser.exact
    ? translatePlural('travel:components.travel.details.sections.TravelQuestTeaserLine.cityQuestsCount', teaser.count, {
      city: teaser.cityName,
      count: teaser.count,
    })
    : i18nT('travel:components.travel.details.sections.TravelQuestTeaserLine.cityQuests', { city: teaser.cityName })
}

/**
 * #3221: строка-ссылка «<Город>: N бесплатных квестов-прогулок». Вид один на
 * сайте и в приложении; откуда пришёл подбор, решает `TravelQuestTeaserLine`.
 */
function TravelQuestTeaserLink({ teaser, contextId }: { teaser: TravelQuestTeaser; contextId: unknown }) {
  const handlePress = useCallback(() => {
    trackQuestCardClicked({
      source: TRAVEL_QUEST_TEASER_SOURCE,
      questId: teaser.questId,
      cityId: teaser.cityId,
      contextId,
    })
  }, [contextId, teaser])

  const label = travelQuestTeaserLabel(teaser)

  return (
    <TravelTeaserLinkRow
      href={teaser.href as Href}
      label={label}
      icon="compass"
      onPress={handlePress}
      testID="travel-quest-teaser"
      rowTestID="travel-quest-teaser-row"
    />
  )
}

export default memo(TravelQuestTeaserLink)
