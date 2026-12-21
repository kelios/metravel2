import { memo, type ComponentType, type ReactNode } from 'react'

import { GameProvider } from '@/components/gameKit/GameProvider'
import { gameText, type GameNamespace } from '@/components/gameKit/gameText'
import { ADVENT_REVEAL_FROST } from '@/constants/adventVisuals'
import AdventCelebration from '../AdventCelebration'
import { useAdventPaper } from '../useAdventPaper'
import AdventTitleMedal from './AdventTitleMedal'

// Только в адвенте и только после входа итог сообщает о зачёте дверцы.
const creditedGameText = {
  ...gameText,
  'game.bracket.done': 'adventStatic:game.bracket.done',
  'game.estimate.done': 'adventStatic:game.estimate.done',
  'game.memory.done': 'adventStatic:game.memory.done',
  'game.oddone.done': 'adventStatic:game.oddone.done',
  'game.order.done': 'adventStatic:game.order.done',
  'game.reveal.done': 'adventStatic:game.reveal.done',
  'game.scratch.done': 'adventStatic:game.scratch.done',
  'game.story.done': 'adventStatic:game.story.done',
  'game.thisorthat.done': 'adventStatic:game.selfcheck.done',
  'game.truefalse.done': 'adventStatic:game.truefalse.done',
} as const satisfies GameNamespace

type Rewards = { xp?: number; guest?: boolean }
type FrameProps = Rewards & { children: ReactNode; renderShare?: (fortune: string) => ReactNode }

export function AdventGameFrame({ children, xp, guest, renderShare }: FrameProps) {
  const paper = useAdventPaper()
  return (
    <GameProvider
      paper={paper}
      cover={ADVENT_REVEAL_FROST}
      namespace={guest ? gameText : creditedGameText}
      prefix="advent"
      Medal={AdventTitleMedal}
      renderResult={({ text, testID, fortune }) => (
        <>
          <AdventCelebration testID={testID} text={text} xp={xp} />
          {fortune !== undefined && renderShare?.(fortune)}
        </>
      )}
    >
      {children}
    </GameProvider>
  )
}

export function withAdventFrame<P extends object>(Engine: ComponentType<P>) {
  return memo(function AdventTask(props: P & Rewards) {
    return (
      <AdventGameFrame xp={props.xp} guest={props.guest}>
        <Engine {...props} />
      </AdventGameFrame>
    )
  })
}
