import { QueryClient } from '@tanstack/react-query'
import { createAuthorBlockController } from '@/api/authorBlockController'
import { queryKeys } from '@/api/queryKeys'
import { applyAuthorBlock, getBlockedAuthorIds, getAuthorVisibilityRevision,
  installBlockedAuthorGuard, refreshAuthorVisibility, resetBlockedAuthorStateForTests,
  subscribeAuthorBlock, subscribeAuthorVisibility } from '@/api/blockSensitiveQueries'

describe('owner-scoped author block controller', () => {
  it('does not share pending state, cache observations, or listeners across clients', () => {
    const a = createAuthorBlockController()
    const b = createAuthorBlockController()
    const first = new QueryClient()
    const second = new QueryClient()
    a.bind(first, { getOwner: () => 'A' })
    b.bind(second, { getOwner: () => 'B' })
    first.setQueryData(queryKeys.myBlockedUsers('A'), [{ user: 7 }])
    second.setQueryData(queryKeys.myBlockedUsers('B'), [{ user: 8 }])
    a.addPending(9)
    const listenA = jest.fn()
    const listenB = jest.fn()
    a.subscribe(listenA)
    b.subscribe(listenB)
    expect([...a.getBlockedIds()]).toEqual([7, 9])
    expect([...b.getBlockedIds()]).toEqual([8])
    a.emit(9, true)
    expect(listenA).toHaveBeenCalledWith(9, true)
    expect(listenB).not.toHaveBeenCalled()
    const unsubscribe = jest.fn()
    a.setGuard(unsubscribe)
    a.dispose()
    a.emit(9, false)
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(listenA).toHaveBeenCalledTimes(1)
    expect(a.getBlockedIds().size).toBe(0)
    expect([...b.getBlockedIds()]).toEqual([8])
    b.dispose()
  })

  it('clears optimistic state on owner or credential generation switch and invalidates late callbacks', () => {
    const controller = createAuthorBlockController()
    const qc = new QueryClient()
    let owner: string | null = 'A'
    let revision = 1
    controller.bind(qc, { getOwner: () => owner, getRevision: () => revision })
    controller.addPending(7)
    const a = controller.capture('A')
    expect(a.isCurrent()).toBe(true)
    owner = 'B'
    controller.addPending(8)
    expect(a.isCurrent()).toBe(false)
    expect(() => a.beforeFetch()).toThrow('Block owner changed')
    expect([...controller.getBlockedIds()]).toEqual([8])
    const b = controller.capture('B')
    revision++
    expect(b.isCurrent()).toBe(false)
    expect(controller.getBlockedIds().size).toBe(0)
    owner = null
    qc.setQueryData(queryKeys.myBlockedUsers('B'), [{ user: 99 }])
    expect(controller.getBlockedIds().size).toBe(0)
    controller.dispose()
  })
  it('keeps subscriptions across late install, replacement and authoritative owner changes', () => {
    resetBlockedAuthorStateForTests()
    let owner = 'A'
    let revision = 1
    const first = new QueryClient(), second = new QueryClient()
    const listener = jest.fn(), visibility = jest.fn()
    const off = subscribeAuthorBlock(listener)
    const offVisibility = subscribeAuthorVisibility(visibility)
    const install = (qc: QueryClient) => installBlockedAuthorGuard(qc, { getOwner: () => owner, getRevision: () => revision })
    const disposeA = install(first)
    const oldRevision = getAuthorVisibilityRevision()
    first.setQueryData(queryKeys.myBlockedUsers('A'), [{ user: 7 }])
    expect(listener).toHaveBeenLastCalledWith(7, true)
    expect(getAuthorVisibilityRevision()).toBeGreaterThan(oldRevision)
    const count = visibility.mock.calls.length
    first.removeQueries({ queryKey: queryKeys.myBlockedUsers('A') })
    expect(getBlockedAuthorIds().has(7)).toBe(true)
    expect(visibility).toHaveBeenCalledTimes(count)
    first.setQueryData(queryKeys.myBlockedUsers('A'), [{ user: 7 }])
    expect(visibility).toHaveBeenCalledTimes(count)
    const disposeB = install(second)
    disposeA()
    listener.mockClear()
    first.setQueryData(queryKeys.myBlockedUsers('A'), [{ user: 9 }])
    expect(listener).not.toHaveBeenCalled()
    second.setQueryData(queryKeys.myBlockedUsers('A'), [{ user: 11 }])
    expect(listener).toHaveBeenLastCalledWith(11, true)
    listener.mockClear()
    owner = 'B'; revision++
    refreshAuthorVisibility()
    expect(listener).not.toHaveBeenCalledWith(11, false)
    second.setQueryData(queryKeys.myBlockedUsers('A'), [{ user: 13 }])
    expect(getBlockedAuthorIds().size).toBe(0)
    second.setQueryData(queryKeys.myBlockedUsers('B'), [{ user: 15 }])
    expect(listener).toHaveBeenLastCalledWith(15, true)
    applyAuthorBlock(second, 16)
    expect(listener).toHaveBeenLastCalledWith(16, true)
    expect([...getBlockedAuthorIds()]).toEqual([15, 16])
    disposeB(); off(); offVisibility()
    resetBlockedAuthorStateForTests()
  })

})
