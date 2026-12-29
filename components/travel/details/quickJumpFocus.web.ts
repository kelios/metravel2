import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset';

// After the activation, owned scrolling may move the trigger offscreen.
export function hasArticleAtFallbackFocus(origin: HTMLElement): boolean {
  return typeof document !== 'undefined' && origin.isConnected && origin.ownerDocument === document &&
    (document.activeElement === document.body || document.activeElement === document.documentElement)
}

// A detail-zero AT activation may have virtual focus. Capture actual visible
// origin before navigation, then let its bounded owner retain document focus.
export type ArticleAtFallbackActivation = Readonly<{ origin: HTMLElement }>
export function captureArticleAtFallbackActivation(origin: HTMLElement): ArticleAtFallbackActivation | undefined {
  if (typeof window === 'undefined' || !hasArticleAtFallbackFocus(origin) ||
      origin.closest('[hidden],[aria-hidden="true"],[inert]')) return undefined
  for (let node: HTMLElement | null = origin; node; node = node.parentElement) {
    const style = window.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' ||
        (style.opacity !== '' && Number(style.opacity) === 0)) return undefined
  }
  const rect = origin.getBoundingClientRect()
  if (rect.width <= 1 || rect.height <= 1 || rect.bottom <= 0 || rect.right <= 0 ||
      rect.top >= (window.innerHeight || document.documentElement.clientHeight) ||
      rect.left >= (window.innerWidth || document.documentElement.clientWidth)) return undefined
  return Object.freeze({ origin })
}

const SCROLL_OWNER = '[data-testid="travel-details-scroll"]';
let cancelPrevious: (() => void) | undefined;

/** Keyboard/AT handoff only. The existing scroll navigation keeps its own
 * sticky-header offset and lazy-section retries; focus must never scroll again. */
export function focusQuickJumpTarget(key: string, activationKey?: 'Enter' | ' ', initiatingOrigin?: HTMLElement, atDocumentFallback?: ArticleAtFallbackActivation): (() => void) | undefined {
  cancelPrevious?.();
  if (typeof document === 'undefined' || !/^[a-z-]+$/.test(key)) return undefined;
  const eligible = [...document.querySelectorAll<HTMLElement>(SCROLL_OWNER)].filter(node =>
    node.isConnected && !node.closest('[hidden],[aria-hidden="true"],[inert]') &&
    getComputedStyle(node).display !== 'none' && getComputedStyle(node).visibility !== 'hidden');
  // Never pick the first retained route. Desktop chrome may be outside the
  // marked owner, so require a unique live candidate in either layout.
  if (eligible.length !== 1) return undefined;
  const owner = eligible[0];
  const href = window.location.href;
  const origin = initiatingOrigin ?? document.activeElement;
  const primaryJump = key === 'map' || key === 'points' || key === 'comments';
  const atFallback = !!initiatingOrigin && atDocumentFallback?.origin === initiatingOrigin && !activationKey && hasArticleAtFallbackFocus(initiatingOrigin);
  if (initiatingOrigin && initiatingOrigin !== document.activeElement && !atFallback &&
      (initiatingOrigin.isConnected || (document.activeElement !== document.body && document.activeElement !== document.documentElement))) return undefined;
  // The actual article route can claim the complete scroll/focus transaction.
  // Standalone consumers retain the original focus-only fallback; a claimed
  // request must never leave a second independent focus loop running.
  if (origin instanceof HTMLElement && origin !== document.body && origin !== document.documentElement && primaryJump) {
    let delegated: (() => void) | undefined;
    window.dispatchEvent(new CustomEvent('article-keyboard-jump', { detail: {
      key, owner, origin, activationKey, atDocumentFallback: atFallback,
      claim: (start: () => (() => void) | undefined) => {
        if (delegated) return false;
        delegated = start();
        return Boolean(delegated);
      },
    } }));
    if (delegated) {
      cancelPrevious = delegated;
      // The route owns expiry/cancellation. The triggering chip may be
      // replaced by hydrated/sticky chrome without retiring the reader.
      // Keep a nonempty return for RNW's duplicate keyboard press guard.
      return () => {};
    }
  }
  if (primaryJump && initiatingOrigin) return undefined;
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
    if (section && primaryJump) {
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
