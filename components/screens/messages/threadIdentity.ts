import type { MessageThread, ThreadByUserResponse } from '@/api/messages';

function participants(row: MessageThread | null | undefined): string | null {
    if (!row || !Array.isArray(row.participants) || row.participants.length === 0 ||
        row.participants.some(id => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(row.participants).size !== row.participants.length) return null;
    return JSON.stringify([...row.participants].sort((a,b) => a-b));
}

export function sameThreadIdentity(left: MessageThread | null, right: MessageThread | null): boolean {
    if (!left || !right || left.id !== right.id || (left.trip_id ?? null) !== (right.trip_id ?? null)) return false;
    const ids = participants(left);
    return ids !== null && ids === participants(right);
}

export function matchesResolvedPersonalThread(row: MessageThread | null | undefined, id: number, virtual: MessageThread): boolean {
    if (!row || !Number.isSafeInteger(id) || id <= 0 || row.id !== id || row.trip_id !== null ||
        virtual.id !== -1 || virtual.participants.length !== 2) return false;
    const expected = participants(virtual);
    return expected !== null && expected === participants(row);
}

export function resolvedPersonalThreadId(result: ThreadByUserResponse | null | undefined, virtual: MessageThread): number | null {
    const id = result?.thread_id;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null;
    if (result?.thread != null && !matchesResolvedPersonalThread(result.thread, id, virtual)) return null;
    return id;
}
