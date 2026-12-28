/** @jest-environment jsdom */
import { holdAuthCredentialWrite } from '@/utils/authTransition'
import React, { Suspense, StrictMode, startTransition } from 'react'
import { act, render, renderHook } from '@testing-library/react'
import { useQuestWizardProgress } from '@/components/quests/useQuestWizardProgress'
import { mergeQuestUpgradeDrafts, readQuestUpgradeDrafts } from '@/utils/questUpgradeDraft'
import { useCommittedQuestPlaySession, useQuestPlaySession } from '@/components/quests/useCommittedQuestPlaySession'

it('abandoned Suspense render leaves committed owner session/draft and cooldown active; actual commit retires it', () => {
  const suspended = new Promise(() => {})
  const scope = { current: null as ReturnType<typeof useCommittedQuestPlaySession> | null }
  function Wizard({ owner, hold }: { owner: string; hold: boolean }) {
    const session = useCommittedQuestPlaySession([owner, 'quest', 0, owner], 0)
    React.useLayoutEffect(() => {
      scope.current = session
    }, [session])
    if (hold) throw suspended
    return <span>{owner}</span>
  }
  const screen = render(
    <StrictMode>
      <Suspense fallback={<span>waiting</span>}>
        <Wizard owner="a" hold={false} />
      </Suspense>
    </StrictMode>,
  )
  const a = scope.current!
  a.playSession.answerDrafts.set('step', 'draft')
  a.cooldown.reject('step')
  act(() => {
    startTransition(() =>
      screen.rerender(
        <StrictMode>
          <Suspense fallback={<span>waiting</span>}>
            <Wizard owner="b" hold />
          </Suspense>
        </StrictMode>,
      ),
    )
  })
  expect(a.playSession.active).toBe(true)
  expect(a.playSession.answerDrafts.get('step')).toBe('draft')
  expect(a.cooldown.until('step')).toBeGreaterThan(0)
  screen.rerender(
    <StrictMode>
      <Suspense fallback={<span>waiting</span>}>
        <Wizard owner="a" hold={false} />
      </Suspense>
    </StrictMode>,
  )
  expect(scope.current!.playSession).toBe(a.playSession)
  screen.rerender(
    <StrictMode>
      <Suspense fallback={<span>waiting</span>}>
        <Wizard owner="b" hold={false} />
      </Suspense>
    </StrictMode>,
  )
  expect(a.playSession.active).toBe(false)
  expect(a.playSession.answerDrafts.size).toBe(0)
  expect(a.cooldown.until('step')).toBe(0)
  expect(scope.current!.playSession.answerDrafts.size).toBe(0)
  const b = scope.current!
  screen.unmount()
  expect(b.mountedPlayRef.current).toBe(false)
})

it('renews commands after failed local reset and permits a retry', async () => {
  const { result } = renderHook(() => useQuestPlaySession('retry', 'quest', 0, true))
  const failure = jest.fn()
  const onLocal = jest.fn()
  const onServer = jest.fn()
  const reset = jest
    .fn()
    .mockRejectedValueOnce(new Error('disk'))
    .mockResolvedValueOnce({ serverDeletionPending: Promise.resolve(false) })
  const first = result.current
  await act(async () => first.resetSession(reset, onLocal, onServer, failure))
  expect(first.isPlaySessionCurrent()).toBe(false)
  expect(failure).toHaveBeenCalledTimes(1)
  expect(result.current.isPlaySessionCurrent()).toBe(true)
  await act(async () => result.current.resetSession(reset, onLocal, onServer, failure))
  expect(onLocal).toHaveBeenCalledTimes(1)
  expect(onServer).toHaveBeenCalledWith(false)
})

it.each([false, true])('keeps the active game through successful token rotation (guest %s)', (guest) => {
  const { result } = renderHook(() => useQuestPlaySession('rotation', 'quest', 0, guest), { wrapper: StrictMode })
  const { playSession, cooldown } = result.current
  playSession.answerDrafts.set('a', 'draft')
  playSession.postpone('b')
  playSession.claimServerAnswer('c')
  const until = cooldown.reject('a')
  let release!: (proven: boolean) => void
  act(() => { release = holdAuthCredentialWrite() })
  const blocked = !result.current.isPlaySessionCurrent()
  act(() => release(true))
  expect(blocked).toBe(true)
  expect(result.current.isPlaySessionCurrent()).toBe(true)
  expect(result.current.playSession).toBe(playSession)
  expect(playSession.answerDrafts.get('a')).toBe('draft')
  expect(playSession.postponedIds.has('b')).toBe(true)
  expect(playSession.claimServerAnswer('c')).toBe(false)
  expect(result.current.cooldown.until('a')).toBe(until)
})

