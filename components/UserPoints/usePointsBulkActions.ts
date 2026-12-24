import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { userPointDetailsStore } from './userPointDetailsStore';
import type { QueryClient } from '@tanstack/react-query';

import { userPointsApi } from '@/api/userPoints';
import { queryKeys } from '@/api/queryKeys';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { PointStatus, type ImportedPoint } from '@/types/userPoints';
import { useSavedPointsOwnerScope } from '@/hooks/useSavedPointsCollection';
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope';

type PointLike = { id?: unknown };
type BulkIntentKind = 'edit' | 'selected' | 'all';
type BulkIntent = Readonly<{ kind: BulkIntentKind; scope: SettingsOwnerScope; ids: readonly number[] }>;

export type BulkFailure = Readonly<{ confirmed: number; total: number; rejected: number; unconfirmed: number; notAttempted: number }>;
type BulkOutcome = { remaining: number[]; failure: BulkFailure };
type EditFields = Partial<Pick<ImportedPoint, 'status' | 'color'>>;
const BATCH_SIZE = 5;

/** Only explicit refusal statuses are definite for this request. A network
 * error, timeout, 5xx or malformed success may have committed server-side. */
function isDefiniteRefusal(error: unknown): boolean {
  const status = error && typeof error === 'object' ? (error as {status?: unknown}).status : undefined;
  return typeof status === 'number' && [400, 401, 403, 404, 405, 415, 422, 429].includes(status);
}

/** Only the exact returned ID and all requested fields acknowledge a PATCH. */
function confirmsEdit(value: unknown, id: number, updates: EditFields): boolean {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return row.id === id && Object.entries(updates).every(([key, expected]) => row[key] === expected);
}

type Params = {
  filteredPoints: PointLike[];
  queryClient: QueryClient;
};

