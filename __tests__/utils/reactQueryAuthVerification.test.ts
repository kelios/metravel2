import { InfiniteQueryObserver, QueryObserver } from '@tanstack/react-query'
import { authTransitionAbort, beginAuthPublication, holdAuthCredentialWrite, readThroughAuthVerification, resetAuthTransitionForTests, waitForAuthPublication } from '@/utils/authTransition'
import { fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { createOptimizedQueryClient } from '@/utils/reactQueryConfig'

// #5435: каталоги без повторов показывали отмену из-за проверки сессии как ошибку загрузки.
describe('reads interrupted by the start-up session check', () => {
  const originalFetch = global.fetch
  const client = createOptimizedQueryClient(undefined, { enableStaticPrefetch: false })
  const respond = () => ({ ok: true, status: 200 }) as Response

  beforeEach(() => resetAuthTransitionForTests())
  afterEach(() => { client.clear(); global.fetch = originalFetch })
  afterAll(() => resetAuthTransitionForTests())

  const read = (queryKey: string) => client.fetchQuery({
    queryKey: [queryKey], retry: false, queryFn: async () => (await fetchWithTimeout('/api/places/catalog/')).status,
  })
  const checkDuringFetch = (checks: number) => jest.fn(async () => {
    if (checks-- > 0) {
      const check = beginAuthPublication('verification')
      setTimeout(() => check?.finish(true), 0)
    }
    return respond()
  }) as unknown as typeof fetch

  it.each([1, 2])('runs the read again once %i check(s) have settled', async (checks) => {
    global.fetch = checkDuringFetch(checks)
    await expect(read('verified')).resolves.toBe(200)
    expect(global.fetch).toHaveBeenCalledTimes(checks + 1)
  })

  // Повторную проверку, пришедшую во время первой, `authRestore` откладывает и открывает
  // раньше, чем чтение узнаёт о конце первой.
  it('waits for a coalesced follow-up check instead of failing between the two', async () => {
    global.fetch = jest.fn().mockImplementationOnce(async () => {
      const first = beginAuthPublication('verification')
      void waitForAuthPublication().then(() => {
        const second = beginAuthPublication('verification')
        setTimeout(() => second?.finish(true), 0)
      })
      setTimeout(() => first?.finish(true), 0)
      return respond()
    }).mockImplementation(async () => respond()) as unknown as typeof fetch
    await expect(read('coalesced')).resolves.toBe(200)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('gives up when checks never stop', async () => {
    global.fetch = checkDuringFetch(Infinity)
    await expect(read('endless')).rejects.toMatchObject({ authTransitionCanceled: true })
    expect(global.fetch).toHaveBeenCalledTimes(4)
  })

  it.each([
    ['a sign-in', () => beginAuthPublication()?.finish(true)],
    ['a credential write', () => holdAuthCredentialWrite()(true)],
    ['an unproven check', () => beginAuthPublication('verification')?.finish(false)],
  ])('keeps the cancellation after %s', async (name, transition) => {
    global.fetch = jest.fn(async () => { transition(); return respond() }) as unknown as typeof fetch
    await expect(read(name)).rejects.toMatchObject({ authTransitionCanceled: true })
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['sign-in', () => { const lease = beginAuthPublication(); return () => lease?.finish(true) }],
    ['credential write', () => { const release = holdAuthCredentialWrite(); return () => release(true) }],
  ])('never replays a read that started during a %s for the next owner', async (_name, open) => {
    const settle = open()
    const queryFn = jest.fn(async () => { throw authTransitionAbort() })
    const pending = expect(readThroughAuthVerification(queryFn)).rejects.toMatchObject({ authTransitionCanceled: true })
    settle()
    await pending
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('does not run again after the caller has gone', async () => {
    const queryFn = jest.fn(async () => { throw authTransitionAbort() })
    await expect(readThroughAuthVerification(queryFn, () => true)).rejects.toMatchObject({ authTransitionCanceled: true })
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('leaves other failures to the caller', async () => {
    const queryFn = jest.fn(async () => { throw new Error('catalogue fixture') })
    await expect(client.fetchQuery({ queryKey: ['other'], retry: false, queryFn })).rejects.toThrow('catalogue fixture')
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('covers infinite lists', async () => {
    const queryFn = jest.fn<Promise<string>, []>().mockRejectedValueOnce(authTransitionAbort()).mockResolvedValue('page')
    const observer = new InfiniteQueryObserver(client, {
      queryKey: ['list'], retry: false, queryFn, initialPageParam: 1, getNextPageParam: () => undefined,
    })
    expect((await observer.refetch()).data?.pages).toEqual(['page'])
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('stays silent for observers when a stable read is passed on every render', () => {
    const queryKey = ['stable']
    const queryFn = async () => 'stable'
    const options = () => client.defaultQueryOptions({ queryKey, enabled: false, queryFn })
    const observer = new QueryObserver(client, options())
    const release = observer.subscribe(() => undefined)
    const events: string[] = []
    const stop = client.getQueryCache().subscribe((event) => { events.push(event.type) })
    observer.setOptions(options())
    stop()
    release()
    expect(events).not.toContain('observerOptionsUpdated')
  })
})
