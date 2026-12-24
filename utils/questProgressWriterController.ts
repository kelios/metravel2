import type { ApiQuestProgress } from '@/api/quests'
import { hasQuestProgressStarted, QuestProgressLineageMismatch, type QuestProgressSnapshot } from '@/utils/questProgressMerge'
import { captureQuestProgressRun, retireQuestProgressRun, registerQuestProgressReset, QuestProgressResetRetired, type QuestProgressRunLease } from '@/utils/questProgressResetLease'
import type { QuestProgressScope } from '@/utils/questProgressScope'

export type PendingQuestProgressData = Omit<QuestProgressSnapshot, 'skipped' | 'earlyFinish' | 'updatedAt' | 'answeredAt' | 'serverId' | 'completed'> &
    Partial<Pick<QuestProgressSnapshot, 'skipped' | 'earlyFinish' | 'updatedAt' | 'answeredAt' | 'serverId' | 'completed'>>

export type QuestWriterView = { progress: ApiQuestProgress | null; progressLoading: boolean; progressMissing: boolean; syncing: boolean }
export type QuestWriterState = QuestWriterView & {
    rowId: number | null; pending: PendingQuestProgressData | null; retryAttempt: number;
    inFlight: boolean; flushQueued: boolean; resetCount: number; resetRowId: number; resetEpoch: number; acceptedWrites: number;
}
export const emptyQuestWriterView = (loading = false): QuestWriterView => ({ progress: null, progressLoading: loading, progressMissing: false, syncing: false })
export const initialQuestWriterState = (): QuestWriterState => ({ ...emptyQuestWriterView(true), rowId: null, pending: null,
    retryAttempt: 0, inFlight: false, flushQueued: false, resetCount: 0, resetRowId: 0, resetEpoch: 0, acceptedWrites: 0 })

type Event =
    | { type: 'read'; row: ApiQuestProgress | null }
    | { type: 'readFinished' }
    | { type: 'save'; pending: PendingQuestProgressData }
    | { type: 'writeAcknowledged'; row: ApiQuestProgress; external?: boolean; sent?: PendingQuestProgressData }
    | { type: 'lineageMismatch'; row: ApiQuestProgress | null; sent: PendingQuestProgressData; lineageId: number }
    | { type: 'startFlush' } | { type: 'queueFlush' } | { type: 'finishFlush' }
    | { type: 'retry' } | { type: 'resetRetry' }
    | { type: 'reset'; rowId: number | null; epoch: number }
    | { type: 'resetConfirmed' }

/** No clock, React, I/O or global identity in the state reducer. */
export function reduceQuestWriter(state: QuestWriterState, event: Event): QuestWriterState {
    switch (event.type) {
        case 'read': {
            const rowId = event.row?.id ?? state.rowId
            return { ...state, progress: event.row ?? state.progress, rowId, progressMissing: !rowId }
        }
        case 'readFinished': return { ...state, progressLoading: false }
        case 'save': return { ...state, pending: event.pending }
        case 'writeAcknowledged': return { ...state, rowId: event.row.id, progress: event.row, progressMissing: false,
            acceptedWrites: state.acceptedWrites + 1, retryAttempt: event.external ? state.retryAttempt : 0,
            pending: event.sent && state.pending === event.sent ? null : state.pending }
        case 'lineageMismatch': return { ...state, rowId: event.row?.id ?? null, progress: event.row, progressMissing: !event.row, retryAttempt: 0,
            pending: state.pending === event.sent || state.pending?.serverId === event.lineageId ? null : state.pending }
        case 'startFlush': return { ...state, inFlight: true, syncing: true }
        case 'queueFlush': return { ...state, flushQueued: true }
        case 'finishFlush': return { ...state, inFlight: false, syncing: false, flushQueued: false }
        case 'retry': return { ...state, retryAttempt: state.retryAttempt + 1 }
        case 'resetRetry': return { ...state, retryAttempt: 0 }
        case 'reset': return { ...state, pending: null, retryAttempt: 0, flushQueued: false, resetCount: state.resetCount + 1,
            resetRowId: Math.max(state.resetRowId, event.rowId ?? 0), resetEpoch: event.rowId ? state.resetEpoch : Math.max(state.resetEpoch, event.epoch),
            rowId: null, progress: null }
        case 'resetConfirmed': return { ...state, progressMissing: true }
    }
}

