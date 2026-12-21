import GameEngine from '@/components/gameKit/GameEngine'
import { GameProvider, type GameTurn } from '@/components/gameKit/GameProvider'
import { gameText, type GameNamespace } from '@/components/gameKit/gameText'
import { Body } from '@/components/ui/Typography'
import { useThemedColors } from '@/hooks/useTheme'
import type { MiniGameEdition } from './gameQuestionData'

const miniText: GameNamespace = {
  ...gameText,
  'game.reveal.lead': 'gamesStatic:miniRevealLead',
  'game.reveal.tileA11y': 'gamesStatic:miniTile',
  'game.reveal.miss': 'gamesStatic:miniMiss',
  'game.reveal.stars': 'gamesStatic:miniStars',
  'game.estimate.lead': 'gamesStatic:miniEstimateLead',
  'game.estimate.done': 'gamesStatic:miniStars',
}
const noLink = () => undefined
const noMedal = () => null

export default function MiniGameEngine({ game, seed, turn, onComplete }: {
  game: MiniGameEdition; seed: string; turn: GameTurn; onComplete: () => void
}) {
  const colors = useThemedColors()
  return (
    <GameProvider namespace={miniText} prefix="mini" Medal={noMedal} turn={turn}
      paper={{ paper: colors.surface, tag: colors.primarySoft, ink: colors.text, inkMuted: colors.textMuted,
        gold: colors.primaryText, edge: colors.border, success: colors.successDark }}
      cover={{ tile: colors.backgroundSecondary, icon: colors.primaryText, edge: colors.border }}
      renderResult={({ text }) => turn.host ? null : <Body aria-live="polite">{text}</Body>}>
      <GameEngine game={game} seed={seed} onOpenLink={noLink} onComplete={onComplete} />
    </GameProvider>
  )
}
