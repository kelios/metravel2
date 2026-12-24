import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { userPointDetailsStore } from './userPointDetailsStore';
import type { QueryClient } from '@tanstack/react-query';

import { userPointsApi } from '@/api/userPoints';
import { queryKeys } from '@/api/queryKeys';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { PointStatus } from '@/types/userPoints';
import { useSavedPointsOwnerScope } from '@/hooks/useSavedPointsCollection';
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope';

type PointLike = { id?: unknown };
export type BulkMenuScope = Readonly<{ isCurrent: () => boolean }>;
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
  const [intent, setIntent] = useState<BulkIntent | null>(null);
  const intentRef = useRef<BulkIntent | null>(null);
  const workingRef = useRef<BulkIntent | null>(null);
  const mounted = useRef(false);
  const committedSelection = useRef<{ scope: SettingsOwnerScope | null; ids: number[]; visible: ReadonlySet<number> } | null>(null);
  const visibleIds = useMemo(() => new Set(filteredPoints.map(p => Number(p?.id)).filter(Number.isFinite)), [filteredPoints]);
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
    setIntent(null); setBulkWorking(false); setBulkProgress(null);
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
    if (!scope || !selectionMode || !selectedIds.length || !selectionVisible || isBulkWorking || visibleIntent) return null;
    const snapshot: BulkMenuScope = {
      isCurrent: () => mounted.current && scope.isCurrent() && committedMenuScope.current === snapshot
        && workingEpochRef.current === workingEpoch
        && committedSelection.current?.scope === scope && committedSelection.current?.ids === selectedIds
        && selectedIds.every(id => committedSelection.current?.visible.has(id))
        && !otherWorkingRef.current && !workingRef.current && !intentRef.current,
    };
    return snapshot;
  }, [scope, selectionMode, selectedIds, selectionVisible, isBulkWorking, visibleIntent, workingEpoch]);
  useLayoutEffect(() => {
    committedMenuScope.current = menuScope;
    return () => { if (committedMenuScope.current === menuScope) committedMenuScope.current = null; };
  }, [menuScope]);

  const setIntentVisibility = useCallback((kind: BulkIntentKind, visible: boolean) => {
    if (!mounted.current || !scope?.isCurrent()) return;
    if (visible) {
      // The exact committed selection is captured when the question opens.
      const committed = committedSelection.current;
      if (isBulkWorking || workingRef.current || intentRef.current
          || otherWorkingRef.current || !committed || committed.scope !== scope || committed.ids !== selectedIds) return;
      if (kind !== 'all' && (!selectedIds.length || !selectedIds.every(id => committed.visible.has(id)))) return;
      const next = { kind, scope, ids: [...selectedIds] };
      committedMenuScope.current = null;
      intentRef.current = next;
      setIntent(next);
    } else if (intent?.kind === kind && intentRef.current === intent && !workingRef.current) {
      intentRef.current = null;
      setIntent(null);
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

  // Prune at commit, not in a passive effect: the iOS dismiss callback
  // must not open a confirmation for a point the committed filter has hidden.
  useLayoutEffect(() => {
    if (!selectionMode || !scope?.isCurrent() || selectionVisible || workingRef.current || intentRef.current?.kind === 'all') return;
    committedMenuScope.current = null;
    if (intentRef.current) { intentRef.current = null; setIntent(null); }
    setSelectedIds(prev => prev.every(id => visibleIds.has(id)) ? prev : prev.filter(id => visibleIds.has(id)));
  }, [visibleIds, selectionMode, scope, selectionVisible]);

  const toggleSelect = useCallback((point: PointLike) => {
    if (!scope?.isCurrent() || intentRef.current || workingRef.current) return;
    const id = Number(point?.id);
    if (!Number.isFinite(id) || !committedSelection.current?.visible.has(id)) return;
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

  const performIntent = useCallback(async (kind: BulkIntentKind, operation: (captured: SettingsOwnerScope, ids: number[]) => Promise<void>) => {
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
    try {
      captured.beforeFetch();
      await operation(captured, [...intent.ids]);
      captured.beforeFetch();
      completed = true;
    } catch {
      // Preserve current-owner failure behavior. A partial batch may have
      // committed on the server; do not pretend rollback or continue dispatch.
    } finally {
      if (workingRef.current === intent) {
        const current = captured.isCurrent();
        workingRef.current = null;
        if (current) {
          setBulkWorking(false); setBulkProgress(null);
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
    const updates: Record<string, unknown> = {};
    if (bulkColor) updates.color = bulkColor;
    if (bulkStatus) updates.status = bulkStatus;
    if (!Object.keys(updates).length) return;
    await performIntent('edit', async (captured, ids) => {
      await userPointsApi.bulkUpdatePoints(ids, updates, captured.beforeFetch);
      captured.beforeFetch();
      userPointDetailsStore.patch(ids, updates);
      captured.beforeFetch();
      void queryClient.invalidateQueries({ queryKey: queryKeys.userPointsSearchAll(captured.owner) });
      captured.beforeFetch();
      const selectedSet = new Set(ids);
      queryClient.setQueryData(queryKeys.userPointsAll(captured.owner), (prev: unknown) => {
        const arr = Array.isArray(prev) ? prev : [];
        return arr.map((p: unknown) => {
          const item = (p ?? {}) as Record<string, unknown>;
          return selectedSet.has(Number(item.id)) ? { ...item, ...updates } : item;
        });
      });
    });
  }, [bulkColor, bulkStatus, intent, performIntent, queryClient]);

  const deleteSelected = useCallback(async () => {
    await performIntent('selected', async (captured, ids) => {
      setBulkProgress({ current: 0, total: ids.length });
      const batchSize = 5;
      let done = 0;
      for (let i = 0; i < ids.length; i += batchSize) {
        captured.beforeFetch();
        const chunk = ids.slice(i, i + batchSize);
        // Keep the operation lock until every already-dispatched request in
        // this batch settles. A failed batch never starts another one.
        const outcomes = await Promise.allSettled(chunk.map(async id => {
          captured.beforeFetch();
          await userPointsApi.deletePoint(id, captured.beforeFetch);
        }));
        captured.beforeFetch();
        const failure = outcomes.find(result => result.status === 'rejected');
        if (failure?.status === 'rejected') throw failure.reason;
        done += chunk.length;
        setBulkProgress({ current: done, total: ids.length });
      }
      captured.beforeFetch();
      const selectedSet = new Set(ids);
      userPointDetailsStore.remove(ids);
      captured.beforeFetch();
      queryClient.setQueryData(queryKeys.userPointsAll(captured.owner), (prev: unknown) => {
        const arr = Array.isArray(prev) ? prev : [];
        return arr.filter((p: unknown) => {
          const item = (p ?? {}) as Record<string, unknown>;
          return !selectedSet.has(Number(item.id));
        });
      });
    });
  }, [performIntent, queryClient]);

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
