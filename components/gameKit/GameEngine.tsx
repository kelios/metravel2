import type { KitGame } from './types'
import Match from './engines/Match'
import Pick from './engines/Pick'
import Bracket from './engines/Bracket'
import TrueFalse from './engines/TrueFalse'
import OddOne from './engines/OddOne'
import Estimate from './engines/Estimate'
import Memory from './engines/Memory'
import Story from './engines/Story'
import ThisOrThat from './engines/ThisOrThat'
import Scratch from './engines/Scratch'
import Reveal from './engines/Reveal'
import Order from './engines/Order'

type Props = {
  game: KitGame
  onComplete: () => void
  onOpenLink: (link: string) => void
  seed: string
}

export default function GameEngine({ game, onComplete, onOpenLink, seed }: Props) {
  switch (game.kind) {
    case 'match': return <Match game={game} onComplete={onComplete} />
    case 'pick': return <Pick game={game} onComplete={onComplete} />
    case 'bracket': return <Bracket game={game} onComplete={onComplete} onOpenLink={onOpenLink} />
    case 'truefalse': return <TrueFalse game={game} onComplete={onComplete} />
    case 'oddone': return <OddOne game={game} onComplete={onComplete} />
    case 'estimate': return <Estimate game={game} onComplete={onComplete} />
    case 'memory': return <Memory game={game} onComplete={onComplete} onOpenLink={onOpenLink} />
    case 'story': return <Story game={game} onComplete={onComplete} />
    case 'thisorthat': return <ThisOrThat game={game} onComplete={onComplete} onOpenLink={onOpenLink} />
    case 'scratch': return <Scratch game={game} onComplete={onComplete} seed={seed} />
    case 'reveal': return <Reveal game={game} onComplete={onComplete} />
    case 'order': return <Order game={game} onComplete={onComplete} />
    default: return null
  }
}
