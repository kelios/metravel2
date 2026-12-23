import { useEffect, useRef, useState } from 'react';
import { subscribeAuthorBlock, isAuthoredByBlocked } from '@/api/blockSensitiveQueries';
import { getActiveQueryClient } from '@/api/activeQueryClient';
import { queryKeys } from '@/api/queryKeys';
import { fetchViewHistoryPage, type HistoryFilter, type HistoryPage } from '@/api/viewHistoryPage';
import { getAuthSessionGeneration } from '@/stores/authStore';
import { getSessionWriteMark } from '@/utils/authTokenStore';

type Result = { key: string; data?: HistoryPage; error?: true };

/** A short-lived, page-at-a-time read. No filter terms or results are persisted. */
export function useFilteredViewHistory(owner: string | null, filter: HistoryFilter | null, page: number, revision: number) {
    const generation = getAuthSessionGeneration();
    const mark = getSessionWriteMark();
    const [blockRevision, setBlockRevision] = useState(0);
    const visibilityGeneration = useRef(0);
    const activeRequest = useRef<AbortController | null>(null);
    const key = owner && filter ? JSON.stringify([owner, generation, mark, filter.search, filter.dateFrom, filter.dateTo, page, revision, blockRevision]) : '';
    const [result, setResult] = useState<Result>({ key: '' });
    useEffect(() => {
        if (!owner || !filter) return;
        const invalidateVisibility = () => {
            // Cancel immediately, before React schedules a rerender. A transport
            // which ignores abort cannot put an old visibility generation back.
            visibilityGeneration.current += 1;
            activeRequest.current?.abort();
            setResult({ key: '' });
            setBlockRevision(value => value + 1);
        };
        const unsubscribeBlock = subscribeAuthorBlock(invalidateVisibility);
        // Confirmation/rollback/refetched server list may settle after the
        // optimistic event, even when the effective blocked IDs are unchanged.
        const unsubscribeCache = getActiveQueryClient()?.getQueryCache().subscribe(event => {
            const blockedKey = queryKeys.myBlockedUsers(owner);
            if (event.type === 'updated' && event.action.type === 'success'
                && JSON.stringify(event.query.queryKey) === JSON.stringify(blockedKey)) invalidateVisibility();
        });
        return () => { unsubscribeBlock(); unsubscribeCache?.(); };
    }, [owner, filter]);
    useEffect(() => {
        if (!key || !owner || !filter) return;
        const controller = new AbortController();
        activeRequest.current = controller;
        const visibility = visibilityGeneration.current;
        let active = true;
        const current = () => active && !controller.signal.aborted && visibilityGeneration.current === visibility;
        fetchViewHistoryPage(owner, filter, page, controller.signal).then(data => {
            if (!current()) return;
            if (data.rows.some(isAuthoredByBlocked)) setResult({ key, error: true });
            else setResult({ key, data });
        }).catch(() => {
            if (current()) setResult({ key, error: true });
        });
        return () => { active = false; controller.abort(); if (activeRequest.current === controller) activeRequest.current = null; };
    }, [key, owner, filter, page]);
    if (!key) return { data: undefined, loading: false, error: false };
    if (result.key === key && result.data?.rows.some(isAuthoredByBlocked)) return { data: undefined, loading: false, error: true };
    return result.key === key ? { data: result.data, loading: false, error: Boolean(result.error) }
        : { data: undefined, loading: true, error: false };
}
