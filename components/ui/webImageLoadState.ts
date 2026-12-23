export type WebImageScope = {
  identity: string | null
  candidate: string | null
  revealOnLoadOnly: boolean
  cached: boolean
}

export type WebImagePhase = 'decoding' | 'cached-hint' | 'ready' | 'waiting' | 'retrying' | 'failed'

export type WebImageLoadState = {
  scope: WebImageScope
  generation: number
  phase: WebImagePhase
  retried: boolean
  confirmed: boolean
}

export type WebImageLoadAction =
  | { type: 'sync'; scope: WebImageScope }
  | { type: 'load'; generation: number; retried: boolean; confirmed: boolean }
  | { type: 'error'; generation: number; retried: boolean }
  | { type: 'retry'; generation: number; retried: boolean }

export function initWebImageLoadState(scope: WebImageScope, generation = 0): WebImageLoadState {
  return {
    scope, generation, phase: scope.cached && !scope.revealOnLoadOnly ? 'cached-hint' : 'decoding',
    retried: false, confirmed: false,
  }
}

export function webImageLoadReducer(state: WebImageLoadState, action: WebImageLoadAction): WebImageLoadState {
  if (action.type === 'sync') {
    const next = action.scope
    const { scope } = state
    if (scope.identity !== next.identity) return initWebImageLoadState(next, state.generation + 1)
    if (scope.candidate !== next.candidate) {
      // The new candidate must confirm exact pixels again; changing its size does
      // not grant another retry budget or require remounting the existing node.
      return {
        ...initWebImageLoadState(next, state.generation + 1),
        retried: state.retried,
        phase: state.phase === 'failed' ? 'failed' : state.phase === 'waiting' ? 'waiting'
          : state.phase === 'retrying' ? 'retrying' : next.cached && !next.revealOnLoadOnly ? 'cached-hint' : 'decoding',
      }
    }
    if (scope.revealOnLoadOnly === next.revealOnLoadOnly) return state
    if (state.confirmed || state.phase === 'failed' || state.phase === 'waiting' || state.phase === 'retrying') {
      return { ...state, scope: next }
    }
    return { ...state, scope: next, phase: next.cached && !next.revealOnLoadOnly ? 'cached-hint' : 'decoding' }
  }
  if (action.generation !== state.generation || action.retried !== state.retried || !state.scope.identity) return state
  switch (action.type) {
    case 'load':
      if (state.phase === 'failed' || state.phase === 'waiting') return state
      if (action.confirmed) return state.phase === 'ready' && state.confirmed
        ? state : { ...state, phase: 'ready', confirmed: true }
      if (!state.scope.revealOnLoadOnly && state.phase === 'decoding') return { ...state, phase: 'cached-hint' }
      return state
    case 'error':
      if (state.phase === 'waiting' || state.phase === 'failed') return state
      return { ...state, phase: state.retried ? 'failed' : 'waiting', confirmed: false }
    case 'retry':
      return state.phase === 'waiting' && !state.retried
        ? { ...state, phase: 'retrying', retried: true, confirmed: false }
        : state
  }
}
