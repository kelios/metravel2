import { createOverlayRequestLifecycle } from '@/utils/mapWebOverlays/overlayRequestLifecycle'
const deferred = <T,>() => {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b })
  return { promise, resolve, reject }
}
const flush = async () => { await Promise.resolve(); await Promise.resolve() }
describe('#5085 overlay requests', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(0) })
  afterEach(() => jest.useRealTimers())
  it('coalesces A→B→C, aborts stale, keeps the physical slot and renders only C', async () => {
    let key = 'A'
    const a = deferred<() => void>(), c = deferred<() => void>()
    const renderA = jest.fn(), renderC = jest.fn()
    const load = jest.fn((_value: string, _signal: AbortSignal) => a.promise).mockReturnValueOnce(a.promise).mockReturnValueOnce(c.promise)
    const controller = createOverlayRequestLifecycle({ debounceMs: 100, readDesired: () => ({ key, value: key }), load, onFailure: jest.fn() })
    controller.start(); controller.schedule()
    jest.advanceTimersByTime(100)
    expect(load).toHaveBeenCalledWith('A', expect.anything())
    key = 'B'; controller.schedule(); key = 'C'; controller.schedule()
    expect(load.mock.calls[0][1].aborted).toBe(true)
    jest.advanceTimersByTime(1000)
    expect(load).toHaveBeenCalledTimes(1)
    a.resolve(renderA); await flush()
    expect(renderA).not.toHaveBeenCalled()
    jest.advanceTimersByTime(799); expect(load).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(1); expect(load).toHaveBeenCalledWith('C', expect.anything())
    c.resolve(renderC); await flush()
    expect(renderC).toHaveBeenCalledTimes(1)
    controller.stop()
  })
  it('429/timeout backoff, no automatic retry until new desired key, ignores detached resolution', async () => {
    let key = 'A'
    const a = deferred<() => void>(), b = deferred<() => void>(), c = deferred<() => void>()
    const onFailure = jest.fn(), late = jest.fn()
    const load = jest.fn((_value: string, _signal: AbortSignal) => a.promise).mockReturnValueOnce(a.promise)
      .mockReturnValueOnce(b.promise).mockReturnValueOnce(c.promise)
    const controller = createOverlayRequestLifecycle({ debounceMs: 100, readDesired: () => ({ key, value: key }), load, onFailure })
    controller.start(); controller.schedule(); jest.advanceTimersByTime(100)
    a.reject(Error('429')); await flush()
    expect(onFailure).toHaveBeenCalledWith(expect.any(Error), true)
    jest.advanceTimersByTime(4000); expect(load).toHaveBeenCalledTimes(1)
    key = 'B'; controller.schedule(); jest.advanceTimersByTime(100); b.reject(Error('timeout')); await flush()
    key = 'C'; controller.schedule(); jest.advanceTimersByTime(3999); expect(load).toHaveBeenCalledTimes(2)
    jest.advanceTimersByTime(1); expect(load).toHaveBeenCalledTimes(3)
    controller.stop(); expect(load.mock.calls[2][1].aborted).toBe(true)
    c.resolve(late); await flush(); expect(late).not.toHaveBeenCalled()
    jest.runOnlyPendingTimers(); expect(load).toHaveBeenCalledTimes(3)
  })
})
