import { getObservedTravelRouteHref } from '@/components/travel/details/relatedTravelReturn';

const KEY = 'metravelPublicProfileTravelFocus';
type Departure = { from: string; to: string };
let watchedWindow: Window | null = null;
let returnIntent: Departure | null = null;

function watchHistory() {
  if (watchedWindow === window) return;
  watchedWindow = window;
  const navigation = window.navigation;
  let previous: string | null = null;
  navigation?.addEventListener('navigate', event => {
    returnIntent = null;
    const index = navigation.currentEntry?.index;
    previous = event.navigationType === 'traverse' && index !== undefined && event.destination.index >= 0 && event.destination.index < index
      ? window.location.href : null;
  });
  window.addEventListener('popstate', event => {
    const departure = event.state?.[KEY] as Departure | undefined;
    const destination = navigation ? previous : getObservedTravelRouteHref();
    returnIntent = departure?.from === window.location.href && departure.to === destination ? departure : null;
    previous = null;
  });
}

function remember(grid: HTMLElement, event: KeyboardEvent | MouseEvent) {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if ('key' in event && !['Enter', ' '].includes(event.key)) return;
  if ('button' in event && event.button !== 0) return;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (!link || !grid.contains(link) || link.download || (link.target && link.target !== '_self')) return;
  const to = new URL(link.href);
  if (to.origin !== window.location.origin || !/^\/travels?\//.test(to.pathname) || to.pathname === window.location.pathname) return;
  try {
    watchHistory();
    returnIntent = null;
    const state = { ...window.history.state };
    // Keyboard/AT activate with detail=0; a pointer must clear any stale marker.
    if ('key' in event || event.detail === 0) state[KEY] = { from: window.location.href, to: to.href };
    else delete state[KEY];
    window.history.replaceState(state, '');
  } catch { /* Navigation still works if browser denies history mutation. */ }
}

export function bindPublicProfileTravelReturn(grid: HTMLElement) {
  const onKey = (event: KeyboardEvent) => remember(grid, event);
  const onClick = (event: MouseEvent) => remember(grid, event);
  grid.addEventListener('keydown', onKey, true);
  grid.addEventListener('click', onClick, true);
  // UnifiedTravelCard uses an invisible keyboard link and handles pointer on its
  // container; ensure pointer interaction clears a previous departure marker.
  const onPointer = () => {
    try {
      const state = { ...window.history.state };
      if (state[KEY]) { delete state[KEY]; window.history.replaceState(state, ''); }
    } catch { /* Best effort; never block card navigation. */ }
  };
  grid.addEventListener('pointerdown', onPointer, true);
  return () => {
    grid.removeEventListener('keydown', onKey, true);
    grid.removeEventListener('click', onClick, true);
    grid.removeEventListener('pointerdown', onPointer, true);
  };
}

/** No scrolling, no pointer focus. Restore only on an exact Back traversal and
 * don't override a reader who has already interacted with the returned page. */
export function restorePublicProfileTravelFocus(grid: HTMLElement) {
  const intent = returnIntent;
  if (!intent || intent.from !== window.location.href) return undefined;
  const deadline = Date.now() + 900;
  let frame = 0;
  let timer = 0;
  let canceled = false;
  const events = ['keydown', 'pointerdown', 'touchstart', 'wheel'] as const;
  const cancel = () => {
    canceled = true;
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    events.forEach(event => window.removeEventListener(event, finish, true));
  };
  const finish = () => { if (returnIntent === intent) returnIntent = null; cancel(); };
  const attempt = () => {
    if (canceled) return;
    if (returnIntent !== intent || !grid.isConnected || window.location.href !== intent.from) { cancel(); return; }
    const focused = document.activeElement;
    const link = [...grid.querySelectorAll<HTMLAnchorElement>('a[href]')].find(item => item.href === intent.to);
    if (focused && focused !== document.body && focused !== document.documentElement && focused.id !== 'main-content' && focused !== link) { finish(); return; }
    if (link) {
      link.focus({ preventScroll: true });
      if (document.activeElement === link) { finish(); return; }
    }
    if (Date.now() >= deadline) { finish(); return; }
    timer = window.setTimeout(() => { frame = requestAnimationFrame(attempt); }, 50);
  };
  events.forEach(event => window.addEventListener(event, finish, { capture: true, passive: true }));
  frame = requestAnimationFrame(attempt);
  return cancel;
}
