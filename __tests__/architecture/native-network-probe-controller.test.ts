import { NetworkRecoveryController } from '@/utils/networkRecoveryController'
import type { QueryNetworkState } from '@/utils/queryOnlineManager'

const offline = { isConnected: false, isInternetReachable: false, type: 'none' }
const online = { isConnected: true, isInternetReachable: true, type: 'wifi' }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const make = (refresh: () => Promise<QueryNetworkState>) => {
  const timers: { delay: number; work: () => void; cancelled: boolean }[] = []
  const setOnline = jest.fn()
  const controller = new NetworkRecoveryController({
    isOnline: state => state.isConnected !== false && state.isInternetReachable !== false,
    setOnline,
    refresh,
    schedule: (delay, work) => {
      const row = { delay, work, cancelled: false }
      timers.push(row)
      return () => { row.cancelled = true }
    },
    diagnostic: jest.fn(),
  }, 'active')
  return { controller, setOnline, timers }
}

// Allow the deferred refresh and its finally scheduling to settle.
const settle = async () => { for (let n = 0; n < 8; n++) await Promise.resolve() }

describe('native connectivity pure recovery controller #5262', () => {
  it('initial offline remains closed; retry recovery ignores late initial result', async () => {
    const refresh = jest.fn(async () => online)
    const { controller, setOnline, timers } = make(refresh)
    controller.observe(offline)
    expect(setOnline).not.toHaveBeenCalled()
    controller.initialResult(online)
    expect(setOnline).not.toHaveBeenCalled()
    expect(timers.map(timer => timer.delay)).toEqual([2000])
    timers[0].work()
    await settle()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(setOnline.mock.calls).toEqual([[true]])
    expect(timers).toHaveLength(1)
  })

  it('joins foreground/manual while refresh is unresolved and ignores a stale offline reply after online subscription', async () => {
    const pending = deferred<QueryNetworkState>()
    const refresh = jest.fn(() => pending.promise)
    const { controller, setOnline, timers } = make(refresh)
    controller.observe(offline)
    const first = controller.refresh('manual')
    const cancelled = timers[0]
    controller.appStateChanged('background')
    controller.appStateChanged('active')
    const same = controller.refresh('manual')
    expect(same).toBe(first)
    cancelled.work() // a cancelled callback cannot consume a retry slot
    await settle()
    expect(refresh).toHaveBeenCalledTimes(1)
    controller.observe(online)
    pending.resolve(offline)
    await expect(first).resolves.toBe('online')
    expect(setOnline.mock.calls).toEqual([[true]])
    expect(timers).toHaveLength(1)
  })

  it('stale failed refresh and initial rejection never undo a newer offline/online observation', async () => {
    const pending = deferred<QueryNetworkState>()
    const { controller, setOnline } = make(() => pending.promise)
    controller.initialResult(offline)
    const first = controller.refresh('manual')
    await settle()
    controller.observe(online)
    controller.initialFailure()
    pending.reject(new Error('synthetic stale failure'))
    await expect(first).resolves.toBe('online')
    expect(setOnline.mock.calls).toEqual([[true]])
  })

  it('keeps bounded delays, manual does not replenish, foreground resets; dispose stops pending result', async () => {
    const pending = deferred<QueryNetworkState>()
    let hold = false
    const refresh = jest.fn(() => hold ? pending.promise : Promise.resolve(offline))
    const { controller, setOnline, timers } = make(refresh)
    controller.initialResult(offline)
    for (let n = 0; n < 10; n++) {
      timers[n].work()
      await settle()
    }
    expect(timers.map(timer => timer.delay)).toEqual([2000,4000,8000,16000,32000,60000,60000,60000,60000,60000])
    expect(refresh).toHaveBeenCalledTimes(10)
    await controller.refresh('manual')
    expect(timers).toHaveLength(10)
    controller.appStateChanged('background')
    controller.appStateChanged('active')
    await settle()
    expect(timers[10].delay).toBe(2000)
    hold = true
    const late = controller.refresh('manual')
    await settle()
    controller.dispose()
    controller.dispose()
    pending.resolve(online)
    await expect(late).resolves.toBe('unavailable')
    expect(setOnline).not.toHaveBeenCalled()
    expect(timers).toHaveLength(11)
  })
})
