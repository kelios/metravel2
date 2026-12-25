import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { userPointDetailsStore } from './userPointDetailsStore';
import type { QueryClient } from '@tanstack/react-query';

import { userPointsApi } from '@/api/userPoints';
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest';
import { queryKeys } from '@/api/queryKeys';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { PointStatus, isPointRetryReceipt, type ImportedPoint } from '@/types/userPoints';
import { useSavedPointsOwnerScope } from '@/hooks/useSavedPointsCollection';
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope';

type PointLike = { id?: unknown };
export type BulkMenuScope = Readonly<{ isCurrent: () => boolean }>;
export type PartialDeleteResult = Readonly<{ confirmed: number; unconfirmed: number; notAttempted: number }>;
const pointId = (value: unknown) => typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
const validPointId = (id: number) => Number.isSafeInteger(id) && id > 0;
export type BulkEditFailure = Readonly<{ confirmed: number; total: number; rejected: number; unconfirmed: number; notAttempted: number }>;
type EditFields = Partial<Pick<ImportedPoint, 'status' | 'color'>>;
type EditOutcome = Readonly<{ remaining: number[]; failure: BulkEditFailure }>;
const confirmsEdit = (value: unknown, id: number, updates: EditFields) => {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return row.id === id && Object.entries(updates).every(([key, expected]) => row[key] === expected);
};
const isDefiniteRefusal = (error: unknown) => {
  if (isExpectedOwnerMismatch(error)) return true;
  const status = error && typeof error === 'object' ? (error as {status?: unknown}).status : undefined;
  return typeof status === 'number' && [400, 401, 403, 404, 405, 415, 422, 429].includes(status);
};
type BulkIntentKind = 'edit' | 'selected' | 'all';
type BulkIntent = Readonly<{ kind: BulkIntentKind; scope: SettingsOwnerScope; ids: readonly number[] }>;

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
  const [otherWorking, setOtherWorking] = useState(false);
  const otherWorkingRef = useRef(false);
  const [workingEpoch, setWorkingEpoch] = useState(0);
  const workingEpochRef = useRef(0);
  const [bulkWorking, setBulkWorking] = useState(false);
  const isBulkWorking = otherWorking || bulkWorking;
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);
  const [partialDelete, setPartialDelete] = useState<{scope: SettingsOwnerScope; result: PartialDeleteResult} | null>(null);
  const partialDeleteResult = partialDelete?.scope === scope && scope?.isCurrent() ? partialDelete.result : null;
  const [editFailure, setEditFailure] = useState<{scope: SettingsOwnerScope; result: BulkEditFailure} | null>(null);
  const bulkEditFailure = editFailure?.scope === scope && scope?.isCurrent() ? editFailure.result : null;
  const [intent, setIntent] = useState<BulkIntent | null>(null);
  const intentRef = useRef<BulkIntent | null>(null);
  const workingRef = useRef<BulkIntent | null>(null);
  // Preserve uncertainty even if the warning/confirmation is dismissed and
  // the user reselects an ID, until an authoritative current-owner read or
  // exact mutation receipt resolves it. Never replay a mutation automatically.
  const uncertainIds = useRef(new Set<number>());
  const mounted = useRef(false);
  const committedSelection = useRef<{ scope: SettingsOwnerScope | null; ids: number[]; visible: ReadonlySet<number> } | null>(null);
  const visibleIds = useMemo(() => new Set(filteredPoints.map(p => pointId(p?.id)).filter(validPointId)), [filteredPoints]);
  const selectionVisible = selectedIds.every(id => visibleIds.has(id));
  const committedEdit = useRef<{ intent: BulkIntent | null; color: string | null; status: PointStatus | null } | null>(null);
  const committedMenuScope = useRef<BulkMenuScope | null>(null);
  const setIsBulkWorking = useCallback((value: boolean) => {
    if (otherWorkingRef.current !== value) {
      committedMenuScope.current = null;
      // Even a job that starts and settles within one render retires old actions.
      workingEpochRef.current += 1;
      setWorkingEpoch(workingEpochRef.current);
    }
    otherWorkingRef.current = value;
    setOtherWorking(value);
  }, []);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; intentRef.current = null; workingRef.current = null; committedMenuScope.current = null; };
  }, []);
  // Retire confirmations, selection and any local progress on every verified
  // owner/session change, including masked/ABA transitions.
  useLayoutEffect(() => {
    intentRef.current = null; workingRef.current = null; committedMenuScope.current = null;
    uncertainIds.current = new Set<number>();
    setIntent(null); setBulkWorking(false); setBulkProgress(null); setPartialDelete(null); setEditFailure(null);
    setSelectionMode(false); setSelectedIds([]);
    setBulkColorState(null); setBulkStatusState(null);
  }, [scope]);
  useLayoutEffect(() => {
    const committed = { scope, ids: selectedIds, visible: visibleIds };
    committedSelection.current = committed;
    return () => { if (committedSelection.current === committed) committedSelection.current = null; };
  }, [scope, selectedIds, visibleIds]);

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

  // A menu item may run after the iOS sheet's dismiss animation. Bind it to
  // the exact committed selection, owner session, and idle render that opened it.
  const menuScope = useMemo((): BulkMenuScope | null => {
    if (!scope || !selectionMode || !selectedIds.length || !selectionVisible || isBulkWorking || visibleIntent || partialDeleteResult) return null;
    const snapshot: BulkMenuScope = {
      isCurrent: () => mounted.current && scope.isCurrent() && committedMenuScope.current === snapshot
        && workingEpochRef.current === workingEpoch
        && committedSelection.current?.scope === scope && committedSelection.current?.ids === selectedIds
        && selectedIds.every(id => committedSelection.current?.visible.has(id))
        && !otherWorkingRef.current && !workingRef.current && !intentRef.current,
    };
    return snapshot;
  }, [scope, selectionMode, selectedIds, selectionVisible, isBulkWorking, visibleIntent, workingEpoch, partialDeleteResult]);
  useLayoutEffect(() => {
    committedMenuScope.current = menuScope;
    return () => { if (committedMenuScope.current === menuScope) committedMenuScope.current = null; };
  }, [menuScope]);

  const setIntentVisibility = useCallback((kind: BulkIntentKind, visible: boolean) => {
    if (!mounted.current || !scope?.isCurrent()) return;
    if (visible) {
      // The exact committed selection is captured when the question opens.
      const committed = committedSelection.current;
      if (partialDeleteResult || isBulkWorking || workingRef.current || intentRef.current
          || otherWorkingRef.current || !committed || committed.scope !== scope || committed.ids !== selectedIds) return;
      if (kind !== 'all' && (!selectedIds.length || !selectedIds.every(id => committed.visible.has(id)))) return;
      const next = { kind, scope, ids: [...selectedIds] };
      committedMenuScope.current = null;
      intentRef.current = next;
      setEditFailure(null);
      setIntent(next);
    } else if (intent?.kind === kind && intentRef.current === intent && !workingRef.current) {
      intentRef.current = null;
      setIntent(null);
      setEditFailure(null);
    }
  }, [scope, isBulkWorking, selectedIds, intent, partialDeleteResult]);

  const setShowBulkEdit = useCallback((value: boolean) => setIntentVisibility('edit', value), [setIntentVisibility]);
  const setShowConfirmDeleteSelected = useCallback((value: boolean) => setIntentVisibility('selected', value), [setIntentVisibility]);
  const setShowConfirmDeleteAll = useCallback((value: boolean) => setIntentVisibility('all', value), [setIntentVisibility]);
  const setBulkColor = useCallback((value: string | null) => {
    if (intent?.kind === 'edit' && intentRef.current === intent && scope?.isCurrent() && !workingRef.current && !bulkEditFailure) setBulkColorState(value);
  }, [intent, scope, bulkEditFailure]);
  const setBulkStatus = useCallback((value: PointStatus | null) => {
    if (intent?.kind === 'edit' && intentRef.current === intent && scope?.isCurrent() && !workingRef.current && !bulkEditFailure) setBulkStatusState(value);
  }, [intent, scope, bulkEditFailure]);

  const closePartialDeleteResult = useCallback(() => {
    if (scope?.isCurrent() && partialDelete?.scope === scope) {
      setPartialDelete(current => current === partialDelete ? null : current);
    }
  }, [scope, partialDelete]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Prune at commit, not in a passive effect: the iOS dismiss callback
  // must not open a confirmation for a point the committed filter has hidden.
  useLayoutEffect(() => {
    if (!selectionMode || !scope?.isCurrent() || selectionVisible || workingRef.current || intentRef.current?.kind === 'all' || bulkEditFailure) return;
    committedMenuScope.current = null;
    if (intentRef.current) { intentRef.current = null; setIntent(null); }
    setSelectedIds(prev => prev.every(id => visibleIds.has(id)) ? prev : prev.filter(id => visibleIds.has(id)));
  }, [visibleIds, selectionMode, scope, selectionVisible, bulkEditFailure]);

  const toggleSelect = useCallback((point: PointLike) => {
    if (!scope?.isCurrent() || intentRef.current || workingRef.current) return;
    const id = pointId(point?.id);
    if (!validPointId(id) || !committedSelection.current?.visible.has(id)) return;
    committedMenuScope.current = null;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, [scope]);

  const clearSelection = useCallback(() => {
    if (scope?.isCurrent() && !intentRef.current && !workingRef.current) {
      committedMenuScope.current = null;
      setSelectedIds([]);
    }
  }, [scope]);

  const resetSelection = useCallback(() => {
    committedMenuScope.current = null;
    setSelectionMode(false);
    setSelectedIds([]);
    setBulkColorState(null);
    setBulkStatusState(null);
    setEditFailure(null);
  }, []);

  const exitSelectionMode = useCallback(() => {
    if (!scope?.isCurrent() || workingRef.current) return;
    intentRef.current = null;
    setIntent(null);
    resetSelection();
  }, [scope, resetSelection]);

  const startSelectionMode = useCallback(() => {
    if (!scope?.isCurrent() || intentRef.current || workingRef.current) return;
    committedMenuScope.current = null;
    setSelectionMode(true);
    setSelectedIds([]);
  }, [scope]);

  const performIntent = useCallback(async (kind: BulkIntentKind, operation: (captured: SettingsOwnerScope, ids: number[]) => Promise<void | EditOutcome>) => {
    if (!intent || intent.kind !== kind || intent.scope !== scope || !scope?.isCurrent()
      || intentRef.current !== intent || workingRef.current || otherWorking || otherWorkingRef.current || !mounted.current
      || (kind !== 'all' && !intent.ids.every(id => committedSelection.current?.visible.has(id)))) return;
    committedMenuScope.current = null;
    workingRef.current = intent;
    const captured = captureSettingsOwnerScope(owner, () => mounted.current && intent.scope.isCurrent()
      && intentRef.current === intent && workingRef.current === intent);
    if (!captured) { workingRef.current = null; return; }
    setBulkWorking(true);
    let completed = false;
    let editOutcome: EditOutcome | undefined;
    try {
      captured.beforeFetch();
      editOutcome = (await operation(captured, [...intent.ids])) || undefined;
      captured.beforeFetch();
      completed = !editOutcome;
    } catch {
      // Preserve current-owner failure behavior. A partial batch may have
      // committed on the server; do not pretend rollback or continue dispatch.
    } finally {
      if (workingRef.current === intent) {
        const current = captured.isCurrent();
        workingRef.current = null;
        if (current) {
          setBulkWorking(false); setBulkProgress(null);
          if (editOutcome && kind === 'edit') {
            // Retire old confirm callbacks. Explicit retry is scoped to the
            // remaining IDs and exact frozen fields; hidden points cannot retry.
            const next = {kind, scope: intent.scope, ids: editOutcome.remaining};
            setSelectedIds(editOutcome.remaining);
            setEditFailure({scope: intent.scope, result: editOutcome.failure});
            intentRef.current = next;
            setIntent(next);
          }
          if (completed) resetSelection();
          // Edit failure remains open for explicit retry, as before. Delete
          // failures retire the confirmation and require a fresh decision.
          if (completed || kind !== 'edit') { intentRef.current = null; setIntent(null); }
        }
      }
    }
  }, [intent, scope, owner, otherWorking, resetSelection]);

  const applyBulkEdit = useCallback(async () => {
    const committed = committedEdit.current;
    if (!committed || committed.intent !== intent || committed.color !== bulkColor || committed.status !== bulkStatus) return;
    const updates: EditFields = {};
    if (bulkColor) updates.color = bulkColor;
    if (bulkStatus) updates.status = bulkStatus;
    if (!Object.keys(updates).length) return;
    await performIntent('edit', async (captured, ids) => {
      const remaining = new Set(ids);
      const uncertain = uncertainIds.current;
      let rejected = 0;
      let unconfirmed = 0;
      let cacheSyncFailed = false;
      const pinsKey = queryKeys.userPointsAll(captured.owner);
      const searchKey = queryKeys.userPointsSearchAll(captured.owner);
      for (let i = 0; i < ids.length; i += 5) {
        captured.beforeFetch();
        const chunk = ids.slice(i, i + 5);
        const outcomes = await Promise.allSettled(chunk.map(async id => {
          captured.beforeFetch();
          if (uncertain.has(id)) {
            const row = await userPointsApi.readPointForBulkRetry(id, captured.beforeFetch, captured.owner);
            captured.beforeFetch();
            if (!isPointRetryReceipt(row, id)) return 'uncertain' as const;
            uncertain.delete(id);
            if (confirmsEdit(row, id, updates)) return 'confirmed' as const;
          }
          // Mark uncertainty before dispatch; only an exact receipt or a
          // definite refusal can settle this. A failed verification above
          // deliberately never enters the mutation transport.
          uncertain.add(id);
          try {
            const response = await userPointsApi.updatePoint(id, updates, captured.beforeFetch, captured.owner);
            captured.beforeFetch();
            if (confirmsEdit(response, id, updates)) {
              uncertain.delete(id);
              return 'confirmed' as const;
            }
            return 'uncertain' as const;
          } catch (error) {
            captured.beforeFetch();
            if (isDefiniteRefusal(error)) {
              uncertain.delete(id);
              return 'rejected' as const;
            }
            return 'uncertain' as const;
          }
        }));
        captured.beforeFetch();
        const confirmedChunk = chunk.filter((_, n) => {
          const outcome = outcomes[n];
          return outcome.status === 'fulfilled' && outcome.value === 'confirmed';
        });
        const refused = outcomes.filter(outcome => outcome.status === 'fulfilled' && outcome.value === 'rejected').length;
        rejected += refused;
        unconfirmed += chunk.length - confirmedChunk.length - refused;
        confirmedChunk.forEach(id => remaining.delete(id));
        if (confirmedChunk.length) {
          try {
            await Promise.all([
              queryClient.cancelQueries({ queryKey: pinsKey, exact: true }),
              queryClient.cancelQueries({ queryKey: searchKey }),
            ]);
            captured.beforeFetch();
            userPointDetailsStore.patch(confirmedChunk, updates, captured.owner);
            captured.beforeFetch();
            const selectedSet = new Set(confirmedChunk);
            const patchConfirmed = (prev: unknown) => Array.isArray(prev) ? prev.map((p: unknown) => {
              const item = (p ?? {}) as Record<string, unknown>;
              return selectedSet.has(pointId(item.id)) ? { ...item, ...updates } : p;
            }) : prev;
            queryClient.setQueryData(pinsKey, patchConfirmed);
            captured.beforeFetch();
            queryClient.setQueriesData({ queryKey: searchKey }, patchConfirmed);
            captured.beforeFetch();
          } catch {
            // Server receipts remain confirmed even if local reconciliation
            // fails. Re-read, never include these IDs in a retry.
            captured.beforeFetch();
            cacheSyncFailed = true;
          }
        }
        if (confirmedChunk.length !== chunk.length || cacheSyncFailed) break;
      }
      captured.beforeFetch();
      // Query invalidation is secondary to the receipts. Neither a failed
      // refresh nor a stale scope can turn a confirmed PATCH into a retry.
      try {
        if (remaining.size || cacheSyncFailed) {
          void queryClient.invalidateQueries({queryKey: pinsKey, exact: true, refetchType: cacheSyncFailed ? 'active' : 'none'}).catch(() => undefined);
          captured.beforeFetch();
        }
        void queryClient.invalidateQueries({queryKey: searchKey, refetchType: remaining.size && !cacheSyncFailed ? 'none' : 'active'}).catch(() => undefined);
      } catch {
        captured.beforeFetch();
      }
      captured.beforeFetch();
      if (remaining.size) return {
        remaining: [...remaining],
        failure: {confirmed: ids.length - remaining.size, total: ids.length, rejected, unconfirmed, notAttempted: remaining.size - rejected - unconfirmed},
      };
      return undefined;
    });
  }, [bulkColor, bulkStatus, intent, performIntent, queryClient]);

  const deleteSelected = useCallback(async () => {
    await performIntent('selected', async (captured, ids) => {
      setBulkProgress({ current: 0, total: ids.length });
      const batchSize = 5;
      const confirmed = new Set<number>();
      const uncertain = uncertainIds.current;
      const pinsKey = queryKeys.userPointsAll(captured.owner);
      const searchKey = queryKeys.userPointsSearchAll(captured.owner);
      for (let i = 0; i < ids.length; i += batchSize) {
        captured.beforeFetch();
        const chunk = ids.slice(i, i + batchSize);
        // Wait for every dispatched request. Only an exact per-ID 204 confirms deletion.
        const outcomes = await Promise.allSettled(chunk.map(async id => {
          captured.beforeFetch();
          if (uncertain.has(id)) {
            // A 404, wrong identity, malformed or unavailable read leaves the
            // outcome unconfirmed. Never infer successful deletion or resend.
            const row = await userPointsApi.readPointForBulkRetry(id, captured.beforeFetch, captured.owner);
            captured.beforeFetch();
            if (!isPointRetryReceipt(row, id)) throw new Error('Unconfirmed point detail');
            uncertain.delete(id);
          }
          uncertain.add(id);
          await userPointsApi.deletePoint(id, captured.beforeFetch, captured.owner);
          captured.beforeFetch();
          uncertain.delete(id);
        }));
        captured.beforeFetch();
        const confirmedChunk = chunk.filter((_, index) => outcomes[index].status === 'fulfilled');
        confirmedChunk.forEach(id => confirmed.add(id));
        if (confirmedChunk.length) {
          // Prevent an in-flight read from restoring a row just confirmed deleted.
          await Promise.all([
            queryClient.cancelQueries({ queryKey: pinsKey, exact: true }),
            queryClient.cancelQueries({ queryKey: searchKey }),
          ]);
          captured.beforeFetch();
          userPointDetailsStore.removeConfirmed(captured.owner, confirmedChunk);
          const excludeConfirmed = (prev: unknown) => Array.isArray(prev)
            ? prev.filter((p: PointLike) => !confirmed.has(pointId(p?.id))) : prev;
          queryClient.setQueryData(pinsKey, excludeConfirmed);
          captured.beforeFetch();
          queryClient.setQueriesData({ queryKey: searchKey }, excludeConfirmed);
          captured.beforeFetch();
          setSelectedIds(prev => prev.filter(id => !confirmed.has(id)));
        }
        setBulkProgress({ current: confirmed.size, total: ids.length });
        const failure = outcomes.find(result => result.status === 'rejected');
        if (failure?.status === 'rejected') {
          // Do not assume failure means rollback or retry an uncertain mutation.
          // Keep residual selection and mark the collection stale for an explicit reload.
          const attempted = i + chunk.length;
          void queryClient.invalidateQueries({ queryKey: pinsKey, exact: true, refetchType: 'none' });
          captured.beforeFetch();
          void queryClient.invalidateQueries({ queryKey: searchKey, refetchType: 'none' });
          captured.beforeFetch();
          if (scope) setPartialDelete({scope, result: {
            confirmed: confirmed.size, unconfirmed: attempted - confirmed.size, notAttempted: ids.length - attempted,
          }});
          throw failure.reason;
        }
      }
    });
  }, [performIntent, queryClient, scope]);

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
    menuScope,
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
    bulkEditFailure,
    bulkEditCanApply: selectionVisible,
    partialDeleteResult,
    closePartialDeleteResult,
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
