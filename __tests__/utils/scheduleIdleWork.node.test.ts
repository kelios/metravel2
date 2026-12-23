/** @jest-environment node */
import { scheduleIdleWork } from '@/utils/scheduleIdleWork'

describe('scheduleIdleWork', () => {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  afterEach(() => {
    jest.useRealTimers()
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const setup = (idleApi: boolean) => {
    jest.useFakeTimers()
    let idle: (() => void) | undefined
    const cancelIdleCallback = jest.fn()
    const requestIdleCallback = jest.fn((callback: () => void) => { idle = callback; return 0 })
    Object.defineProperty(globalThis, 'window', { configurable:true, value: idleApi ? { requestIdleCallback, cancelIdleCallback } : {} })
    return { runIdle: () => idle?.(), cancelIdleCallback, requestIdleCallback }
  }
  it.each([true, false])('runs exactly once with timer or idle API = %s', available => {
    const { runIdle, cancelIdleCallback } = setup(available)
    const callback = jest.fn()
    scheduleIdleWork(callback,{fallbackMs:500,timeout:250})
    jest.advanceTimersByTime(500)
    runIdle()
    expect(callback).toHaveBeenCalledTimes(1)
    if (available) expect(cancelIdleCallback).toHaveBeenCalledWith(0)
  })
  it('idle first cancels timer and preserves explicit timeout', () => {
    const { runIdle, requestIdleCallback } = setup(true)
    const callback = jest.fn()
    scheduleIdleWork(callback,{fallbackMs:500,timeout:100})
    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), {timeout:100})
    runIdle()
    jest.advanceTimersByTime(500)
    expect(callback).toHaveBeenCalledTimes(1)
  })
  it('cleanup or AbortSignal prevents both callback paths', () => {
    const { runIdle } = setup(true)
    const callback = jest.fn()
    scheduleIdleWork(callback)()
    runIdle()
    jest.runAllTimers()
    const controller = new AbortController()
    scheduleIdleWork(callback, {signal:controller.signal})
    controller.abort()
    runIdle()
    jest.runAllTimers()
    expect(callback).not.toHaveBeenCalled()
  })
  it('SSR is a no-op', () => {
    Object.defineProperty(globalThis, 'window', { configurable:true, value:undefined })
    const callback = jest.fn()
    scheduleIdleWork(callback)
    expect(callback).not.toHaveBeenCalled()
  })
})
