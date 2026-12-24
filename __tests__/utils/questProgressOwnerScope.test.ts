import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiClient, ApiError } from '@/api/client'
import { withQuestProgress, updateProgress, fetchQuestProgress } from '@/api/quests'
import { useAuthStore } from '@/stores/authStore'
import { beginAuthPublication } from '@/utils/authTransition'
import { captureQuestProgressScope } from '@/utils/questProgressScope'
import { captureQuestProgressRun, retireQuestProgressRun, resetQuestProgressRunLeasesForTests } from '@/utils/questProgressResetLease'
import { claimGuestQuestProgress, clearGuestQuestClaim, loadGuestQuestProgress, resetGuestQuestClaim, saveGuestQuestProgress } from '@/utils/guestQuestProgress'

jest.mock('@/api/client', () => ({ apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn() }, ApiError: jest.requireActual('@/api/clientErrors').ApiError }))
const get = apiClient.get as jest.Mock
const post = apiClient.post as jest.Mock
const patch = apiClient.patch as jest.Mock
const owner = (id: string) => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: id })
const transition = (id: string) => {
    const publication = beginAuthPublication()!
    owner(id)
    publication.finish(true)
}
const row = { id: 21, user: 169, quest: 1, answers: {}, completed: false }
const guest = { currentIndex: 1, unlockedIndex: 1, answers: { step: 'private' }, attempts: {}, hints: {}, showMap: true }
beforeEach(async () => {
    get.mockReset(); post.mockReset(); patch.mockReset()
    resetQuestProgressRunLeasesForTests()
    await AsyncStorage.clear()
    transition('169')
})

it('rejects a stale captured A lifetime after verified A→B→A before POST/PATCH', async () => {
    const scope = captureQuestProgressScope('169')
    transition('170'); transition('169')
    await expect(updateProgress(21, { answers: { secret: 'A' } }, scope)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(fetchQuestProgress('q', scope)).rejects.toMatchObject({ name: 'AbortError' })
    expect(patch).not.toHaveBeenCalled(); expect(get).not.toHaveBeenCalled(); expect(post).not.toHaveBeenCalled()
})

it('does not convert a stale read’s 404 into a verified empty row or create a row', async () => {
    let answer!: (error: Error) => void
    get.mockImplementationOnce(() => new Promise((_resolve, reject) => { answer = reject }))
    const write = withQuestProgress('q', async () => 'bad')
    await Promise.resolve(); await Promise.resolve()
    transition('170'); transition('169')
    answer(new ApiError(404, 'Not found'))
    await expect(write).rejects.toMatchObject({ name: 'AbortError' })
    expect(post).not.toHaveBeenCalled()
})

it('does not replay a queued same-owner writer after the session is rotated', async () => {
    let answer!: (value: unknown) => void
    get.mockImplementationOnce(() => new Promise(resolve => { answer = resolve }))
    const scope = captureQuestProgressScope('169')
    const first = withQuestProgress('q', async () => 'first', { scope })
    const secondTask = jest.fn(async () => 'second')
    const second = withQuestProgress('q', secondTask, { scope })
    await Promise.resolve(); await Promise.resolve()
    transition('170'); transition('169'); answer(row)
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    await expect(second).rejects.toMatchObject({ name: 'AbortError' })
    expect(get).toHaveBeenCalledTimes(1)
    expect(secondTask).not.toHaveBeenCalled()
})

it('reset before actual POST dispatch denies the stale create', async () => {
    const scope = captureQuestProgressScope('169'), run = captureQuestProgressRun('169','q')
    get.mockRejectedValueOnce(new ApiError(404,'Not found')).mockResolvedValueOnce({ id: 1 })
    post.mockImplementationOnce(async (_path, _data, _timeout, options) => {
        retireQuestProgressRun('169','q',null)
        options.beforeFetch()
        return row
    })
    const task = jest.fn(async () => 'bad')
    await expect(withQuestProgress('q', task, { scope, run })).rejects.toMatchObject({ name: 'QuestProgressResetRetired' })
    expect(task).not.toHaveBeenCalled()
})

it('cleans the exact new row when a POST completed across reset before next writer', async () => {
    const scope = captureQuestProgressScope('169'), run = captureQuestProgressRun('169','q')
    get.mockRejectedValueOnce(new ApiError(404,'Not found')).mockResolvedValueOnce({ id: 1 })
    post.mockImplementationOnce(async (_path, _data, _timeout, options) => {
        options.beforeFetch(); retireQuestProgressRun('169','q',null); return row
    })
    const cleanupRetired = jest.fn(async () => undefined)
    const task = jest.fn(async () => 'bad')
    await expect(withQuestProgress('q', task, { scope, run, cleanupRetired })).rejects.toMatchObject({ name: 'QuestProgressResetRetired' })
    expect(task).not.toHaveBeenCalled(); expect(cleanupRetired).toHaveBeenCalledWith(21)
})

it('atomically binds guest answers to one owner and clears only the exact claim', async () => {
    await saveGuestQuestProgress('q', guest)
    const scopeA = captureQuestProgressScope('169')
    const claimA = await claimGuestQuestProgress('q','169',scopeA.isCurrent)
    expect(claimA?.progress.answers).toEqual(guest.answers)
    expect(await loadGuestQuestProgress('q')).toBeNull()
    transition('170')
    expect(await claimGuestQuestProgress('q','170',captureQuestProgressScope('170').isCurrent)).toBeNull()
    await saveGuestQuestProgress('q',{ ...guest, answers: { step: 'B' } })
    const scopeB = captureQuestProgressScope('170')
    const claimB = await claimGuestQuestProgress('q','170',scopeB.isCurrent)
    expect(claimB?.progress.answers).toEqual({ step: 'B' })
    await clearGuestQuestClaim('q','169',claimA!.id,scopeA.isCurrent)
    transition('169')
    expect((await claimGuestQuestProgress('q','169',captureQuestProgressScope('169').isCurrent))?.id).toBe(claimA!.id)
    await resetGuestQuestClaim('q','169')
    expect(await claimGuestQuestProgress('q','169',captureQuestProgressScope('169').isCurrent)).toBeNull()
    transition('170')
    expect((await claimGuestQuestProgress('q','170',captureQuestProgressScope('170').isCurrent))?.id).toBe(claimB!.id)
})

it('server 409 owner mismatch freezes only that lifetime; no automatic replay', async () => {
    const scope = captureQuestProgressScope('169')
    patch.mockRejectedValueOnce(new ApiError(409,'Owner mismatch',{ code: 'session_owner_mismatch' }))
    await expect(updateProgress(21,{ completed: true },scope)).rejects.toMatchObject({ status:409 })
    expect(scope.isCurrent()).toBe(false)
    await expect(updateProgress(21,{ completed:true },scope)).rejects.toMatchObject({ name:'AbortError' })
    expect(patch).toHaveBeenCalledTimes(1)
    transition('169')
    patch.mockResolvedValueOnce(row)
    await expect(updateProgress(21,{ completed:true },captureQuestProgressScope('169'))).resolves.toMatchObject({ id:21 })
})