it('preserves a local reset when the same player rotates credentials during I/O', async () => {
  const { result } = renderHook(() => useQuestPlaySession('rotation-reset', 'quest', 0, false))
  let finish!: () => void
  const pending = new Promise<void>((resolve) => { finish = resolve })
  const reset = async () => { await pending; return { serverDeletionPending: Promise.resolve(false) } }
  const onLocal = jest.fn()
  let completion!: Promise<void>
  act(() => { completion = result.current.resetSession(reset, onLocal, jest.fn(), jest.fn()) })
  await act(async () => { await Promise.resolve() })
  let release!: (proven: boolean) => void
  act(() => { release = holdAuthCredentialWrite() })
  await act(async () => { finish(); await completion })
  act(() => release(true))
  expect(onLocal).toHaveBeenCalledTimes(1)
  expect(result.current.isPlaySessionCurrent()).toBe(true)
})

it.each(['run', 'owner'])('publishes progress and session together only on a committed %s change', async (kind) => {
  const key = 'suspended_' + kind + '__u81'
  const nextKey = kind === 'owner' ? 'suspended_owner__u82' : key
  const steps = [{ id: 'one' }]
  const row = (serverId: number) => ({
    currentIndex: 0, unlockedIndex: 0, answers: {}, hints: {}, attempts: {}, showMap: true, serverId,
  })
  const a = row(71)
  const b = row(72)
  const pending = new Promise(() => {})
  const committed = { current: null as ReturnType<typeof useCommittedQuestPlaySession> | null }
  const save = jest.fn()
  function Hold(): never { throw pending }
  function Wizard({ next, hold }: { next: boolean; hold: boolean }) {
    const storageKey = next ? nextKey : key
    const { progressResetEpoch, remoteReset } = useQuestWizardProgress({
      steps, allSteps: steps, storageKey, initialProgress: next ? b : a, onProgressChange: save,
    })
    const session = useCommittedQuestPlaySession([storageKey, 'game', progressResetEpoch, 'owner'], 0, remoteReset)
    React.useLayoutEffect(() => { committed.current = session })
    return hold ? <Hold /> : <div>game</div>
  }
  const tree = (next: boolean, hold: boolean) => (
    <StrictMode><Suspense fallback="pending"><Wizard next={next} hold={hold} /></Suspense></StrictMode>
  )
  const screen = render(tree(false, false))
  await act(async () => { await Promise.resolve() })
  const { playSession, cooldown } = committed.current!
  playSession.answerDrafts.set('one', 'keep')
  playSession.postpone('two')
  playSession.claimServerAnswer('three')
  const until = cooldown.reject('one')
  await mergeQuestUpgradeDrafts(key, new Map(), 'quest:one', 'keep')
  save.mockClear()
  await act(async () => { startTransition(() => screen.rerender(tree(true, true))) })
  await act(async () => screen.rerender(tree(false, false)))
  expect(committed.current!.playSession).toBe(playSession)
  expect(playSession.answerDrafts.get('one')).toBe('keep')
  expect(playSession.postponedIds.has('two')).toBe(true)
  expect(playSession.claimServerAnswer('three')).toBe(false)
  expect(cooldown.until('one')).toBe(until)
  expect((await readQuestUpgradeDrafts(key)).get('quest:one')).toBe('keep')
  expect(save).not.toHaveBeenCalled()

  await act(async () => screen.rerender(tree(true, false)))
  expect(playSession.active).toBe(false)
  expect(committed.current!.playSession.answerDrafts.size).toBe(0)
  expect(committed.current!.playSession.claimServerAnswer('three')).toBe(true)
  expect(committed.current!.cooldown.until('one')).toBe(0)
  expect((await readQuestUpgradeDrafts(key)).get('quest:one')).toBe(kind === 'owner' ? 'keep' : undefined)
})

it.each(['success', 'failure', 'unmount'])('distinguishes hidden and retired games during reset (%s)', async (outcome) => {
  const wait = new Promise(() => {})
  let current!: ReturnType<typeof useQuestPlaySession>
  function Wizard({ hold }: { hold: boolean }) {
    const session = useQuestPlaySession('quest-test', 'quest', 0, true)
    React.useLayoutEffect(() => { current = session })
    if (hold) throw wait
    return <span>game</span>
  }
  const tree = (hold: boolean) => <Suspense fallback="pending"><Wizard hold={hold} /></Suspense>
  const screen = render(tree(false))
  const onLocal = jest.fn()
  const notify = jest.fn()
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const reset = jest.fn(async () => {
    await gate
    if (outcome === 'failure') throw new Error('disk')
    return { serverDeletionPending: Promise.resolve(false) }
  })
  let resetting!: Promise<void>
  await act(async () => {
    resetting = current.resetSession(reset, onLocal, notify, notify)
    await Promise.resolve()
  })
  expect(reset).toHaveBeenCalledTimes(1)
  screen.rerender(tree(true))
  expect(screen.getByText('pending')).toBeTruthy()
  if (outcome === 'unmount') screen.unmount()
  await act(async () => { release(); await resetting })
  expect(onLocal).toHaveBeenCalledTimes(outcome === 'success' ? 1 : 0)
  expect(notify).not.toHaveBeenCalled()
  if (outcome === 'unmount') return
  screen.rerender(tree(false))
  expect(screen.getByText('game')).toBeTruthy()
  expect(current.isPlaySessionCurrent()).toBe(true)
})
