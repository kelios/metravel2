import type { AskDoneEvent, AskResult, AskSourcesEvent, ParsedAskEvent } from './askProvider'
import type { AiSource } from './types'
import type { AiWorldTrail } from './trailFacts'

export type AskStreamState = {
  sources: AiSource[]
  world: AiWorldTrail[]
  worldLayerUrl?: string
  text: string
  done: AskDoneEvent | null
}
export type AskStreamEffect =
  | { kind: 'none' }
  | { kind: 'sources'; event: AskSourcesEvent }
  | { kind: 'text'; text: string }
export type AskStreamTransition = { state: AskStreamState; effect: AskStreamEffect }

export function createAskStreamState(): AskStreamState {
  return { sources: [], world: [], text: '', done: null }
}

/** SSE text is an authoritative guarded snapshot, not an incremental delta. */
export function applyAskEvent(state: AskStreamState, event: ParsedAskEvent | null): AskStreamTransition {
  if (!event || state.done) return { state, effect: { kind: 'none' } }
  switch (event.name) {
    case 'sources':
      return { state: { ...state, sources: event.data.sources, world: event.data.world ?? [], worldLayerUrl: event.data.worldLayerUrl },
        effect: { kind: 'sources', event: event.data } }
    case 'text':
      return { state: { ...state, text: event.data.text }, effect: { kind: 'text', text: event.data.text } }
    case 'done':
      return { state: { ...state, done: event.data }, effect: { kind: 'none' } }
  }
}

export function finishAskStream({ sources, world, worldLayerUrl, text, done }: AskStreamState): AskResult {
  // EOF without a terminal event is not a successful answer; preserve the
  // same unavailable snapshot (the transport still owns abort and timeout).
  const finished: AskDoneEvent = done ?? {
    status: 'unavailable', reason: null, strikes: null, strikesToBlock: null,
    removedLinks: 0, fallback: false, relabeled: 0, droppedDescriptions: 0,
    ungroundedNumbers: 0, usage: null, remaining: null, turnId: null,
  }
  return { sources, text, done: finished, ...(world.length ? { world } : {}), ...(world.length && worldLayerUrl ? { worldLayerUrl } : {}) }
}
