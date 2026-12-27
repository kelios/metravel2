import { act, renderHook, waitFor } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuestReviewDraft } from '@/hooks/useQuestReviewDraft'
import { useAuthStore, resetAuthStoreForTests } from '@/stores/authStore'
import { questReviewDraftStorage } from '@/utils/questReviewDraftStorage'

const asOwner = (owner: string) => {
  resetAuthStoreForTests()
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: owner })
}
const input = { rating: 5, liked: 'text', disliked: '' }
const record = { id: 1, user: 77, quest: 42, ...input }
const open = () => renderHook(({ quest, slug }) => useQuestReviewDraft(quest, slug), { initialProps: { quest: 42, slug: 'fixture' } })
const stored = () => questReviewDraftStorage.read({ owner: '77', current: () => true }, 42)

describe('useQuestReviewDraft', () => {
  beforeEach(async () => { await AsyncStorage.clear(); asOwner('77') })
  afterEach(() => jest.restoreAllMocks())

  it('restores exact rating/text after unmount, does not expose it to B, returns only to newly verified A', async () => {
    const first = await open()
    await waitFor(() => expect(first.result.current.ready).toBe(true))
    await act(() => first.result.current.edit({ rating: 5, liked: '  text  ' }))
    await first.unmount()
    expect((await stored()).draft?.liked).toBe('  text  ')
    asOwner('78')
    const second = await open()
    await waitFor(() => expect(second.result.current.ready).toBe(true))
    expect(second.result.current.value).toEqual({ rating: 0, liked: '', disliked: '' })
    await second.unmount()
    asOwner('77')
    const third = await open()
    await waitFor(() => expect(third.result.current.restored).toBe(true))
    expect(third.result.current.value).toMatchObject({ rating: 5, liked: '  text  ' })
    await third.unmount()
  })

  it('rejects a stale render submission; old A receipt cannot clear newer same-normalized B; accepted B receipt clears exact revision', async () => {
    const view = await open()
    await waitFor(() => expect(view.result.current.ready).toBe(true))
    await act(() => view.result.current.edit({ ...input, liked: ' text ' }))
    const prepareA = view.result.current.prepareSubmission
    const confirmA = prepareA(input)
    expect(confirmA).not.toBeNull()
    await act(() => view.result.current.edit({ liked: 'text' }))
    const before = (await stored()).draft
    expect(before?.liked).toBe('text')
    expect(prepareA(input)).toBeNull()
    await act(() => confirmA!(record))
    expect((await stored()).draft).toEqual(before)
    expect(view.result.current.hasDraft).toBe(true)
    const prepareB = view.result.current.prepareSubmission(input)
    expect(prepareB).not.toBeNull()
    await act(() => prepareB!({ ...record, user: 78 }))
    expect((await stored()).draft).toEqual(before)
    await act(() => prepareB!({ ...record, user: '77' as unknown as number }))
    expect((await stored()).draft).toEqual(before)
    await act(() => prepareB!({ ...record, liked: 'mismatch' }))
    expect((await stored()).draft).toEqual(before)
    await act(() => prepareB!(record))
    expect((await stored()).draft).toBeNull()
    expect(view.result.current.hasDraft).toBe(false)
    await view.unmount()
  })

  it('retires old quest callbacks at commit; preserves accepted original queued edit', async () => {
    const view = await open()
    await waitFor(() => expect(view.result.current.ready).toBe(true))
    await act(() => view.result.current.edit(input))
    const old = view.result.current
    await view.rerender({ quest: 43, slug: 'another' })
    await waitFor(() => expect(view.result.current.ready).toBe(true))
    await act(() => { old.edit({ liked: 'retired' }); old.discard() })
    expect(old.prepareSubmission(input)).toBeNull()
    expect((await stored()).draft?.liked).toBe('text')
    expect(view.result.current.value).toEqual({ rating: 0, liked: '', disliked: '' })
    await view.unmount()
  })

  it('a delayed A read cannot hydrate replacement A after A→B→A verification epochs', async () => {
    const read = jest.spyOn(questReviewDraftStorage, 'read')
    let finish!: (value: Awaited<ReturnType<typeof questReviewDraftStorage.read>>) => void
    read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const view = await open()
    await waitFor(() => expect(finish).toBeDefined())
    await act(() => asOwner('78'))
    await waitFor(() => expect(view.result.current.ready).toBe(true))
    await act(() => asOwner('77'))
    await waitFor(() => expect(view.result.current.ready).toBe(true))
    await act(() => finish({ draft: { ...input, quest: 42, revision: '00000000-0000-4000-8000-000000000001' }, envelopeRevision: null }))
    expect(view.result.current.value).toEqual({ rating: 0, liked: '', disliked: '' })
    await view.unmount()
  })

  it('unknown storage baseline keeps memory-only edits and never blindly writes/removes', async () => {
    jest.spyOn(questReviewDraftStorage, 'read').mockRejectedValueOnce(Error('quota or unavailable'))
    const replace = jest.spyOn(questReviewDraftStorage, 'replace'), clear = jest.spyOn(questReviewDraftStorage, 'clear')
    const view = await open()
    await waitFor(() => expect(view.result.current.warning).toBe(true))
    await act(() => view.result.current.edit(input))
    expect(view.result.current.value).toMatchObject(input)
    expect(view.result.current.prepareSubmission(input)).not.toBeNull()
    await act(() => { view.result.current.discard() })
    expect(replace).not.toHaveBeenCalled();expect(clear).not.toHaveBeenCalled()
    await view.unmount()
  })
})
