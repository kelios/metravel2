/** DOM details stay here; the hook owns native measurement and lazy retries. */
type RefLike = {
  getScrollableNode?: () => unknown;
  _scrollNode?: unknown;
  _innerViewNode?: unknown;
  _nativeNode?: unknown;
  _domNode?: unknown;
};
type ScrollOptions = ScrollToOptions & { x?: number; y?: number; animated?: boolean };
export type SectionScrollEnvironment = {
  document: Document;
  window: Window;
  resolveOffset: (container: HTMLElement | null) => number;
  /** Browser-native method, bypassing RNW's own x/y/animated override. */
  nativeScrollTo?: (this: Element, options: ScrollToOptions) => void;
  behavior?: 'smooth' | 'instant';
};
const asRef = (value: unknown): RefLike | null => value !== null && typeof value === 'object' ? value as RefLike : null;

function asElement(value: unknown, document: Document): HTMLElement | null {
  const node = value as HTMLElement | null;
  return node?.nodeType === 1 && node.ownerDocument === document && node.isConnected &&
    typeof node.getBoundingClientRect === 'function' ? node : null;
}

function resolveElement(key: string, anchor: unknown, document: Document): HTMLElement | null {
  // Avoid selector interpolation for an unrecognised key, including quotes.
  const byAttr = Array.from(document.querySelectorAll<HTMLElement>('[data-section-key]'))
    .find(node => node.getAttribute('data-section-key') === key);
  if (byAttr) return byAttr;
  const ref = asRef(anchor);
  const node = asElement(ref?._nativeNode, document) ?? asElement(ref?._domNode, document) ?? asElement(anchor, document);
  if (node && !node.getAttribute('data-section-key')) node.setAttribute('data-section-key', key);
  return node;
}

const canScroll = (node: HTMLElement | null): node is HTMLElement => !!node && node.scrollHeight > node.clientHeight + 2;

function resolveContainer(target: HTMLElement, scrollRef: unknown, env: SectionScrollEnvironment): HTMLElement | null {
  const ref = asRef(scrollRef);
  let primary: unknown;
  try { primary = ref?.getScrollableNode?.(); } catch { /* use other documented/legacy wrappers */ }
  for (const candidate of [primary, ref?._scrollNode, ref?._innerViewNode, ref?._nativeNode, ref?._domNode]) {
    const node = asElement(candidate, env.document);
    if (canScroll(node) && node !== target && node.contains(target)) return node;
  }
  for (let node = target.parentElement; node && node !== env.document.body; node = node.parentElement) {
    try {
      const overflow = env.window.getComputedStyle(node).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && canScroll(node)) return node;
    } catch { /* continue to next ancestor */ }
  }
  return null;
}

export function performSectionElementScroll(
  node: HTMLElement, top: number, nativeScrollTo?: SectionScrollEnvironment['nativeScrollTo'], behavior: 'smooth' | 'instant' = 'smooth',
): boolean {
  if (behavior === 'instant') {
    // Even an already aligned position can be one frame of an earlier smooth
    // animation. An explicit instant park cancels that animation, not just its
    // pending timers. Do not fall back to another animated RNW scroll.
    let issued = false;
    try { if (nativeScrollTo) { nativeScrollTo.call(node, { top, behavior: 'instant' }); issued = true; } } catch { /* legacy browser */ }
    if (!issued || Math.abs(node.scrollTop - top) > 1) {
      try { node.scrollTo({ top, behavior: 'instant' }); issued = true; } catch { /* legacy RNW */ }
    }
    if (!issued || Math.abs(node.scrollTop - top) > 1) {
      try { node.scrollTo({ x: 0, y: top, animated: false } as ScrollOptions); issued = true; } catch { /* legacy wrapper */ }
    }
    if (!issued || Math.abs(node.scrollTop - top) > 1) {
      try { node.scrollTop = top; return true; } catch { return issued; }
    }
    return issued;
  }
  // Native smooth scrolling is asynchronous. Do not treat unchanged scrollTop in the same frame as failure.
  if (nativeScrollTo) {
    try { nativeScrollTo.call(node, { top, behavior: 'smooth' }); return true; } catch { /* non-standard implementations */ }
  }
  const before = node.scrollTop;
  const scrollTo = node.scrollTo as ((options: ScrollOptions) => void) | undefined;
  try {
    if (scrollTo) {
      scrollTo.call(node, { top, behavior: 'smooth' });
      if (Math.abs(node.scrollTop - before) >= 1 || Math.abs(top - before) < 1) return true;
    }
  } catch { /* legacy RNW/webview signature */ }
  try {
    if (scrollTo) {
      scrollTo.call(node, { x: 0, y: top, animated: true });
      if (Math.abs(node.scrollTop - before) >= 1 || Math.abs(top - before) < 1) return true;
    }
  } catch { /* final fallback */ }
  try { node.scrollTop = top; return true; } catch { return false; }
}

export function scrollWebSection(key: string, anchor: unknown, scrollRef: unknown, env: SectionScrollEnvironment): boolean {
  const target = resolveElement(key, anchor, env.document);
  if (!target) return false;
  const container = resolveContainer(target, scrollRef, env);
  if (container) {
    const requestedTop = Math.max(0, Math.round(container.scrollTop + target.getBoundingClientRect().top - container.getBoundingClientRect().top - env.resolveOffset(container)));
    const top = env.behavior === 'instant' ? Math.min(requestedTop, Math.max(0, container.scrollHeight - container.clientHeight)) : requestedTop;
    return Number.isFinite(top) && performSectionElementScroll(container, top, env.nativeScrollTo, env.behavior);
  }
  const y = Math.max(0, Math.round((env.window.pageYOffset ?? env.window.scrollY ?? 0) + target.getBoundingClientRect().top - env.resolveOffset(null)));
  if (!Number.isFinite(y)) return false;
  if (typeof env.window.scrollTo === 'function') {
    try { env.window.scrollTo({ top: y, behavior: env.behavior ?? 'smooth' }); return true; } catch { /* last resort */ }
  }
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: env.behavior ?? 'smooth', block: 'start', inline: 'nearest' });
    return true;
  }
  return false;
}

/** All section transactions use the same abort-owned reader/history listeners. */
export function listenForSectionNavigation(signal: AbortSignal, reader: (event: Event) => void, cancel: () => void): void {
  const options = { capture: true, passive: true, signal };
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown']) window.addEventListener(type, reader, options);
  window.addEventListener('popstate', cancel, options);
  window.addEventListener('hashchange', cancel, options);
}
