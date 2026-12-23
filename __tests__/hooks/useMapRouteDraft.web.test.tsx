/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { useMapRouteDraft } from '@/hooks/map/useMapRouteDraft.web';
import { useRouteStore } from '@/stores/routeStore';
import { useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { GUEST_MAP_DRAFT_KEY, OWNED_MAP_ROUTE_KEY, makeMapRouteDraft } from '@/utils/mapRouteDraft';
import type { RoutePoint } from '@/types/route';

jest.mock('@/stores/authStore', () => {
  const { create } = jest.requireActual('zustand');
  return { useAuthStore: create(() => ({ authReady: true, isAuthenticated: false, userId: null })) };
});
jest.mock('@/stores/routeStore', () => {
  const { create } = jest.requireActual('zustand');
  return { useRouteStore: create((set: (state: object) => void) => ({
    points: [], mode: 'radius', transportMode: 'car', clearRouteAndSetMode: (mode: string) => set({ points: [], mode }),
  })) };
});
const points: RoutePoint[] = [
  { id: 's', coordinates: { lat: 50, lng: 19 }, address: 'Start', type: 'start', timestamp: 10 },
  { id: 'e', coordinates: { lat: 50.01, lng: 19.01 }, address: 'End', type: 'end', timestamp: 11 },
];
it('restores only after tap, does not auto-save changed/GPS points, clears on route reset and viewer changes', () => {
  localStorage.clear(); sessionStorage.clear();
  const draft = makeMapRouteDraft('guest', 'bike', points)!;
  sessionStorage.setItem(GUEST_MAP_DRAFT_KEY, JSON.stringify(draft));
  const resume = jest.fn(() => useRouteStore.setState({ mode: 'route' }));
  const { result } = renderHook(() => useMapRouteDraft(true, resume));
  expect(result.current?.mode).toBe('restore');
  expect(useRouteStore.getState().points).toEqual([]);
  expect(resume).not.toHaveBeenCalled();
  act(() => result.current?.resume());
  expect(resume).toHaveBeenCalledTimes(1);
  expect(useRouteStore.getState().points).toEqual(points);
  expect(useRouteStore.getState().transportMode).toBe('bike');
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).toBeNull();
  act(() => result.current?.save());
  expect(result.current?.mode).toBe('saved');
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).not.toBeNull();
  act(() => useRouteStore.setState({ points: [points[0], { ...points[1], address: 'GPS start changed' }] }));
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).toBeNull();
  expect(result.current?.mode).toBe('save');
  act(() => result.current?.save());
  act(() => useRouteStore.getState().clearRouteAndSetMode('radius'));
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).toBeNull();
  act(() => useRouteStore.setState({ points, mode: 'route' }));
  act(() => result.current?.save());
  act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '104' }));
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).toBeNull();
  expect(useRouteStore.getState().points).toEqual([]);
  expect(result.current).toBeNull();
  act(() => useRouteStore.setState({ points }));
  expect(JSON.parse(localStorage.getItem(OWNED_MAP_ROUTE_KEY)!).owner).toBe('user:104');
  act(() => useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null }));
  expect(useRouteStore.getState().points).toEqual([]);
  expect(localStorage.getItem(OWNED_MAP_ROUTE_KEY)).toBeNull();
});


it('suspends private routes during an unproven publication without deleting the old owner draft (#4730)', () => {
  const resume = jest.fn();
  const { result } = renderHook(() => useMapRouteDraft(true, resume));
  act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '104' }));
  act(() => useRouteStore.setState({ points, mode: 'route', transportMode: 'bike' }));
  const saved = localStorage.getItem(OWNED_MAP_ROUTE_KEY);
  expect(saved).not.toBeNull();
  let replacement!: NonNullable<ReturnType<typeof beginAuthPublication>>;
  act(() => { replacement = beginAuthPublication()! });
  // The actual verified facade may mask a still-present account as null/false.
  act(() => useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null }));
  expect(useRouteStore.getState().points).toEqual([]);
  expect(result.current).toBeNull();
  expect(localStorage.getItem(OWNED_MAP_ROUTE_KEY)).toBe(saved);
  act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '104' }));
  expect(useRouteStore.getState().points).toEqual([]);
  act(() => replacement.finish(true)); // failed replacement; previous identity independently proved
  expect(useRouteStore.getState().points).toEqual(points);
  expect(useRouteStore.getState().transportMode).toBe('bike');
  expect(localStorage.getItem(OWNED_MAP_ROUTE_KEY)).toBe(saved);

  act(() => { replacement = beginAuthPublication()! });
  act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '105' }));
  expect(localStorage.getItem(OWNED_MAP_ROUTE_KEY)).toBe(saved);
  expect(useRouteStore.getState().points).toEqual([]);
  act(() => replacement.finish(true)); // definite different proven owner
  expect(localStorage.getItem(OWNED_MAP_ROUTE_KEY)).toBeNull();
  expect(useRouteStore.getState().points).toEqual([]);
  expect(resume).not.toHaveBeenCalled();

  act(() => useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null }));
  act(() => useRouteStore.setState({ points, mode: 'route' }));
  act(() => result.current?.save());
  expect(result.current?.mode).toBe('saved');
  const old = result.current!;
  const guestSaved = sessionStorage.getItem(GUEST_MAP_DRAFT_KEY);
  expect(guestSaved).not.toBeNull();
  act(() => { replacement = beginAuthPublication()! });
  expect(result.current).toBeNull();
  act(() => { old.save(); old.discard(); old.resume(); });
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).toBe(guestSaved);
  act(() => replacement.finish(true)); // still explicitly proven guest
  expect(result.current?.mode).toBe('saved');
  act(() => old.discard()); // retained old view must not acquire the new lease
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).toBe(guestSaved);
  act(() => result.current?.discard());
  expect(sessionStorage.getItem(GUEST_MAP_DRAFT_KEY)).toBeNull();
  expect(resume).not.toHaveBeenCalled();
});