export type QuestWriterEffects = {
    read: (questId: string, scope: QuestProgressScope) => Promise<ApiQuestProgress | null>
    push: (questId: string, data: PendingQuestProgressData, scope: QuestProgressScope, run: QuestProgressRunLease) => Promise<ApiQuestProgress>
    settleDeletions: (questId: string, owner: string, scope: QuestProgressScope) => Promise<boolean>
    subscribeWrites: (listener: (questId: string, progress: ApiQuestProgress, epoch: number | undefined, owner: string) => void) => () => void
    dequeue: (questId: string, owner: string, lineageId?: number, scope?: QuestProgressScope, run?: QuestProgressRunLease) => Promise<void>
    dequeueDelivered: (questId: string, progress: ApiQuestProgress, owner: string, scope: QuestProgressScope, run: QuestProgressRunLease) => Promise<void>
    dropEnded: (questId: string, owner: string, serverId: number | null, scope: QuestProgressScope, run: QuestProgressRunLease) => Promise<void>
    enqueue: (questId: string, data: PendingQuestProgressData, owner: string, run: QuestProgressRunLease) => Promise<boolean | void>
    deliverOrEnqueue: (questId: string, data: PendingQuestProgressData, owner: string, scope: QuestProgressScope, run: QuestProgressRunLease) => Promise<void>
    deleteOrEnqueue: (questId: string, id: number, owner: string, scope: QuestProgressScope) => Promise<boolean>
    syncCompletion: (questId: string, owner: string, completed: boolean) => void
    currentWriteEpoch: () => number
    resetGuestClaim: (questId: string, owner: string) => Promise<void>
    clock: { set: (run: () => void, delay: number) => ReturnType<typeof setTimeout>; clear: (id: ReturnType<typeof setTimeout>) => void }
    online: () => boolean
    warn: (message: string, error: unknown) => void
}

const DEBOUNCE_MS = 2000
const MAX_RETRY_MS = 60 * 1000

/** Single committed owner + quest activation. Only its subscription publishes
 * to React; all callbacks, timers and pending snapshots retain this identity. */
