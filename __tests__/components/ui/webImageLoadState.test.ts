import { initWebImageLoadState, webImageLoadReducer as reduce, type WebImageScope } from '@/components/ui/webImageLoadState'

const scope = (overrides: Partial<WebImageScope> = {}): WebImageScope => ({
  identity:'A', candidate:'small', revealOnLoadOnly:false, cached:false, ...overrides,
})
describe('web image state machine', () => {
  it('distinguishes cached thumbnail from confirmed candidate and preserves exact decode through gate toggle', () => {
    let state = initWebImageLoadState(scope({ cached:true }))
    expect(state.phase).toBe('cached-hint')
    state = reduce(state, { type:'sync', scope:scope({ candidate:'large', cached:true, revealOnLoadOnly:true }) })
    expect(state.phase).toBe('decoding')
    expect(reduce(state, { type:'load', generation:0, retried:false, confirmed:true })).toBe(state)
    expect(reduce(state, { type:'load', generation:1, retried:false, confirmed:false })).toBe(state)
    state = reduce(state, { type:'load', generation:1, retried:false, confirmed:true })
    expect(state.phase).toBe('ready')
    expect(reduce(state, {type:'sync', scope:scope({candidate:'large', cached:true})}).phase).toBe('ready')
  })
  it('one remount retry, stale first attempt ignored and retry suffix remains after success', () => {
    let state = initWebImageLoadState(scope())
    state = reduce(state, {type:'error', generation:0, retried:false})
    expect(state.phase).toBe('waiting')
    state = reduce(state, {type:'retry', generation:0, retried:false})
    expect(state.phase).toBe('retrying')
    expect(reduce(state, {type:'load', generation:0, retried:false, confirmed:true})).toBe(state)
    expect(reduce(state, {type:'load', generation:0, retried:true, confirmed:false})).toBe(state)
    state = reduce(state, {type:'load', generation:0, retried:true, confirmed:true})
    expect(state).toMatchObject({phase:'ready', retried:true})
    state = reduce(state, {type:'error', generation:0, retried:true})
    expect(state.phase).toBe('failed')
    expect(reduce(state, {type:'retry', generation:0, retried:true})).toBe(state)
  })
  it('recycle A to B to A rejects stale response and resets budget', () => {
    let state = initWebImageLoadState(scope())
    state = reduce(state, {type:'error', generation:0, retried:false})
    state = reduce(state, {type:'sync', scope:scope({identity:'B'})})
    state = reduce(state, {type:'sync', scope:scope()})
    expect(state).toMatchObject({generation:2, phase:'decoding', retried:false})
    expect(reduce(state, {type:'error', generation:0, retried:false})).toBe(state)
    expect(reduce(state, {type:'retry', generation:0, retried:false})).toBe(state)
  })
})
