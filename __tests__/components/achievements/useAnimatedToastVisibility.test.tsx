import { act, renderHook } from '@testing-library/react-native'
import { Animated } from 'react-native'
import { useAnimatedToastVisibility } from '@/components/achievements/useAnimatedToastVisibility'
import { useReduceMotion } from '@/hooks/useReduceMotion'

jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: jest.fn(), ANIMATION_NATIVE_DRIVER: false }))

describe('toast presentation lifecycle', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.mocked(useReduceMotion).mockReturnValue(false)
  })
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers() })

  it('ignores a stopped old animation after replacement or unmount and dismisses once', async () => {
    const callbacks: Animated.EndCallback[] = []
    const stop = jest.fn()
    jest.spyOn(Animated, 'timing').mockImplementation((_value, config) => ({
      start: cb => { if (cb && config.toValue === 0) callbacks.push(cb) },
      stop, reset: jest.fn(),
    }))
    const onDismiss = jest.fn()
    const { result, rerender, unmount } = await renderHook(({ shown }) => useAnimatedToastVisibility(shown, { onDismiss }), { initialProps: { shown: 'A' } })
    await act(() => { result.current.dismiss(); result.current.dismiss() })
    expect(callbacks).toHaveLength(1)
    await rerender({ shown: 'B' })
    await act(() => callbacks[0]({ finished: false }))
    expect(onDismiss).not.toHaveBeenCalled()
    await act(() => result.current.dismiss())
    await act(() => { callbacks[1]({ finished: true }); callbacks[1]({ finished: true }) })
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledWith('B')
    await rerender({ shown: 'C' })
    await act(() => result.current.dismiss())
    await unmount()
    await act(() => callbacks[2]({ finished: false }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(stop).toHaveBeenCalled()
  })

  it('honors reduced motion while retaining one visible interval and inline rotation', async () => {
    jest.mocked(useReduceMotion).mockReturnValue(true)
    const timing = jest.spyOn(Animated, 'timing')
    const onDismiss = jest.fn()
    const onElapsed = jest.fn()
    const view = await renderHook(() => useAnimatedToastVisibility('A', { onDismiss, onElapsed }))
    await act(() => jest.advanceTimersByTime(4500))
    expect(onElapsed).toHaveBeenCalledWith('A')
    expect(onDismiss).not.toHaveBeenCalled()
    await act(() => { view.result.current.dismiss(); view.result.current.dismiss() })
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(timing).not.toHaveBeenCalled()
    await view.unmount()
  })
  it('lets an inline queue rotate at the deadline without the old manual fade closing the new badge', async () => {
    let finish: Animated.EndCallback | undefined
    jest.spyOn(Animated, 'timing').mockImplementation((_value, config) => ({
      start: cb => { if (config.toValue === 0) finish = cb }, stop: jest.fn(), reset: jest.fn(),
    }))
    const onElapsed = jest.fn(), onDismiss = jest.fn()
    const { result, rerender, unmount } = await renderHook(({ shown }) =>
      useAnimatedToastVisibility(shown, { onDismiss, onElapsed }), { initialProps: { shown: 'A' } })
    await act(() => jest.advanceTimersByTime(4400))
    await act(() => result.current.dismiss())
    await act(() => jest.advanceTimersByTime(100))
    expect(onElapsed).toHaveBeenCalledWith('A')
    await rerender({ shown: 'B' })
    await act(() => finish?.({ finished: false }))
    expect(onDismiss).not.toHaveBeenCalled()
    await unmount()
  })

})
