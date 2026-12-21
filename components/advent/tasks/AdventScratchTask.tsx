import { memo } from 'react'

import Scratch from '@/components/gameKit/engines/Scratch'
import { useAuth } from '@/context/AuthContext'
import { translate as i18nT } from '@/i18n'
import type { AdventScratchGame } from '@/types/advent'
import AdventGameShare, { type AdventGameShareContext } from './AdventGameShare'
import { AdventGameFrame } from './AdventGameFrame'

type Props = {
  game: AdventScratchGame
  seed: string
  xp?: number
  guest?: boolean
  onComplete: () => void
  share: AdventGameShareContext
}

function AdventScratchTask({ game, seed, xp, guest, onComplete, share }: Props) {
  const { userId } = useAuth((auth) => ({ userId: auth.userId }))
  return (
    <AdventGameFrame
      xp={xp}
      guest={guest}
      renderShare={(fortune) => (
        <AdventGameShare
          {...share}
          kind="fortune"
          title={fortune}
          subtitle={i18nT('adventStatic:game.scratch.shareSubtitle')}
          shareLabel={i18nT('adventStatic:game.fortune.share')}
          shareText={i18nT('adventStatic:game.scratch.shareText')}
          filename={`metravel-mesyac-${share.year}.png`}
          testIDPrefix="advent-scratch"
        />
      )}
    >
      <Scratch game={game} seed={`${userId ?? 'guest'}:${seed}`} onComplete={onComplete} />
    </AdventGameFrame>
  )
}

export default memo(AdventScratchTask)
