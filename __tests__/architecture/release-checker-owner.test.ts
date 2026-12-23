import { createReleaseChecker } from '@/hooks/releaseChecker'

describe('browser release checker', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(0) })
  afterEach(() => jest.useRealTimers())

  function fixture() {
    const fetchHash = jest.fn<Promise<string | null>, [AbortSignal]>()
    let onFocus = () => {}
    const detach = jest.fn()
    const checker = createReleaseChecker({
      now: Date.now, readHash: () => 'current', fetchHash, intervalMs: 100,
      afterIdle: start => { const timer = setTimeout(start, 10); return () => clearTimeout(timer) },
      subscribeVisibility: check => { onFocus = check; return detach },
    })
    return { checker, fetchHash, focus: () => onFocus(), detach }
  }

  async function advance(ms: number) {
    await jest.advanceTimersByTimeAsync(ms)
  }

  it('shares one schedule across observers and remembers the exact dismissed build across remount without another GET', async () => {
    const { checker, fetchHash, focus, detach } = fixture()
    fetchHash.mockResolvedValueOnce('current').mockResolvedValueOnce('new1').mockResolvedValueOnce('new1').mockResolvedValueOnce('new2')
    const a = jest.fn(), b = jest.fn()
    const stopA = checker.subscribe(a), stopB = checker.subscribe(b)
    focus()
    await advance(109)
    expect(fetchHash).not.toHaveBeenCalled()
    await advance(1)
    expect(fetchHash).toHaveBeenCalledTimes(1)
    expect(a).toHaveBeenLastCalledWith(false)
    focus()
    await advance(100)
    expect(fetchHash).toHaveBeenCalledTimes(2)
    expect(a).toHaveBeenLastCalledWith(true)
    expect(b).toHaveBeenLastCalledWith(true)
    checker.dismiss()
    expect(fetchHash).toHaveBeenCalledTimes(2)
    expect(a).toHaveBeenLastCalledWith(false)
    stopA(); stopB()
    expect(detach).toHaveBeenCalledTimes(1)
    const stopAgain = checker.subscribe(a)
    await advance(110)
    expect(fetchHash).toHaveBeenCalledTimes(3)
    expect(a).toHaveBeenLastCalledWith(false)
    await advance(100)
    expect(fetchHash).toHaveBeenCalledTimes(4)
    expect(a).toHaveBeenLastCalledWith(true)
    stopAgain()
  })

  it('aborts on last dispose, suppresses stale completion and retries a network error on the next interval', async () => {
    const { checker, fetchHash } = fixture()
    let finish!: (hash: string) => void
    fetchHash.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('new')
    const listener = jest.fn()
    const stop = checker.subscribe(listener)
    await advance(110)
    const signal = fetchHash.mock.calls[0][0]
    stop()
    expect(signal.aborted).toBe(true)
    finish('stale')
    await advance(0)
    const stopAgain = checker.subscribe(listener)
    await advance(110)
    expect(listener).toHaveBeenLastCalledWith(false)
    await advance(100)
    expect(listener).toHaveBeenLastCalledWith(true)
    stopAgain()
  })
})
