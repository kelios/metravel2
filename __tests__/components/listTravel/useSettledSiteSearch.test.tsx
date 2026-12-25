import { act, renderHook } from '@testing-library/react-native'
import { useSettledSiteSearch, useSecondarySearchReady } from '@/components/listTravel/hooks/useSettledSiteSearch'

describe('settled catalog text search', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())
  it.each([200, 330, 350])('commits only the last text after %dms typing intervals', async (interval) => {
    const view = await renderHook(({ value }) => useSettledSiteSearch({ value, applyImmediately: false }), {
      initialProps: { value: '' },
    })
    const text = 'С детьми 5 и 8 лет'
    for (let i = 1; i <= text.length; i++) {
      await view.rerender({ value: text.slice(0, i) })
      await act(async () => { jest.advanceTimersByTime(interval) })
      expect(view.result.current.query).toBe('')
    }
    await act(async () => { jest.advanceTimersByTime(400 - interval) })
    expect(view.result.current).toEqual({ query: text, short: false, current: true })
    await view.rerender({ value: text + ' ' })
    expect(view.result.current.query).toBe(text)
  })
  it('retains the last committed result for short unicode drafts; clear and explicit submit are immediate', async () => {
    const view = await renderHook(useSettledSiteSearch, { initialProps: { value: 'Минск', applyImmediately: false } })
    for (const value of ['М', 'Ми', '🚲🚲', '  А  ']) {
      await view.rerender({ value, applyImmediately: true })
      await act(async () => { jest.advanceTimersByTime(800) })
      expect(view.result.current).toEqual({ query: 'Минск', short: true, current: false })
    }
    await view.rerender({ value: 'Краков', applyImmediately: false })
    await act(async () => { jest.advanceTimersByTime(399) })
    expect(view.result.current.query).toBe('Минск')
    await view.rerender({ value: 'Краков', applyImmediately: true })
    expect(view.result.current.query).toBe('Краков')
    await view.rerender({ value: '', applyImmediately: false })
    expect(view.result.current.query).toBe('')
    await act(async () => { jest.advanceTimersByTime(800) })
    expect(view.result.current.query).toBe('')
  })
  it('retains ready secondary keys through same-key sort/refetch but does not inherit readiness across new text', async () => {
    const view = await renderHook(({ key, settled }) => useSecondarySearchReady(key, settled), {
      initialProps: { key: 'A', settled: false },
    })
    expect(view.result.current).toBe(false)
    await view.rerender({ key: 'A', settled: true })
    expect(view.result.current).toBe(true)
    await view.rerender({ key: 'A', settled: false })
    expect(view.result.current).toBe(true)
    await view.rerender({ key: 'B', settled: false })
    expect(view.result.current).toBe(false)
    await view.rerender({ key: 'A', settled: false })
    expect(view.result.current).toBe(false)
  })
})
