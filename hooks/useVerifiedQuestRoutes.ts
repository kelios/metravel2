import { useCallback, useEffect, useMemo, useState } from 'react';
import { useVerifiedPublicProofOnline } from '@/hooks/useVerifiedPublicProofOnline';
import type { RouteProofMap } from '@/utils/verifiedQuestRoute';

type Result = { epoch: object; state: 'ready'; rows: RouteProofMap } | { epoch: object; state: 'failed' };

export function useVerifiedQuestRoutes(enabled: boolean, selectionKey: string) {
    const connected = useVerifiedPublicProofOnline();
    const [revision, setRevision] = useState(0);
    const retry = useCallback(() => setRevision((value) => value + 1), []);
    const epoch = useMemo(() => ({ enabled, connected, revision, selectionKey }), [enabled, connected, revision, selectionKey]);
    const [result, setResult] = useState<Result>();
    // The request key changes with every filter and city. Whether the catalogue has any
    // confirmed route outlives one request, so choices do not blink while it is repeated.
    const [hasVerified, setHasVerified] = useState<boolean>();
    useEffect(() => {
        if (!enabled || !connected) return;
        const controller = new AbortController();
        let cancelled = false;
        void Promise.resolve(import('@/api/verifiedQuestRoutes')).then(({ fetchVerifiedQuestRoutes }) => fetchVerifiedQuestRoutes(controller.signal))
            .then((rows) => {
                if (cancelled) return;
                setResult({ epoch, state: 'ready', rows });
                setHasVerified(Array.from(rows.values()).some((row) => row.proof));
            })
            .catch(() => { if (!cancelled) setResult({ epoch, state: 'failed' }); });
        return () => { cancelled = true; controller.abort(); };
    }, [enabled, connected, epoch]);
    if (!enabled) return { state: 'disabled' as const, rows: undefined, hasVerified, retry };
    if (!connected) return { state: 'offline' as const, rows: undefined, hasVerified, retry };
    if (result?.epoch !== epoch) return { state: 'pending' as const, rows: undefined, hasVerified, retry };
    return { state: result.state, rows: result.state === 'ready' ? result.rows : undefined, hasVerified, retry };
}
