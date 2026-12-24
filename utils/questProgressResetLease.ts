/** Shared reset lifetime: a screen, disk queue and guest migration may all
 * be writers of the same owner/quest. Reset retires every earlier run. */
export class QuestProgressResetRetired extends Error {
    constructor() { super('Quest progress run was reset'); this.name = 'QuestProgressResetRetired' }
}
const resetWork = new Map<string, Promise<void>>()
const generations = new Map<string, { generation: number; resetRowId: number | null }>()
const keyFor = (owner: string, questId: string) => JSON.stringify([owner, questId])
export type QuestProgressRunLease = { isCurrent: () => boolean; assertCurrent: () => void; resetRowId: () => number | null }
export function captureQuestProgressRun(owner: string, questId: string): QuestProgressRunLease {
    const key = keyFor(owner, questId)
    const generation = generations.get(key)?.generation ?? 0
    const isCurrent = () => (generations.get(key)?.generation ?? 0) === generation
    return { isCurrent, assertCurrent: () => { if (!isCurrent()) throw new QuestProgressResetRetired() }, resetRowId: () => generations.get(key)?.resetRowId ?? null }
}
export function retireQuestProgressRun(owner: string, questId: string, resetRowId: number | null): void {
    const key = keyFor(owner, questId)
    generations.set(key, { generation: (generations.get(key)?.generation ?? 0) + 1, resetRowId })
}
/** Register local cleanup synchronously so a new writer cannot overtake the
 * deletion intent, or pick a just-retired disk entry before it is removed. */
export function registerQuestProgressReset(owner: string, questId: string, work: Promise<void>): void {
    const key = keyFor(owner, questId)
    const previous = resetWork.get(key)
    const tail = Promise.all([previous?.catch(() => undefined), work]).then(() => undefined)
    resetWork.set(key, tail)
    void tail.then(() => { if (resetWork.get(key) === tail) resetWork.delete(key) }, () => {
        // Failed cleanup is not proof: leave the barrier until another reset.
    })
}
export async function awaitQuestProgressReset(owner: string, questId: string): Promise<void> {
    const key = keyFor(owner, questId)
    for (;;) {
        const work = resetWork.get(key)
        if (!work) return
        await work
        if (resetWork.get(key) === work) return
    }
}
export const resetQuestProgressRunLeasesForTests = () => { generations.clear(); resetWork.clear() }