export const usePointsBulkActions = ({ filteredPoints, queryClient }: Params) => {
  const owner = useQueryOwner();
  const scope = useSavedPointsOwnerScope(owner);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkColor, setBulkColorState] = useState<string | null>(null);
  const [bulkStatus, setBulkStatusState] = useState<PointStatus | null>(null);
  // Individual-point delete still owns its existing external busy state.
  const [otherWorking, setIsBulkWorking] = useState(false);
  const [bulkWorking, setBulkWorking] = useState(false);
  const isBulkWorking = otherWorking || bulkWorking;
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);
  const [bulkFailure, setBulkFailure] = useState<BulkFailure | null>(null);
  const recoveryIds = useRef(new Set<number>());
  const [intent, setIntent] = useState<BulkIntent | null>(null);
  const intentRef = useRef<BulkIntent | null>(null);
  const workingRef = useRef<BulkIntent | null>(null);
  const mounted = useRef(false);
  const committedSelection = useRef<{ scope: SettingsOwnerScope | null; ids: number[] } | null>(null);
  const committedEdit = useRef<{ intent: BulkIntent | null; color: string | null; status: PointStatus | null } | null>(null);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; intentRef.current = null; workingRef.current = null; };
  }, []);
  // Retire confirmations, selection and any local progress on every verified
  // owner/session change, including masked/ABA transitions.
  useLayoutEffect(() => {
    intentRef.current = null; workingRef.current = null;
    setIntent(null); setBulkWorking(false); setBulkProgress(null); setBulkFailure(null);
    recoveryIds.current.clear();
    setSelectionMode(false); setSelectedIds([]);
    setBulkColorState(null); setBulkStatusState(null);
  }, [scope]);
  useLayoutEffect(() => {
    const committed = { scope, ids: selectedIds };
    committedSelection.current = committed;
    return () => { if (committedSelection.current === committed) committedSelection.current = null; };
  }, [scope, selectedIds]);

  useLayoutEffect(() => {
    const committed = { intent, color: bulkColor, status: bulkStatus };
    committedEdit.current = committed;
    return () => { if (committedEdit.current === committed) committedEdit.current = null; };
  }, [intent, bulkColor, bulkStatus]);

  const intentCurrent = (candidate: BulkIntent | null) => Boolean(candidate && mounted.current && candidate.scope === scope
    && candidate.scope.isCurrent() && intentRef.current === candidate);
  const visibleIntent = intentCurrent(intent) ? intent : null;
  const showBulkEdit = visibleIntent?.kind === 'edit';
  const showConfirmDeleteSelected = visibleIntent?.kind === 'selected';
  const showConfirmDeleteAll = visibleIntent?.kind === 'all';

  const setIntentVisibility = useCallback((kind: BulkIntentKind, visible: boolean) => {
    if (!mounted.current || !scope?.isCurrent()) return;
    if (visible) {
      // The exact committed selection is captured when the question opens.
      const committed = committedSelection.current;
      if (isBulkWorking || workingRef.current || intentRef.current
          || !committed || committed.scope !== scope || committed.ids !== selectedIds) return;
      if (kind !== 'all' && !selectedIds.length) return;
      const next = { kind, scope, ids: [...selectedIds] };
      setBulkFailure(null);
      intentRef.current = next;
      setIntent(next);
    } else if (intent?.kind === kind && intentRef.current === intent && !workingRef.current) {
      intentRef.current = null;
      setIntent(null); setBulkFailure(null);
    }
  }, [scope, isBulkWorking, selectedIds, intent]);

  const setShowBulkEdit = useCallback((value: boolean) => setIntentVisibility('edit', value), [setIntentVisibility]);
  const setShowConfirmDeleteSelected = useCallback((value: boolean) => setIntentVisibility('selected', value), [setIntentVisibility]);
  const setShowConfirmDeleteAll = useCallback((value: boolean) => setIntentVisibility('all', value), [setIntentVisibility]);
  const setBulkColor = useCallback((value: string | null) => {
    if (intent?.kind === 'edit' && intentRef.current === intent && scope?.isCurrent() && !workingRef.current) setBulkColorState(value);
  }, [intent, scope]);
  const setBulkStatus = useCallback((value: PointStatus | null) => {
    if (intent?.kind === 'edit' && intentRef.current === intent && scope?.isCurrent() && !workingRef.current) setBulkStatusState(value);
  }, [intent, scope]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  useEffect(() => {
    if (!selectionMode || !scope?.isCurrent() || intentRef.current) return;
    const visible = new Set(
      filteredPoints
        .map((p) => Number((p as { id?: unknown })?.id))
        .filter((id) => Number.isFinite(id))
    );
    setSelectedIds((prev) => prev.filter((id) => visible.has(id) || recoveryIds.current.has(id)));
  }, [filteredPoints, selectionMode, scope]);

  const toggleSelect = useCallback((point: PointLike) => {
    if (!scope?.isCurrent() || intentRef.current || workingRef.current) return;
    const id = Number(point?.id);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    recoveryIds.current.delete(id);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, [scope]);

  const clearSelection = useCallback(() => {
    if (scope?.isCurrent() && !intentRef.current && !workingRef.current) { recoveryIds.current.clear(); setSelectedIds([]); }
  }, [scope]);

  const resetSelection = useCallback(() => {
    recoveryIds.current.clear();
    setBulkFailure(null);
    setSelectionMode(false);
    setSelectedIds([]);
    setBulkColorState(null);
    setBulkStatusState(null);
  }, []);

  const exitSelectionMode = useCallback(() => {
    if (!scope?.isCurrent() || workingRef.current) return;
    intentRef.current = null;
    setIntent(null);
    resetSelection();
  }, [scope, resetSelection]);

  const startSelectionMode = useCallback(() => {
    if (!scope?.isCurrent() || intentRef.current || workingRef.current) return;
    recoveryIds.current.clear();
    setBulkFailure(null);
    setSelectionMode(true);
    setSelectedIds([]);
  }, [scope]);

  const performIntent = useCallback(async (kind: BulkIntentKind, operation: (captured: SettingsOwnerScope, ids: number[]) => Promise<BulkOutcome | void>) => {
    if (!intent || intent.kind !== kind || intent.scope !== scope || !scope?.isCurrent()
      || intentRef.current !== intent || workingRef.current || otherWorking || !mounted.current) return;
    workingRef.current = intent;
    const captured = captureSettingsOwnerScope(owner, () => mounted.current && intent.scope.isCurrent()
      && intentRef.current === intent && workingRef.current === intent);
    if (!captured) { workingRef.current = null; return; }
    setBulkWorking(true);
    setBulkFailure(null);
    let completed = false;
    let partial: BulkOutcome | undefined;
    try {
      captured.beforeFetch();
      partial = (await operation(captured, [...intent.ids])) || undefined;
      captured.beforeFetch();
      completed = !partial;
    } catch {
      // A stale scope cannot publish local failure, retry, or cache changes.
      // A current unexpected failure is unconfirmed, never guessed successful.
      if (captured.isCurrent() && kind !== 'all') {
        partial = { remaining: [...intent.ids], failure: { confirmed: 0, total: intent.ids.length, rejected: 0, unconfirmed: intent.ids.length, notAttempted: 0 } };
      }
    } finally {
      if (workingRef.current === intent) {
        const current = captured.isCurrent();
        workingRef.current = null;
        if (current) {
          setBulkWorking(false); setBulkProgress(null);
          if (partial) {
            recoveryIds.current = new Set(partial.remaining);
            setSelectedIds(partial.remaining);
            setBulkFailure(partial.failure);
            // A new immutable intent makes old confirm callbacks inert. An explicit
            // second click may retry only failed, uncertain and undispatched IDs.
            const next = { kind, scope: intent.scope, ids: partial.remaining };
            intentRef.current = next; setIntent(next);
          } else {
            if (completed) resetSelection();
            intentRef.current = null; setIntent(null);
          }
        }
      }
    }
  }, [intent, scope, owner, otherWorking, resetSelection]);

  const runSelectedBatch = useCallback(async (captured: SettingsOwnerScope, ids: number[], execute: (id: number) => Promise<boolean>, reconcile: (confirmed: number[]) => void, reportProgress: boolean): Promise<BulkOutcome | void> => {
    let confirmed = 0;
    let rejected = 0;
    let unconfirmed = 0;
    let cacheSyncFailed = false;
    const remaining = new Set(ids);
    const allKey = queryKeys.userPointsAll(captured.owner);
    const searchKey = queryKeys.userPointsSearchAll(captured.owner);
    if (reportProgress) setBulkProgress({ current: 0, total: ids.length });
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      captured.beforeFetch();
      const chunk = ids.slice(i, i + BATCH_SIZE);
      const outcomes = await Promise.allSettled(chunk.map(async id => {
        captured.beforeFetch();
        return execute(id);
      }));
      captured.beforeFetch();
      const succeeded = chunk.filter((_, n) => {
        const outcome = outcomes[n];
        return outcome.status === 'fulfilled' && outcome.value === true;
      });
      const refused = outcomes.filter(result => result.status === 'rejected' && isDefiniteRefusal(result.reason)).length;
      rejected += refused;
      unconfirmed += chunk.length - succeeded.length - refused;
      if (succeeded.length) {
        // Prevent an already-running list fetch from overwriting confirmed local
        // receipts. Keep cache reconciliation within the captured owner's scope.
        succeeded.forEach(id => remaining.delete(id));
        confirmed += succeeded.length;
        try {
          await queryClient.cancelQueries({ queryKey: allKey });
          captured.beforeFetch();
          reconcile(succeeded);
          captured.beforeFetch();
        } catch {
          // Confirmed server IDs must never be resubmitted due to a local
          // cache/refetch failure; re-read this owner's collection instead.
          captured.beforeFetch();
          cacheSyncFailed = true;
        }
      }
      if (reportProgress) setBulkProgress({ current: confirmed, total: ids.length });
      if (succeeded.length !== chunk.length || cacheSyncFailed) break;
    }
    captured.beforeFetch();
    if (cacheSyncFailed) void queryClient.invalidateQueries({ queryKey: allKey });
    void queryClient.invalidateQueries({ queryKey: searchKey });
    if (remaining.size) {
      return { remaining: [...remaining], failure: { confirmed, total: ids.length, rejected, unconfirmed, notAttempted: remaining.size - rejected - unconfirmed } };
    }
    return undefined;
  }, [queryClient]);

  const applyBulkEdit = useCallback(async () => {
    const committed = committedEdit.current;
    if (!committed || committed.intent !== intent || committed.color !== bulkColor || committed.status !== bulkStatus) return;
    const updates: EditFields = {};
    if (bulkColor) updates.color = bulkColor;
    if (bulkStatus) updates.status = bulkStatus;
    if (!Object.keys(updates).length) return;
    await performIntent('edit', (captured, ids) => runSelectedBatch(captured, ids, async id => {
      const response = await userPointsApi.updatePoint(id, updates, captured.beforeFetch);
      return confirmsEdit(response, id, updates);
    }, confirmed => {
      userPointDetailsStore.patch(confirmed, updates);
      captured.beforeFetch();
      const selectedSet = new Set(confirmed);
      queryClient.setQueryData(queryKeys.userPointsAll(captured.owner), (prev: unknown) => {
        if (!Array.isArray(prev)) return prev;
        return prev.map((p: unknown) => {
          const item = (p ?? {}) as Record<string, unknown>;
          return selectedSet.has(Number(item.id)) ? { ...item, ...updates } : item;
        });
      });
    }, false));
  }, [bulkColor, bulkStatus, intent, performIntent, queryClient, runSelectedBatch]);

  const deleteSelected = useCallback(async () => {
    await performIntent('selected', (captured, ids) => runSelectedBatch(captured, ids, async id => {
      await userPointsApi.deleteSelectedPoint(id, captured.beforeFetch);
      return true;
    }, confirmed => {
      userPointDetailsStore.remove(confirmed);
      captured.beforeFetch();
      const selectedSet = new Set(confirmed);
      queryClient.setQueryData(queryKeys.userPointsAll(captured.owner), (prev: unknown) => {
        if (!Array.isArray(prev)) return prev;
        return prev.filter((p: unknown) => {
          const item = (p ?? {}) as Record<string, unknown>;
          return !selectedSet.has(Number(item.id));
        });
      });
    }, true));
  }, [performIntent, queryClient, runSelectedBatch]);

  const deleteAll = useCallback(async () => {
    await performIntent('all', async (captured) => {
      await userPointsApi.purgePoints(captured.beforeFetch);
      captured.beforeFetch();
      userPointDetailsStore.clear();
      captured.beforeFetch();
      queryClient.setQueryData(queryKeys.userPointsAll(captured.owner), []);
      captured.beforeFetch();
      void queryClient.invalidateQueries({ queryKey: queryKeys.userPointsSearchAll(captured.owner) });
    });
  }, [performIntent, queryClient]);

  return {
    selectionMode,
    selectedIds,
    selectedIdSet,
    showBulkEdit,
    setShowBulkEdit,
    bulkColor,
    setBulkColor,
    bulkStatus,
    setBulkStatus,
    isBulkWorking,
    setIsBulkWorking,
    bulkProgress,
    bulkFailure,
    showConfirmDeleteSelected,
    setShowConfirmDeleteSelected,
    showConfirmDeleteAll,
    setShowConfirmDeleteAll,
    startSelectionMode,
    toggleSelect,
    clearSelection,
    exitSelectionMode,
    applyBulkEdit,
    deleteSelected,
    deleteAll,
  };
};
