import Reveal, { type RevealDraft } from '@/components/gameKit/engines/Reveal'
import type { RevealGame } from '@/components/gameKit/types'
import { REVEAL_ORDER, REVEAL_TILES } from '@/components/gameKit/rules'
import { AdventGameFrame } from './AdventGameFrame'
import { AdventDraftChoice } from './AdventDraftChoice'

const empty: RevealDraft = { opened: [REVEAL_ORDER[0]], wrong: [] }

function indexes(value: unknown, limit: number): value is number[] {
  return Array.isArray(value) && value.length <= limit && new Set(value).size === value.length
    && value.every(index => Number.isSafeInteger(index) && index >= 0 && index < limit)
}

export default function AdventRevealTask({ game, xp, guest, onComplete, draftKey }: {
  game: RevealGame; xp?: number; guest?: boolean; onComplete: () => void; draftKey?: string
}) {
  const signature = JSON.stringify([game.image, game.options])
  return (
    <AdventGameFrame xp={xp} guest={guest}>
      {draftKey ? <AdventDraftChoice key={JSON.stringify([draftKey, signature])} draftKey={draftKey}
        signature={signature} empty={empty}
        decode={raw => {
          const value = raw as Partial<RevealDraft> | null
          return indexes(value?.opened, REVEAL_TILES) && value.opened.includes(REVEAL_ORDER[0])
            && indexes(value?.wrong, game.options.length) && !value.wrong.includes(game.answer)
            ? { opened: value.opened, wrong: value.wrong } : null
        }}
        hasProgress={value => value.opened.length > 1 || value.wrong.length > 0}
      >{(initial, onChange, clear) => <Reveal game={game} initialDraft={initial} onDraftChange={onChange}
        onComplete={() => { clear(); onComplete() }} />}</AdventDraftChoice>
      : <Reveal game={game} onComplete={onComplete} />}
    </AdventGameFrame>
  )
}
