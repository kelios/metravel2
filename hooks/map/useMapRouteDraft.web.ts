import { normalizeMapBikeType } from '@/utils/bikeRoutingProfile';
import { useEffect, useSyncExternalStore } from 'react';
import type { MapRouteDraftControls } from './useMapRouteDraft.types';
export type { MapRouteDraftControls } from './useMapRouteDraft.types';
import { useAuthStore } from '@/stores/authStore';
import { isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition';
import { useRouteStore } from '@/stores/routeStore';
import { GUEST_MAP_DRAFT_KEY, GUEST_MAP_DRAFT_TTL_MS, OWNED_MAP_ROUTE_KEY, makeMapRouteDraft, readMapRouteDraft, removeMapRouteDraft, writeMapRouteDraft, type MapRouteDraft } from '@/utils/mapRouteDraft';

const getStorage = (kind: 'session' | 'local'): Storage | undefined => {
  try { return kind === 'session' ? window.sessionStorage : window.localStorage; } catch { return undefined; }
};

type DraftUI = { mode: 'hidden' | 'save' | 'saved' | 'restore'; failed: boolean };
const hidden: DraftUI = { mode: 'hidden', failed: false };
let snapshot = hidden;
let owner: string | null = null;
let pending: MapRouteDraft | null = null;
let explicitSave: MapRouteDraft | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let initialized = false;
let transitioning = false;
// Null is unproven, not a confirmed guest. Keep the last proven owner while
// its presentation is suspended; never erase either durable key on a mask.
let suspended = false;
let ownerEpoch = 0;
let heldRoute: { draft: MapRouteDraft; mode: 'radius' | 'route' } | null = null;
const observers = new Set<() => void>();
const notify = (next: DraftUI) => {
  if (snapshot.mode === next.mode && snapshot.failed === next.failed) return;
  snapshot = next;
  observers.forEach(callback => callback());
};
const subscribe = (callback: () => void) => { observers.add(callback); return () => { observers.delete(callback); }; };
const currentOwner = () => {
  const auth = useAuthStore.getState();
  if (isAuthTransitionBlocked() || !auth.authReady) return null;
  if (auth.isAuthenticated) return auth.userId ? `user:${auth.userId}` : null;
  return auth.userId == null ? 'guest' : null;
};
const clearGuest = () => {
  pending = null;
  explicitSave = null;
  if (timer) { clearTimeout(timer); timer = null; }
  removeMapRouteDraft(getStorage('session'), GUEST_MAP_DRAFT_KEY);
};
const restorePoints = (draft: MapRouteDraft) => {
  // Idle radius mode by default; only the guest's explicit resume opens routing.
  useRouteStore.setState({ points: draft.points, transportMode: draft.transportMode, bikeType: normalizeMapBikeType(draft.bikeType), route: null, routeKey: null, error: null, isBuilding: false });
};
const updateGuestUi = () => {
  if (owner !== 'guest' || currentOwner() !== 'guest') { notify(hidden); return; }
  const state = useRouteStore.getState();
  if (pending) { notify({ mode: 'restore', failed: false }); return; }
  const mode = state.mode === 'route' && makeMapRouteDraft('guest', state.transportMode, state.points, Date.now(), normalizeMapBikeType(state.bikeType)) ? (explicitSave ? 'saved' : 'save') : 'hidden';
  notify({ mode, failed: false });
};
const expireGuest = (draft: MapRouteDraft) => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { clearGuest(); updateGuestUi(); }, Math.max(0, draft.savedAt + GUEST_MAP_DRAFT_TTL_MS - Date.now()));
};
const clearPresentation = () => {
  useRouteStore.getState().clearRouteAndSetMode('radius');
  useRouteStore.setState({ bikeType: 'regular', routeKey: null });
};
const reconcileOwner = () => {
  const next = currentOwner();
  if (next === null) {
    if (!suspended) {
      suspended = true;
      ownerEpoch++;
      const state = useRouteStore.getState();
      const draft = owner && makeMapRouteDraft(owner, state.transportMode, state.points, Date.now(), normalizeMapBikeType(state.bikeType));
      heldRoute = draft ? { draft, mode: state.mode } : null;
      transitioning = true;
      clearPresentation();
      transitioning = false;
    }
    notify(hidden);
    return;
  }
  if (next === owner && !suspended) return;
  transitioning = true;
  ownerEpoch++;
  const previous = owner;
  const wasSuspended = suspended;
  const retained = heldRoute;
  suspended = false;
  heldRoute = null;
  owner = next;
  if (wasSuspended && next === previous) {
    // Same proven identity after uncertain/rejected issuance. Restore only its
    // own in-memory route or its verified durable draft, without touching disk.
    clearPresentation();
    if (retained?.draft.owner === next) {
      restorePoints(retained.draft);
      useRouteStore.setState({ mode: retained.mode });
    } else if (next !== 'guest') {
      const owned = readMapRouteDraft(getStorage('local'), OWNED_MAP_ROUTE_KEY, next);
      if (owned) restorePoints(owned);
    }
    transitioning = false;
    updateGuestUi();
    return;
  }
  if (previous !== null) {
    clearGuest();
    removeMapRouteDraft(getStorage('local'), OWNED_MAP_ROUTE_KEY);
    clearPresentation();
  }
  if (previous === null && next && useRouteStore.getState().points.length) useRouteStore.getState().clearRouteAndSetMode('radius');
  if (next === 'guest') {
    removeMapRouteDraft(getStorage('local'), OWNED_MAP_ROUTE_KEY);
    pending = readMapRouteDraft(getStorage('session'), GUEST_MAP_DRAFT_KEY, next);
    if (pending) expireGuest(pending);
  } else if (next) {
    clearGuest();
    const owned = readMapRouteDraft(getStorage('local'), OWNED_MAP_ROUTE_KEY, next);
    if (owned && !useRouteStore.getState().points.length) restorePoints(owned);
  }
  transitioning = false;
  updateGuestUi();
};
const start = () => {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  // Keep owner invalidation active even when the map is not the selected tab.
  useAuthStore.subscribe(reconcileOwner);
  subscribeAuthTransition(reconcileOwner);
  useRouteStore.subscribe((state, previous) => {
    if (transitioning || suspended || owner !== currentOwner() || owner === null) return;
    const changed = state.points !== previous.points || state.transportMode !== previous.transportMode || state.bikeType !== previous.bikeType;
    if (owner === 'guest') {
      // A replacement/new route invalidates the remembered snapshot. No GPS
      // point (or any other point) is ever written automatically to sessionStorage.
      if (changed) clearGuest();
      updateGuestUi();
    } else if (owner && changed) {
      const owned = makeMapRouteDraft(owner, state.transportMode, state.points, Date.now(), normalizeMapBikeType(state.bikeType));
      if (owned) writeMapRouteDraft(getStorage('local'), OWNED_MAP_ROUTE_KEY, owned);
      else removeMapRouteDraft(getStorage('local'), OWNED_MAP_ROUTE_KEY);
    }
  });
  reconcileOwner();
};

