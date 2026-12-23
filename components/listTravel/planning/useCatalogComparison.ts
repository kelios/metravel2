import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { apiClient } from '@/api/client'
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest'
import { getBlockedAuthorIds, subscribeAuthorBlock, travelAuthorIds } from '@/api/blockSensitiveQueries'
import type { Travel } from '@/types/types'
import { canCompareTravel, captureCatalogSession, comparedTravel, type ComparedTravel } from './catalogPlanning'

type State = { context: string; mode: boolean; ids: number[]; loading: boolean; rows: ComparedTravel[] | null; failed: boolean }
const empty = (context: string): State => ({ context, mode: false, ids: [], loading: false, rows: null, failed: false })
const selectable = (travel: Travel) => canCompareTravel(travel) && !travelAuthorIds(travel).some(id => getBlockedAuthorIds().has(id))

/** No private snapshots or query-cache writes: only explicit comparison loads exact IDs. */
export function useCatalogComparison(context: string, enabled: boolean, owner: string | null, travels: readonly Travel[], sessionKey: string | null) {
  const [state, setState] = useState<State>(() => empty(context))
  const active = useRef<{ context: string; enabled: boolean; travels: readonly Travel[] }>({ context, enabled: false, travels })
  useLayoutEffect(() => {
    active.current = { context, enabled, travels };
    return () => { active.current = { context, enabled: false, travels }; };
  }, [context, enabled, travels])
  const request = useRef<AbortController | null>(null)
  const current = state.context === context && enabled ? state : empty(context)
  const ids = current.ids.filter(id => travels.some(travel => travel.id === id && selectable(travel)))
  const selectionUnchanged = ids.length === current.ids.length
  const selectionEpoch = useRef(0)
  const renderEpoch = selectionEpoch.current
  const idsKey = JSON.stringify(ids)
  const selection = useMemo(() => ({ context, enabled, mode: current.mode, idsKey, renderEpoch, sessionKey }),
    [context, enabled, current.mode, idsKey, renderEpoch, sessionKey])
  const committedSelection = useRef<typeof selection | null>(null)
  useLayoutEffect(() => {
    committedSelection.current = enabled ? selection : null
    return () => { if (committedSelection.current === selection) committedSelection.current = null }
  }, [enabled, selection])
  const selectionIsCurrent = () => selectionEpoch.current === renderEpoch && committedSelection.current === selection
  const retire = useCallback(() => {
    selectionEpoch.current++
    committedSelection.current = null
    request.current?.abort(); request.current = null
  }, [])
  const clearForContext = useCallback(() => {
    retire()
    setState(empty(context))
  }, [context, retire])
  useEffect(() => {
    clearForContext()
    const unsubscribe = subscribeAuthorBlock(clearForContext)
    return () => { retire(); unsubscribe(); }
  }, [clearForContext, retire])
  // Avoid stale data when a visibility refresh removes a selected card.
  useEffect(() => {
    if (!enabled || !selectionUnchanged) clearForContext()
  }, [clearForContext, enabled, selectionUnchanged])
  const clear = () => { if (selectionIsCurrent()) clearForContext() }
  const toggle = (travel: Travel) => {
    if (!selectionIsCurrent() || !active.current.enabled || active.current.context !== context || !captureCatalogSession(owner, sessionKey) || !selectable(travel)
      || !active.current.travels.some(candidate => candidate.id === travel.id && selectable(candidate)) || !current.mode) return
    retire()
    setState(prev => {
      if (prev.context !== context || !prev.mode) return prev
      const next = prev.ids.includes(travel.id) ? prev.ids.filter(id => id !== travel.id)
        : prev.ids.length < 3 ? [...prev.ids, travel.id] : prev.ids
      return { ...prev, ids: next, rows: null, failed: false, loading: false }
    })
  }
  const start = () => {
    if (selectionIsCurrent() && enabled && active.current.context === context && active.current.enabled && captureCatalogSession(owner, sessionKey)) {
      retire(); setState({ ...empty(context), mode: true })
    }
  }
  const compare = async () => {
    const scope = captureCatalogSession(owner, sessionKey)
    if (!scope || !selectionIsCurrent() || !current.mode || !enabled || !selectionUnchanged || ids.length < 2 || ids.length > 3 || request.current) return
    const controller = new AbortController()
    request.current = controller
    const isCurrent = () => !controller.signal.aborted && request.current === controller && scope.isCurrent()
      && selectionIsCurrent() && active.current.context === context && active.current.enabled
      && ids.every(id => active.current.travels.some(travel => travel.id === id && selectable(travel)))
    const beforeFetch = () => { if (!isCurrent()) throw Object.assign(new Error('Comparison scope changed'), { name: 'AbortError' }); }
    setState(prev => ({ ...prev, loading: true, rows: null, failed: false }))
    try {
      const rows = await Promise.all(ids.map(async id => {
        // Signed reads require the paired backend expected-owner guard on the
        // numeric detail endpoint. No refresh or anonymous fallback on failure.
        const detail = await apiClient.request<Travel>(`/travels/${id}/`, { method: 'GET', signal: controller.signal,
          beforeFetch, ...(owner === null ? { skipAuth: true } : { scopedMutation: true, headers: expectedOwnerHeaders(owner) }) })
        beforeFetch()
        if (!selectable(detail)) throw new Error('Unavailable')
        const row = comparedTravel(detail, id)
        if (!row) throw new Error('Unavailable')
        return row
      }))
      if (rows.length !== ids.length || rows.some((row, index) => row.id !== ids[index])) throw new Error('Comparison selection changed')
      if (isCurrent()) setState(prev => ({ ...prev, rows, loading: false }))
    } catch {
      if (isCurrent()) setState(prev => ({ ...prev, failed: true, loading: false }));
      // Promise.all rejects on the first failure; cancel the other selected
      // detail reads before releasing the retry slot.
      controller.abort();
    } finally { if (request.current === controller) request.current = null; }
  }
  return { mode: current.mode, ids, loading: current.loading, rows: selectionUnchanged ? current.rows : null,
    failed: current.failed, start, clear, toggle, compare }
}
