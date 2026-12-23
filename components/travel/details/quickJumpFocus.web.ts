const SCROLL_OWNER = '[data-testid="travel-details-scroll"]';
let cancelPrevious: (() => void) | undefined;

/** Keyboard/AT handoff only. The existing scroll navigation keeps its own
 * sticky-header offset and lazy-section retries; focus must never scroll again. */
export function focusQuickJumpTarget(key: string): (() => void) | undefined {
  cancelPrevious?.();
  if (typeof document === 'undefined' || !/^[a-z-]+$/.test(key)) return undefined;
  const owner = document.querySelector<HTMLElement>(SCROLL_OWNER);
  if (!owner) return undefined;
  const href = window.location.href;
  const deadline = Date.now() + 6000;
  const events = ['keydown', 'pointerdown', 'touchstart', 'wheel'] as const;
  let frame = 0;
  let timer = 0;
  let canceled = false;
  const cancel = () => {
    canceled = true;
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    events.forEach(event => window.removeEventListener(event, cancel, true));
    if (cancelPrevious === cancel) cancelPrevious = undefined;
  };
  cancelPrevious = cancel;
  const visible = (node: HTMLElement) => {
    const rect = node.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1 && !node.closest('[aria-hidden="true"], [hidden], [inert]');
  };
  const attempt = () => {
    if (canceled) return;
    if (!owner.isConnected || window.location.href !== href) { cancel(); return; }
    const section = owner.querySelector<HTMLElement>(`[data-section-key="${key}"]`);
    // Wait for actual heading/disclosure, not the empty lazy placeholder. For
    // labeled regions without headings, the region itself is a valid target.
    const target = section && ([...section.querySelectorAll<HTMLElement>('h2,h3,[role="heading"],button[aria-expanded],[role="button"][aria-expanded]')].find(visible)
      ?? (section.getAttribute('role') === 'region' && visible(section) ? section : null));
    if (target) {
      if (!target.hasAttribute('tabindex') && !target.matches('button,a[href],input,select,textarea')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (document.activeElement === target) { cancel(); return; }
    }
    if (Date.now() >= deadline) { cancel(); return; }
    timer = window.setTimeout(() => { frame = requestAnimationFrame(attempt); }, 80);
  };
  events.forEach(event => window.addEventListener(event, cancel, { capture: true, passive: true }));
  frame = requestAnimationFrame(attempt);
  return cancel;
}
