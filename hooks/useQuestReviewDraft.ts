import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useVerifiedOwnerSession, verifiedOwnerId, getVerifiedOwnerSession } from '@/utils/verifiedOwnerSession'
import {
  EMPTY_QUEST_REVIEW_DRAFT, newQuestReviewDraftVersion, newQuestReviewStorageRevision, questReviewDraftStorage,
  validQuestReviewOwner, validQuestReviewTarget,
  type QuestReviewDraft, type QuestReviewDraftVersion,
} from '@/utils/questReviewDraftStorage'
import type { QuestReviewRecord } from '@/api/questReview'

type Snapshot = { ready: boolean; draft: QuestReviewDraftVersion | null; restored: boolean; warning: boolean }
const EMPTY: Snapshot = { ready: false, draft: null, restored: false, warning: false }
type Lease = { session: string; owner: string; quest: number; slug: string; live: boolean; baselineKnown: boolean; envelopeRevision: string | null }
const hasContent = (draft: QuestReviewDraftVersion | null) => !!draft && (draft.rating > 0 || !!draft.liked || !!draft.disliked)
const aliveSession = (lease: Lease) => getVerifiedOwnerSession() === lease.session
const sameInput = (draft: QuestReviewDraftVersion, input: QuestReviewDraft) =>
  draft.rating === input.rating && draft.liked.trim() === input.liked && draft.disliked.trim() === input.disliked
const matchesReceipt = (record: QuestReviewRecord, owner: string, quest: number, input: QuestReviewDraft) =>
  Number.isSafeInteger(record?.id) && record.id > 0 && Number.isSafeInteger(record.user) && record.user > 0 && String(record.user) === owner && record.quest === quest &&
  record.rating === input.rating && record.liked === input.liked && record.disliked === input.disliked

export function useQuestReviewDraft(quest: number | undefined, slug: string) {
  const session = useVerifiedOwnerSession()
  const owner = verifiedOwnerId(session)
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY)
  const current = useRef<Snapshot>(EMPTY)
  const active = useRef<Lease | null>(null)
  // A new lease is issued at COMMIT, not a render that React may abandon.
  // Accepted storage operations can finish after a same-owner navigation,
  // but no retained callback can accept a new edit after its lease retires.
  const live = useCallback((lease: Lease) => lease.live && active.current === lease && aliveSession(lease), [])
  const publish = useCallback((lease: Lease, next: Snapshot) => {
    if (!live(lease)) return
    current.current = next
    setSnapshot(next)
  }, [live])
  useLayoutEffect(() => {
    current.current = EMPTY
    setSnapshot(EMPTY)
    if (!session || !validQuestReviewOwner(owner) || !validQuestReviewTarget(quest) || !slug) return
    const lease: Lease = { session, owner, quest, slug, live: true, baselineKnown: false, envelopeRevision: null }
    active.current = lease
    const scope = { owner, current: () => aliveSession(lease) }
    void questReviewDraftStorage.read(scope, quest).then(
      ({ draft, envelopeRevision }) => {
        if (!live(lease)) return
        lease.baselineKnown = true
        lease.envelopeRevision = envelopeRevision
        publish(lease, { ready: true, draft, restored: hasContent(draft), warning: false })
      },
      () => publish(lease, { ...EMPTY, ready: true, warning: true }),
    )
    return () => { lease.live = false; if (active.current === lease) active.current = null }
  }, [session, owner, quest, slug, live, publish])
  // Bind all returned callbacks to the committed lease captured by this render.
  const lease = active.current
  const ready = !!lease && lease.session === session && lease.quest === quest && lease.slug === slug &&
    live(lease) && snapshot.ready
  const available = !!session && validQuestReviewOwner(owner) && validQuestReviewTarget(quest) && !!slug
  const warn = (activation: Lease) => publish(activation, { ...current.current, warning: true })
  const observeSave = (activation: Lease, result: Promise<boolean>) => {
    void result.then(ok => { if (!ok) warn(activation) }, () => warn(activation))
  }
  const edit = (patch: Partial<QuestReviewDraft>) => {
    if (!lease || !ready || !live(lease) || !current.current.ready) return
    const before = current.current.draft
    const next = newQuestReviewDraftVersion(lease.quest, { ...EMPTY_QUEST_REVIEW_DRAFT, ...before, ...patch })
    publish(lease, { ...current.current, draft: next, restored: false })
    const scope = { owner: lease.owner, current: () => aliveSession(lease) }
    if (!lease.baselineKnown) return
    const expected = { record: before?.revision ?? null, envelope: lease.envelopeRevision }
    const envelopeRevision = newQuestReviewStorageRevision()
    lease.envelopeRevision = envelopeRevision
    observeSave(lease, questReviewDraftStorage.replace(scope, lease.quest, expected, next, envelopeRevision))
  }
  const discard = () => {
    if (!lease || !ready || !live(lease) || !current.current.ready || !current.current.draft) return false
    const before = current.current.draft
    if (snapshot.draft?.revision !== before.revision) return false
    publish(lease, { ...current.current, draft: null, restored: false })
    const scope = { owner: lease.owner, current: () => aliveSession(lease) }
    if (lease.baselineKnown) {
      const envelopeRevision = newQuestReviewStorageRevision()
      lease.envelopeRevision = envelopeRevision
      observeSave(lease, questReviewDraftStorage.clear(scope, lease.quest, before.revision, envelopeRevision))
    }
    return true
  }
  // Invoked only inside the actually accepted POST path. Normalize comparison
  // against the *current* editable revision, never a captured stale render.
  const prepareSubmission = (input: QuestReviewDraft) => {
    if (!lease || !ready || !live(lease) || !current.current.ready) return null
    const before = current.current.draft
    if (!before || snapshot.draft?.revision !== before.revision || !sameInput(before, input)) return null
    return (record: QuestReviewRecord) => {
      if (!aliveSession(lease) || !matchesReceipt(record, lease.owner, lease.quest, input)) return
      const scope = { owner: lease.owner, current: () => aliveSession(lease) }
      if (lease.baselineKnown) {
        const envelopeRevision = newQuestReviewStorageRevision()
        if (live(lease) && current.current.draft?.revision === before.revision) lease.envelopeRevision = envelopeRevision
        observeSave(lease, questReviewDraftStorage.clear(scope, lease.quest, before.revision, envelopeRevision))
      }
      if (live(lease) && current.current.draft?.revision === before.revision) {
        publish(lease, { ...current.current, draft: null, restored: false })
      }
    }
  }
  return {
    ready, available,
    value: ready && snapshot.draft ? snapshot.draft : EMPTY_QUEST_REVIEW_DRAFT,
    restored: ready && snapshot.restored,
    warning: ready && snapshot.warning,
    hasDraft: ready && hasContent(snapshot.draft),
    edit, discard, prepareSubmission,
    // Picker promises and confirmed upload work must belong to this committed
    // activation even before React processes an external auth-store update.
    canUseEphemeralSelection: () => !!lease && ready && live(lease) && current.current.ready,
    isCurrentReceipt: (record: QuestReviewRecord, input: QuestReviewDraft) =>
      !!lease && ready && live(lease) && matchesReceipt(record, lease.owner, lease.quest, input),
  }
}
