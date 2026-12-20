import { memo } from 'react'
import type { Href } from 'expo-router'

import {
  ARTICLE_SLOT_PANEL_ID, articleSlotLineWords, articleSlotSource, type SlotLineWord,
} from '@/components/games/slot/articleSlotSource'
import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable'
import { formatList, translate as i18nT } from '@/i18n'
import type { Travel } from '@/types/types'
import { buildTravelPathFromTravel } from '@/utils/routePaths'
import TravelQuestTeaserLine, { useTravelQuestTeaser } from './TravelQuestTeaserLine.web'
import TravelTeaserLinkRow from './TravelTeaserLinkRow'

const WORD_KEYS: Record<SlotLineWord, string> = {
  coloring: 'gamesStatic:slotWordColoring',
  'route-tasks': 'gamesStatic:slotWordRouteTasks',
  games: 'gamesStatic:slotWordGames',
  quest: 'gamesStatic:slotWordQuest',
}

/**
 * Строка — ссылка-якорь на панель под текстом. Саму прокрутку (под липкую шапку, с
 * переносом фокуса) делает отложенный чанк панели: он грузится, как только статья
 * открылась, и первому экрану статьи остаётся одна строка. Клик с модификатором
 * (новая вкладка) остаётся браузеру.
 */
function scrollToPanel(event: LinkPressEvent): void {
  if (!shouldHandleLinkClick(event)) return
  event.preventDefault()
  void Promise.resolve(import('@/components/games/slot/gamesEmbedModules')).then(embeds => embeds.scrollToInTripPanel(), () => undefined)
}

/**
 * #4275: строка-вход «В дорогу» в начале статьи. Одна строка на квест города и на
 * занятия статьи: третья строка над текстом не появляется, квест стоит в панели
 * отдельным элементом. Есть ли у статьи занятия, известно без запроса
 * (`articleSlotSource`), поэтому строка есть уже в серверном HTML и не сдвигает текст
 * (#2772). У статьи без занятий остаётся прежняя строка квестов.
 *
 * `unavailable` — панель загрузилась и показать ей нечего (сбой чтения, тихий режим):
 * строка-вход вела бы в пустоту, вместо неё возвращается строка квестов.
 */
function TravelInTripLine({ travel, unavailable = false }: { travel: Travel; unavailable?: boolean }) {
  const teaser = useTravelQuestTeaser()
  const source = articleSlotSource(travel)

  if (!source || unavailable) return <TravelQuestTeaserLine travel={travel} />

  const label = i18nT('gamesStatic:slotLine', {
    list: formatList(articleSlotLineWords(source, teaser !== null).map(word => i18nT(WORD_KEYS[word]))),
  })

  return (
    <TravelTeaserLinkRow
      href={`${buildTravelPathFromTravel(travel) ?? ''}#${ARTICLE_SLOT_PANEL_ID}` as Href}
      label={label}
      icon="edit-3"
      onPress={scrollToPanel}
      testID="travel-in-trip-line"
      rowTestID="travel-in-trip-line-row"
    />
  )
}

export default memo(TravelInTripLine)
