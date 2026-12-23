import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fetchUnseenRoulette, ROULETTE_HISTORY_LIMIT, UnseenRollError, type UnseenRoll } from '@/api/rouletteUnseen';
import { captureCatalogSession } from '@/components/listTravel/planning/catalogPlanning';
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope';
import type { Travel } from '@/types/types';

type CatalogSession = NonNullable<ReturnType<typeof captureCatalogSession>>;
type Lease = { key: string; activation: object; sessionKey: string; session: CatalogSession };
type Session = {
  scope: Lease | null; seen: number[]; results: Travel[]; remaining: number | null;
  error: UnseenRollError['kind'] | null; pending: boolean;
};
const empty = (scope: Lease | null): Session => ({ scope, seen: [], results: [], remaining: null, error: null, pending: false });
const visible = (previous: Session, roll: UnseenRoll): Session => {
  const results = roll.results.slice(0, ROULETTE_HISTORY_LIMIT - previous.seen.length);
  return {
    ...previous, seen: [...previous.seen, ...results.map(item => item.id)], results,
    remaining: roll.remaining - results.length, pending: false, error: null,
  };
};
const TIMEOUT_MS = 8000;
const ANIMATION_MS = 900;

/** Each committed view owns one verified session/selection lease. Never
 * persist exclusions, or allow an old callback to acquire a newer session. */
export function useUnseenRoulette(enabled: boolean, owner: string | null, queryParams: Record<string, unknown>) {
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const scopeKey = JSON.stringify([enabled, owner, sessionKey, queryParams]);
  const active = useRef<Lease | null>(null);
  const request = useRef<AbortController | null>(null);
  const [stored, setStored] = useState<Session>(() => empty(null));
  const stateRef = useRef(stored);
  const commit = useCallback((next: Session) => {
    stateRef.current = next;
    setStored(next);
  }, []);

  useLayoutEffect(() => {
    const session = enabled && sessionKey !== null ? captureCatalogSession(owner, sessionKey) : null;
    // Every setup has its own identity, even StrictMode cleanup/setup with
    // identical props. Old callbacks captured the retired lease, not a ref.
    const activation = {};
    const lease = session && sessionKey !== null ? { key: scopeKey, activation, sessionKey, session } : null;
    active.current = lease;
    commit(empty(lease));
    return () => {
      if (active.current?.activation === activation) {
        active.current = null;
        request.current?.abort();
        request.current = null;
      }
    };
  }, [enabled, owner, sessionKey, scopeKey, commit]);

  const lease = stored.scope?.key === scopeKey && stored.scope.session.isCurrent() ? stored.scope : null;
  const state = lease ? stored : empty(null);
  const isLeaseCurrent = useCallback(() => lease !== null && active.current === lease && lease.session.isCurrent(), [lease]);
  const reset = useCallback(() => {
    if (!lease || !isLeaseCurrent()) return;
    request.current?.abort();
    request.current = null;
    const renewed = { ...lease };
    active.current = renewed;
    commit(empty(renewed));
  }, [lease, isLeaseCurrent, commit]);

  const spin = useCallback(async () => {
    const previous = stateRef.current;
    if (!lease || !isLeaseCurrent() || previous.scope !== lease || request.current ||
      previous.seen.length >= ROULETTE_HISTORY_LIMIT || previous.remaining === 0 || previous.error === 'session_changed') return;
    const controller = new AbortController();
    request.current = controller;
    const started = Date.now();
    const isCurrent = () => isLeaseCurrent() && request.current === controller;
    commit({ ...previous, pending: true, error: null });
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => { controller.abort(); reject(new UnseenRollError('unavailable')); }, TIMEOUT_MS);
      });
      const roll = await Promise.race([
        fetchUnseenRoulette(queryParams, previous.seen, owner, controller.signal, lease.sessionKey, isCurrent),
        deadline,
      ]);
      if (timeout) clearTimeout(timeout);
      await new Promise<void>(resolve => setTimeout(resolve, Math.max(0, ANIMATION_MS - (Date.now() - started))));
      if (isCurrent() && !controller.signal.aborted) commit(visible(previous, roll));
    } catch (error) {
      if (isCurrent()) {
        const kind = error instanceof UnseenRollError ? error.kind : 'unavailable';
        commit(kind === 'session_changed' ? { ...empty(lease), error: kind } : {
          ...previous, pending: false, remaining: null, error: kind,
        });
      }
    } finally {
      if (timeout) clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        if (isLeaseCurrent() && stateRef.current.pending) {
          commit({ ...empty(lease), error: 'session_changed' });
        }
      }
    }
  }, [lease, isLeaseCurrent, owner, queryParams, commit]);

  return {
    ...state, reset, spin,
    cap: state.seen.length >= ROULETTE_HISTORY_LIMIT,
    exhausted: state.remaining === 0,
    blocked: enabled && (!lease || state.seen.length >= ROULETTE_HISTORY_LIMIT || state.remaining === 0 || state.error === 'session_changed'),
  };
}
