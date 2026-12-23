import { memo } from 'react'

import type { AdventGame } from '@/types/advent'
import AdventBracketTask from './AdventBracketTask'
import AdventEstimateTask from './AdventEstimateTask'
import AdventFortuneTask from './AdventFortuneTask'
import type { AdventGameShareContext } from './AdventGameShare'
import AdventMatchTask from './AdventMatchTask'
import AdventMemoryTask from './AdventMemoryTask'
import AdventOddOneTask from './AdventOddOneTask'
import AdventOrderTask from './AdventOrderTask'
import AdventPickTask from './AdventPickTask'
import AdventRevealTask from './AdventRevealTask'
import AdventScratchTask from './AdventScratchTask'
import AdventStoryTask from './AdventStoryTask'
import AdventThisOrThatTask from './AdventThisOrThatTask'
import AdventTrueFalseTask from './AdventTrueFalseTask'
import AdventSelfcheckTask from './AdventSelfcheckTask'
import AdventWishlistTask from './AdventWishlistTask'
import AdventYearCardTask from './AdventYearCardTask'
import AdventYearShareTask from './AdventYearShareTask'

type Props = {
  game: AdventGame
  xp?: number
  /** Гость (#3519): итог без «дверца засчитана» — зачёт будет после входа. */
  guest?: boolean
  onComplete: (answers?: readonly number[]) => void
  onOpenLink: (link: string) => void
  /** Год кампании, день дверцы и предпросмотр: зерно гадания и шеринг итога. */
  day: number
  share: AdventGameShareContext
  selfcheckDraftKey?: string
  savedSelfcheckAnswers?: readonly number[]
  alreadyCompleted?: boolean
  storyEndingKey?: string
  yearCardDraftKey?: string
  unfinishedDraftKey?: string
}

/**
 * Единая точка входа игр дверцы (#3487): лист не знает видов игр, он отдаёт
 * `task.game` сюда. Неизвестный вид (новее клиента) — `null`, и лист ведёт
 * задание по `task.type`, как старые сборки.
 */
function AdventGameTask({ game, xp, guest = false, onComplete, onOpenLink, day, share, selfcheckDraftKey, savedSelfcheckAnswers, alreadyCompleted, storyEndingKey, yearCardDraftKey, unfinishedDraftKey }: Props) {
  switch (game.kind) {
    case 'selfcheck':
      return (
        <AdventSelfcheckTask
          key={selfcheckDraftKey ?? (guest ? 'guest' : 'authenticated')}
          game={game}
          xp={xp}
          guest={guest}
          onComplete={onComplete}
          onOpenLink={onOpenLink}
          share={share}
          draftKey={selfcheckDraftKey}
          savedAnswers={savedSelfcheckAnswers}
          alreadyCompleted={alreadyCompleted}
        />
      )
    case 'match':
      return <AdventMatchTask game={game} xp={xp} onComplete={onComplete} />
    case 'pick':
      return <AdventPickTask game={game} xp={xp} onComplete={onComplete} draftKey={unfinishedDraftKey} />
    case 'fortune':
      return <AdventFortuneTask game={game} seed={`${share.year}:${day}`} xp={xp} guest={guest} onComplete={onComplete} share={share} />
    case 'wishlist':
      return <AdventWishlistTask game={game} onOpenLink={onOpenLink} />
    case 'reveal':
      return <AdventRevealTask game={game} xp={xp} guest={guest} onComplete={onComplete} draftKey={unfinishedDraftKey} />
    case 'bracket':
      return <AdventBracketTask game={game} xp={xp} guest={guest} onComplete={onComplete} onOpenLink={onOpenLink} />
    case 'story':
      return <AdventStoryTask key={storyEndingKey} game={game} xp={xp} guest={guest} onComplete={onComplete} endingKey={storyEndingKey} alreadyCompleted={Boolean(storyEndingKey) && alreadyCompleted} />
    case 'truefalse':
      return <AdventTrueFalseTask game={game} xp={xp} guest={guest} onComplete={onComplete} />
    case 'thisorthat':
      return <AdventThisOrThatTask game={game} xp={xp} guest={guest} onComplete={onComplete} onOpenLink={onOpenLink} />
    case 'estimate':
      return <AdventEstimateTask game={game} xp={xp} guest={guest} onComplete={onComplete} />
    case 'order':
      return <AdventOrderTask game={game} xp={xp} guest={guest} onComplete={onComplete} />
    case 'memory':
      return <AdventMemoryTask game={game} xp={xp} guest={guest} onComplete={onComplete} onOpenLink={onOpenLink} />
    case 'oddone':
      return <AdventOddOneTask game={game} xp={xp} guest={guest} onComplete={onComplete} />
    case 'yearcard':
      return <AdventYearCardTask key={yearCardDraftKey} game={game} xp={xp} guest={guest} onComplete={onComplete} onOpenLink={onOpenLink} share={share} draftKey={yearCardDraftKey} alreadyCompleted={alreadyCompleted} />
    case 'yearshare':
      return <AdventYearShareTask xp={xp} onComplete={onComplete} share={share} />
    case 'scratch':
      return <AdventScratchTask game={game} seed={`${share.year}:${day}`} xp={xp} guest={guest} onComplete={onComplete} share={share} />
    default:
      return null
  }
}

export default memo(AdventGameTask)
