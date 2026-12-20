import { useMemo, type ReactNode } from 'react'

import ActivitySlotSection, { type ActivitySlotQuest } from '@/components/games/slot/ActivitySlotSection'
import { ARTICLE_SLOT_PANEL_ID, type ArticleSlotSource } from '@/components/games/slot/articleSlotSource'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import type { Travel } from '@/types/types'
import { trackQuestCardClicked } from '@/utils/growthFunnelAnalytics'
import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'
import { resolveTravelAuthoredLocale } from '../travelAuthoredLocale'
import type { TravelQuestTeaser } from './travelQuestTeaser'
import { travelQuestTeaserLabel } from './TravelQuestTeaserLink'

/** Источник клика по квесту из блока «В дорогу»; у верхней строки — `travel_detail_top`. */
export const TRAVEL_IN_TRIP_QUEST_SOURCE = 'travel_detail_in_trip'

const ARTICLE_SCROLL_OWNER = '[data-testid="travel-details-scroll"]'

const PANEL_WAIT_ATTEMPTS = 20
const PANEL_WAIT_MS = 100

/**
 * Прокрутка к панели «В дорогу» под текстом: под липкую шапку, фокус уходит на панель.
 * Рамка панели приходит отложенным чанком виджетов статьи — нажатие в первые мгновения
 * после открытия её дожидается.
 */
export function scrollToInTripPanel(attempt = 0): void {
  const panel = document.getElementById(ARTICLE_SLOT_PANEL_ID)
  if (!panel) {
    if (attempt < PANEL_WAIT_ATTEMPTS) setTimeout(() => scrollToInTripPanel(attempt + 1), PANEL_WAIT_MS)
    return
  }
  const owner = panel.closest<HTMLElement>(ARTICLE_SCROLL_OWNER)
  if (owner) {
    const top = panel.getBoundingClientRect().top - owner.getBoundingClientRect().top
    // RN Web shadows the host's scrollTo with its { y, animated } API.
    owner.scrollTop = Math.max(0, owner.scrollTop + top - resolveSectionScrollOffset(owner))
  } else {
    panel.scrollIntoView({ block: 'start' })
  }
  panel.focus({ preventScroll: true })
}

/**
 * #4275: содержимое панели «В дорогу» статьи — раскраска, задания маршрута, игры каталога
 * и квест города одной строкой. Игровой чанк: его грузит рамка `TravelInTripPanel`,
 * когда страница уже знает, что занятия есть.
 */
export default function TravelInTripBody({ travel, source, teaser, reserve, onUnavailable }: {
  travel: Travel
  source: ArticleSlotSource
  /** Подбор квестов города из серверного загрузчика статьи. */
  teaser: TravelQuestTeaser | null
  /** Резерв высоты на время чтения занятий. */
  reserve: ReactNode
  onUnavailable: () => void
}) {
  const localeRevision = useLocaleRevision()
  const contextId = travel.id ?? travel.slug
  const quest = useMemo<ActivitySlotQuest | null>(() => {
    void localeRevision
    return teaser ? {
      label: travelQuestTeaserLabel(teaser),
      href: teaser.href,
      onPress: () => trackQuestCardClicked({
        source: TRAVEL_IN_TRIP_QUEST_SOURCE,
        questId: teaser.questId,
        cityId: teaser.cityId,
        contextId,
      }),
    } : null
  }, [teaser, contextId, localeRevision])
  const context = useMemo(() => ({
    kind: 'travel' as const,
    source,
    points: travel.travelAddress,
    // Статья без объявленного языка написана на языке интерфейса автора — русском; для
    // отбора занятий важно лишь совпадение с языком самих занятий.
    pageLocale: resolveTravelAuthoredLocale(travel) ?? (travel.content_locale == null ? 'ru' : null),
  }), [source, travel])

  return <ActivitySlotSection context={context} quest={quest} reserve={reserve} onUnavailable={onUnavailable} />
}
