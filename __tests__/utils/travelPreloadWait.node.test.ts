import { waitForTravelBootstrap, type TravelPreloadFlags } from '@/utils/travelPreloadWait'

describe('one travel bootstrap deadline', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())
  const tick = async (ms: number) => { jest.advanceTimersByTime(ms); await Promise.resolve() }
  it('uses late bootstrap payload inside original deadline without extra API work', async () => {
    let flags: TravelPreloadFlags = { scriptLoaded:true,pending:false }
    let data: string | undefined
    const waiting = waitForTravelBootstrap({read:() => data,isTarget:() => true,getFlags:() => flags})
    await tick(300)
    let settle!: () => void
    flags = {...flags,pending:true,promise:new Promise<void>(resolve => {settle=resolve})}
    await tick(25)
    data = 'actual preload'
    flags = {...flags,pending:false}
    settle()
    await expect(waiting).resolves.toEqual({state:'ready',data})
    expect(jest.getTimerCount()).toBe(0)
  })
  it('deadline is not extended by late promise or pending phase', async () => {
    let flags: TravelPreloadFlags = {scriptLoaded:true,pending:false}
    const waiting = waitForTravelBootstrap({read:() => undefined,isTarget:() => true,getFlags:() => flags})
    await tick(450)
    flags = {...flags,pending:true,promise:new Promise(() => {})}
    await tick(50)
    await expect(waiting).resolves.toEqual({state:'failed',reason:'deadline'})
  })
  it('rejects stale target and aborts before future payload can be consumed', async () => {
    const read = jest.fn(() => undefined)
    const flags = {scriptLoaded:true,pending:true}
    await expect(waitForTravelBootstrap({read,isTarget:() => false,getFlags:() => flags})).resolves.toEqual({state:'not-target'})
    expect(jest.getTimerCount()).toBe(0)
    const controller = new AbortController()
    const waiting = waitForTravelBootstrap({read,isTarget:() => true,getFlags:() => flags,signal:controller.signal})
    controller.abort()
    const before = read.mock.calls.length
    await tick(1000)
    await expect(waiting).resolves.toEqual({state:'failed',reason:'aborted'})
    expect(read).toHaveBeenCalledTimes(before)
  })
  it('settled rejection without data exits immediately and clears timers', async () => {
    let reject!: () => void
    const flags = {scriptLoaded:true,pending:true,promise:new Promise<void>((_,fail) => {reject=fail})}
    const waiting = waitForTravelBootstrap({read:() => undefined,isTarget:() => true,getFlags:() => flags})
    reject()
    await expect(waiting).resolves.toEqual({state:'failed',reason:'settled-without-data'})
    expect(jest.getTimerCount()).toBe(0)
  })
})
