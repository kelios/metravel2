import { renderHook } from '@testing-library/react-native'

import { useQuestRouteGeometry, type QuestRouteGeometryState } from '@/components/quests/useQuestRouteGeometry'
import * as geometry from '@/components/quests/questRouteGeometry'

it('never exposes the preceding quest route on the first render after points change', async () => {
  const renders: QuestRouteGeometryState[] = []
  const first = [{ lat: 52, lng: 21 }, { lat: 52.1, lng: 21.1 }]
  const second = [{ lat: 53, lng: 27 }, { lat: 53.1, lng: 27.1 }]
  const { rerender } = await renderHook(({ steps }) => {
    const route = useQuestRouteGeometry(steps)
    renders.push(route)
    return route
  }, { initialProps: { steps: first } })

  renders.length = 0
  await rerender({ steps: second })
  expect(renders[0].status).toBe('loading')
  expect(renders[0].track[0]).toEqual([27, 53])
  expect(renders[0].source).toBe('direct')
})

it('does not abort or restart routing when metadata recreates identical points', async () => {
  const previousEnv = process.env.NODE_ENV
  Object.defineProperty(process.env, 'NODE_ENV', { configurable: true, writable: true, value: 'development' })
  const build = jest.spyOn(geometry, 'buildQuestRouteGeometry').mockImplementation(() => new Promise(() => {}))
  try {
    const steps = [{ lat: 52, lng: 21 }, { lat: 52.1, lng: 21.1 }]
    const { rerender, unmount } = await renderHook(({ routeSteps }) => useQuestRouteGeometry(routeSteps), { initialProps: { routeSteps: steps } })
    expect(build).toHaveBeenCalledTimes(1)
    const signal = build.mock.calls[0][1]?.signal
    await rerender({ routeSteps: steps.map((point) => ({ ...point })) })
    expect(build).toHaveBeenCalledTimes(1)
    expect(signal?.aborted).toBe(false)
    unmount()
  } finally {
    build.mockRestore()
    Object.defineProperty(process.env, 'NODE_ENV', { configurable: true, writable: true, value: previousEnv })
  }
})

it('refreshes for a changed turn only, preserves it across memoization and cancels the old request', async () => {
  const previous = process.env.NODE_ENV
  Object.defineProperty(process.env, 'NODE_ENV', { configurable: true, writable: true, value: 'development' })
  const build = jest.spyOn(geometry, 'buildQuestRouteGeometry').mockImplementation(() => new Promise(() => {}))
  try {
    const points = (lng: number) => [
      { id: 'a', lat: 52, lng: 21, viaToNext: { fromId: 'a', toId: 'b', points: [{ lat: 52.05, lng }] } },
      { id: 'b', lat: 52.1, lng: 21.1 },
    ]
    const { rerender, unmount } = await renderHook(({ steps }) => useQuestRouteGeometry(steps), {
      initialProps: { steps: points(21.05) },
    })
    expect(build.mock.calls[0][0][0]).toMatchObject({ viaToNext: points(21.05)[0].viaToNext })
    await rerender({ steps: points(21.05) })
    expect(build).toHaveBeenCalledTimes(1)
    await rerender({ steps: points(21.06) })
    expect(build).toHaveBeenCalledTimes(2)
    expect(build.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(build.mock.calls[1][0][0]).toMatchObject({ viaToNext: points(21.06)[0].viaToNext })
    unmount()
  } finally {
    build.mockRestore()
    Object.defineProperty(process.env, 'NODE_ENV', { configurable: true, writable: true, value: previous })
  }
})
