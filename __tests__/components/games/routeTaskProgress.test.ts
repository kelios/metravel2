import { readRouteTaskStatus, writeRouteTaskStatus } from '@/components/games/routeTaskProgress'

afterEach(() => window.localStorage.clear())

it('retains the two statuses separately by article and stop across independent reads', () => {
  writeRouteTaskStatus(1, 'nesvizh', 'done')
  writeRouteTaskStatus(1, 'mir', 'skipped')
  expect(readRouteTaskStatus(1, 'nesvizh')).toBe('done')
  expect(readRouteTaskStatus(1, 'mir')).toBe('skipped')
  expect(readRouteTaskStatus(2, 'mir')).toBeUndefined()
  writeRouteTaskStatus(1, 'mir', 'done')
  expect(readRouteTaskStatus(1, 'mir')).toBe('done')
})

it('rejects unknown status and tolerates blocked storage', () => {
  window.localStorage.setItem('metravel:route-tasks:v1:1:stop', 'unknown')
  expect(readRouteTaskStatus(1, 'stop')).toBeUndefined()
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage')!
  try {
    Object.defineProperty(window, 'localStorage', {
      configurable: true, get: () => { throw new Error('Storage disabled') },
    })
    expect(readRouteTaskStatus(1, 'stop')).toBeUndefined()
    expect(() => writeRouteTaskStatus(1, 'stop', 'done')).not.toThrow()
  } finally {
    Object.defineProperty(window, 'localStorage', original)
  }
})