export const useMapRouteDraft = (isFocused: boolean, onResume: () => void): MapRouteDraftControls | null => {
  const ui = useSyncExternalStore(subscribe, () => snapshot, () => hidden);
  useEffect(start, []);
  if (!isFocused || ui.mode === 'hidden' || owner !== 'guest' || currentOwner() !== 'guest') return null;
  const epoch = ownerEpoch;
  const guestCurrent = () => epoch === ownerEpoch && owner === 'guest' && currentOwner() === 'guest';
  return {
    ...ui,
    save: () => {
      if (!guestCurrent()) return;
      const state = useRouteStore.getState();
      const draft = makeMapRouteDraft('guest', state.transportMode, state.points, Date.now(), normalizeMapBikeType(state.bikeType));
      if (!draft || !writeMapRouteDraft(getStorage('session'), GUEST_MAP_DRAFT_KEY, draft)) {
        notify({ mode: 'save', failed: true }); return;
      }
      explicitSave = draft; expireGuest(draft); updateGuestUi();
    },
    discard: () => { if (!guestCurrent()) return; clearGuest(); updateGuestUi(); },
    resume: () => {
      if (!guestCurrent() || !pending) return;
      const draft = readMapRouteDraft(getStorage('session'), GUEST_MAP_DRAFT_KEY, 'guest');
      clearGuest();
      if (!draft || useRouteStore.getState().points.length) { updateGuestUi(); return; }
      restorePoints(draft);
      onResume();
    },
  };
};