export function createQuestProgressWriter(questId: string, scope: QuestProgressScope, effects: QuestWriterEffects, publish: (view: QuestWriterView) => void) {
    let state = initialQuestWriterState()
    let run = captureQuestProgressRun(scope.owner, questId)
    let active = true
    let unsubscribe: (() => void) | undefined
    let debounce: ReturnType<typeof setTimeout> | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    const usable = () => active && scope.isCurrent()
    const update = (event: Event) => {
        const prior = state
        state = reduceQuestWriter(state, event)
        if (usable() && (prior.progress !== state.progress || prior.progressLoading !== state.progressLoading ||
            prior.progressMissing !== state.progressMissing || prior.syncing !== state.syncing)) {
            const { progress, progressLoading, progressMissing, syncing } = state
            publish({ progress, progressLoading, progressMissing, syncing })
        }
    }
    const clearTimers = () => {
        if (debounce !== null) effects.clock.clear(debounce)
        if (retry !== null) effects.clock.clear(retry)
        debounce = retry = null
    }
    const scheduleRetry = () => {
        if (!usable()) return
        if (retry !== null) effects.clock.clear(retry)
        const delay = Math.min(DEBOUNCE_MS * 2 ** state.retryAttempt, MAX_RETRY_MS)
        update({ type: 'retry' })
        retry = effects.clock.set(() => { retry = null; void flush() }, delay)
    }
    const flush = async (): Promise<void> => {
        clearTimers()
        const pending = state.pending
        if (!usable() || !pending || (!state.rowId && !hasQuestProgressStarted(pending))) return
        if (state.inFlight) { update({ type: 'queueFlush' }); return }
        update({ type: 'startFlush' })
        const startedRun = run
        const resetAtStart = state.resetCount
        const notReset = () => startedRun.isCurrent() && state.resetCount === resetAtStart
        let saved = false
        try {
            const updated = await effects.push(questId, pending, scope, startedRun)
            if (!notReset() || !scope.isCurrent()) return
            saved = true
            void effects.dequeueDelivered(questId, updated, scope.owner, scope, startedRun)
            update({ type: 'writeAcknowledged', row: updated, sent: pending })
        } catch (error) {
            if (notReset() && scope.isCurrent() && error instanceof QuestProgressLineageMismatch) {
                void effects.dequeue(questId, scope.owner, error.lineageId, scope, startedRun)
                update({ type: 'lineageMismatch', row: error.current, sent: pending, lineageId: error.lineageId })
                return
            }
            // Old owner's snapshot is durable, but no stale lifetime can retry it.
            if (notReset() && !(error instanceof QuestProgressResetRetired)) void effects.enqueue(questId, pending, scope.owner, startedRun)
            effects.warn('Could not save quest progress to server, will retry:', error)
            if (notReset()) scheduleRetry()
        } finally {
            const again = saved && state.flushQueued && !!state.pending
            update({ type: 'finishFlush' })
            if (again && usable()) void flush()
        }
    }
    const flushPendingNow = () => {
        if (!usable() || !state.pending) return
        update({ type: 'resetRetry' })
        void flush()
    }
    const start = () => {
        if (!usable()) return
        unsubscribe = effects.subscribeWrites((id, progress, epoch, owner) => {
            if (!usable() || state.inFlight || id !== questId || owner !== scope.owner) return
            if (progress.id <= state.resetRowId || (typeof epoch === 'number' && epoch <= state.resetEpoch)) return
            update({ type: 'writeAcknowledged', row: progress, external: true })
        })
        const readRun = run
        const resetAtRead = state.resetCount, acceptedAtRead = state.acceptedWrites
        void effects.settleDeletions(questId, scope.owner, scope)
            .then(settled => settled && usable() ? effects.read(questId, scope) : undefined)
            .then(data => {
                if (!usable() || !readRun.isCurrent() || data === undefined || state.resetCount !== resetAtRead || state.acceptedWrites !== acceptedAtRead) return
                update({ type: 'read', row: data })
                if (state.progressMissing || data?.completed === false) effects.syncCompletion(questId, scope.owner, false)
                void effects.dropEnded(questId, scope.owner, state.rowId, scope, readRun)
                flushPendingNow()
            })
            .catch(error => { if (usable()) effects.warn('Could not load quest progress from server:', error) })
            .finally(() => { if (usable()) update({ type: 'readFinished' }) })
    }
    const saveProgress = (data: PendingQuestProgressData) => {
        if (!usable() || !run.isCurrent()) return
        update({ type: 'save', pending: data })
        if (!state.rowId && !hasQuestProgressStarted(data)) return
        if (debounce !== null) effects.clock.clear(debounce)
        debounce = effects.clock.set(() => { debounce = null; void flush() }, DEBOUNCE_MS)
    }
    const resetProgress = async (runServerId = 0): Promise<boolean> => {
        if (!usable()) return false
        clearTimers()
        const id = state.rowId ?? (runServerId > 0 ? runServerId : null)
        retireQuestProgressRun(scope.owner, questId, id)
        run = captureQuestProgressRun(scope.owner, questId)
        update({ type: 'reset', rowId: id, epoch: effects.currentWriteEpoch() })
        // Clear only the captured owner. Do not select the ambient account.
        const resetAtStart = state.resetCount
        const cleanup = Promise.all([effects.dequeue(questId, scope.owner), effects.resetGuestClaim(questId, scope.owner)])
        // Persist deletion intent before permitting a subsequent writer. The
        // controller's transport and the durable queue wait on the same gate.
        const deletion = cleanup.then(() => id ? effects.deleteOrEnqueue(questId, id, scope.owner, scope) : true)
        registerQuestProgressReset(scope.owner, questId, deletion.then(() => undefined))
        if (id) effects.syncCompletion(questId, scope.owner, false)
        let deleted: boolean
        try { deleted = await deletion } catch (error) {
            effects.warn('Could not persist quest reset:', error)
            return true
        }
        if (!id) return false
        if (deleted && usable() && state.resetCount === resetAtStart && !state.rowId) update({ type: 'resetConfirmed' })
        return !deleted
    }
    const stop = () => {
        if (!active) return
        active = false
        unsubscribe?.()
        clearTimers()
        const pending = state.pending
        if (!pending || !run.isCurrent() || (!state.rowId && !hasQuestProgressStarted(pending))) return
        // The lifetime of the screen and of the transport are deliberately
        // different: navigation may deliver to the same verified owner, logout may not.
        if (!scope.isCurrent() || !effects.online() || state.inFlight) {
            void effects.enqueue(questId, pending, scope.owner, run)
        } else {
            void effects.deliverOrEnqueue(questId, pending, scope.owner, scope, run)
        }
    }
    return { start, stop, saveProgress, resetProgress, flushPendingNow }
}
