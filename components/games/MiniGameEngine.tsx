import GameEngine from '@/components/gameKit/GameEngine'
import { GameProvider, type GameTurn, type GameSnapshot } from '@/components/gameKit/GameProvider'
import { gameText, type GameNamespace } from '@/components/gameKit/gameText'
import { Body } from '@/components/ui/Typography'
import { useMemo } from 'react'
import { miniMemoryOrder,type MiniMemorySeed } from './miniMemoryShuffle'
import { useTranslation } from '@/i18n/LocaleProvider'
import { formatInteger } from '@/i18n/format'
import { miniMemoryPhotoDescription } from './miniMemoryPhotoDescription'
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

export default function MiniGameEngine({ game, seed, turn, snapshot, childMode, memorySeed, onComplete }: {
  game: MiniGameEdition; seed: string; turn: GameTurn; snapshot: GameSnapshot; childMode?: boolean; memorySeed?:MiniMemorySeed|null; onComplete: () => void
}) {
  const colors = useThemedColors()
  const { t } = useTranslation()
  const memoryLayout=useMemo(()=>game.kind==='memory'&&memorySeed?miniMemoryOrder(game.pairs.length*2,memorySeed):undefined,[game,memorySeed])
  return (
    <GameProvider namespace={miniText} prefix="mini" Medal={noMedal} turn={turn} snapshot={snapshot} memoryVisualPairs={childMode} memoryLayout={memoryLayout}
      memoryCardLabel={({position,matched,faceUp,isPhoto,pair}) => {
        const number = formatInteger(position)
        if (!faceUp) return t('gamesStatic:miniMemoryClosed', {number})
        if (matched) return t('gamesStatic:miniMemoryMatched', {number,label:pair.label})
        return t(isPhoto ? 'gamesStatic:miniMemoryPhoto' : 'gamesStatic:miniMemoryName', {
          number, label:isPhoto ? t(miniMemoryPhotoDescription(pair.image)) : pair.label,
        })
      }}
      paper={{ paper: colors.surface, tag: colors.primarySoft, ink: colors.text, inkMuted: colors.textMuted,
        gold: colors.primaryText, edge: colors.border, success: colors.successDark }}
      cover={{ tile: colors.backgroundSecondary, icon: colors.primaryText, edge: colors.border }}
      renderResult={({ text }) => turn.host ? null : <Body aria-live="polite">{text}</Body>}>
      {childMode && <Body>{t('gamesStatic:miniMemoryKidsLead')}</Body>}
      <GameEngine game={game} seed={seed} onOpenLink={noLink} onComplete={onComplete} />
    </GameProvider>
  )
}
