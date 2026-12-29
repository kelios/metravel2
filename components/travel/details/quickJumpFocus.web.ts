import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset';

const SCROLL_OWNER = '[data-testid="travel-details-scroll"]';
let cancelPrevious: (() => void) | undefined;

/** Keyboard/AT handoff only. The existing scroll navigation keeps its own
 * sticky-header offset and lazy-section retries; focus must never scroll again. */
export function focusQuickJumpTarget(key: string, activationKey?: 'Enter' | ' '): (() => void) | undefined {
  cancelPrevious?.();
  if (typeof document === 'undefined' || !/^[a-z-]+$/.test(key)) return undefined;
  const owner = document.querySelector<HTMLElement>(SCROLL_OWNER);
  if (!owner) return undefined;
  const href = window.location.href;
  const origin = document.activeElement;
  const deadline = Date.now() + 6000;
  const events = ['keydown', 'pointerdown', 'touchstart', 'wheel'] as const;
  let frame = 0;
  let timer = 0;
  let canceled = false;
  const cancel = () => {
    canceled = true;
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    events.forEach(event => window.removeEventListener(event, onReaderInput, true));
    if (cancelPrevious === cancel) cancelPrevious = undefined;
  };
  const onReaderInput = (event: Event) => {
    // Holding the initiating key should not cancel the pending focus handoff.
    // Any other key, different focused element, pointer, or scroll still does.
    if (event.type === 'keydown' && activationKey && event.target === origin &&
      (event as KeyboardEvent).repeat && (event as KeyboardEvent).key === activationKey) return;
    cancel();
  };
  cancelPrevious = cancel;
  const visible = (node: HTMLElement) => {
    const rect = node.getBoundingClientRect();
    // A real DOM heading may exist far outside the viewport while smooth
    // scrolling/lazy layout is still settling. Never move keyboard focus to
    // that invisible target; wait for its actual rendered position first.
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const bounds = owner.getBoundingClientRect();
    const top = bounds.height > 1 ? Math.max(0, bounds.top + resolveSectionScrollOffset(owner)) : 0;
    const bottom = bounds.height > 1 ? Math.min(viewportHeight, bounds.bottom) : viewportHeight;
    const isHeading = node.matches('h2,h3,[role="heading"]');
    const inside = isHeading ? rect.top >= top - 1 && rect.bottom <= bottom + 1 : rect.top < bottom && rect.bottom > top;
    return rect.width > 1 && rect.height > 1 && inside
      && rect.left < viewportWidth && rect.right > 0 && !node.closest('[aria-hidden="true"], [hidden], [inert]');
  };
  const attempt = () => {
    if (canceled) return;
    if (!owner.isConnected || window.location.href !== href) { cancel(); return; }
    const section = owner.querySelector<HTMLElement>(`[data-section-key="${key}"]`);
    // A disclosure or nested heading may enter the viewport before the section
    // title clears the pinned rail. Only the title owns these keyboard jumps.
    let target: HTMLElement | null = null;
    if (section && (key === 'map' || key === 'points' || key === 'comments')) {
      const title = section.querySelector<HTMLElement>('h2,[role="heading"][aria-level="2"]');
      if (title && visible(title)) target = title;
    } else if (section) {
      const candidates = section.querySelectorAll<HTMLElement>('h2,h3,[role="heading"],button[aria-expanded],[role="button"][aria-expanded]');
      target = [...candidates].find(visible) ?? (candidates.length === 0
        && section.getAttribute('role') === 'region' && visible(section) ? section : null);
    }
    if (target) {
      if (!target.hasAttribute('tabindex') && !target.matches('button,a[href],input,select,textarea')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (document.activeElement === target) { cancel(); return; }
    }
    if (Date.now() >= deadline) { cancel(); return; }
    timer = window.setTimeout(() => { frame = requestAnimationFrame(attempt); }, 80);
  };
  events.forEach(event => window.addEventListener(event, onReaderInput, { capture: true, passive: true }));
  frame = requestAnimationFrame(attempt);
  return cancel;
}
