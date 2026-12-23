import Pick from '@/components/gameKit/engines/Pick'
import type { PickGame } from '@/components/gameKit/types'
import { AdventGameFrame } from './AdventGameFrame'
import { AdventDraftChoice } from './AdventDraftChoice'

const empty: readonly number[] = []

export default function AdventPickTask({ game, xp, guest, onComplete, draftKey }: {
  game: PickGame; xp?: number; guest?: boolean; onComplete: () => void; draftKey?: string
}) {
  const signature = JSON.stringify(game.items.map(item => item.label))
  return (
    <AdventGameFrame xp={xp} guest={guest}>
      {draftKey ? <AdventDraftChoice key={JSON.stringify([draftKey, signature])} draftKey={draftKey}
        signature={signature} empty={empty}
        decode={raw => Array.isArray(raw) && raw.length <= game.items.length && new Set(raw).size === raw.length
          && raw.every(index => Number.isSafeInteger(index) && index >= 0 && index < game.items.length) ? raw : null}
        hasProgress={value => value.length > 0}
      >{(initial, onChange, clear) => <Pick game={game} initialDraft={initial} onDraftChange={onChange}
        onComplete={() => { clear(); onComplete() }} />}</AdventDraftChoice>
      : <Pick game={game} onComplete={onComplete} />}
    </AdventGameFrame>
  )
}
