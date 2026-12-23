import { deriveLocationTransition } from '@/hooks/map/locationTransition'

const first = { latitude: 0, longitude: 0, accuracy: 5, timestamp: 100 }
const initial = { trusted: null, published: null }

describe('location transition policy', () => {
  it('only anchors cached data, then anchors and publishes the first trusted fix', () => {
    const cached = deriveLocationTransition(initial, first, 'cached', 200)
    expect(cached.commands.map((command) => command.kind)).toEqual(['viewport', 'state'])
    expect(cached.commands[0]).toMatchObject({ source: 'cache' })
    expect(deriveLocationTransition(initial, first, 'watch', 200).commands.map((command) => command.kind))
      .toEqual(['freshness', 'rememberTrusted', 'viewport', 'state', 'clearError', 'persistAndPublish'])
  })

  it('refreshes stationary freshness, publishes cumulative walking without viewport changes', () => {
    const previous = { trusted: first, published: first }
    const step = { ...first, latitude: 0.00006 }
    expect(deriveLocationTransition(previous, first, 'watch', 200)).toEqual({
      anchored: false,
      commands: [
        { kind: 'freshness', receivedAt: 200 }, { kind: 'rememberTrusted', fix: first }, { kind: 'clearRefreshing' },
      ],
    })
    expect(deriveLocationTransition(previous, step, 'watch', 201).commands.map((command) => command.kind))
      .not.toContain('persistAndPublish')
    const cumulative = deriveLocationTransition({ trusted: step, published: first }, { ...step, latitude: 0.00012 }, 'watch', 202)
    expect(cumulative.anchored).toBe(false)
    expect(cumulative.commands.map((command) => command.kind))
      .toEqual(['freshness', 'rememberTrusted', 'persistAndPublish', 'clearRefreshing'])
  })

  it('explicitly recenters even at the same coordinate, rejects invalid fixes without commands', () => {
    const previous = { trusted: first, published: first }
    expect(deriveLocationTransition(previous, first, 'explicit', 200).anchored).toBe(true)
    expect(deriveLocationTransition(previous, { ...first, latitude: 91 }, 'explicit', 200))
      .toEqual({ anchored: false, commands: [] })
    expect(deriveLocationTransition(previous, { ...first, longitude: NaN }, 'watch', 200))
      .toEqual({ anchored: false, commands: [] })
  })
})
