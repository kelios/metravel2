// Прокрутка к узлу планировщика. Desktop-форма правки точки живёт ниже списка,
// а не внутри карточки, поэтому скролл вызывается на самой форме.

export type PlannerScrollOptions = {
  block: 'start' | 'nearest';
  behavior?: 'smooth';
};

export function scrollPlannerNodeIntoView(
  node: unknown,
  options: PlannerScrollOptions,
): void {
  const target = node as {
    scrollIntoView?: (opts: PlannerScrollOptions) => void;
  } | null;
  target?.scrollIntoView?.(options);
}

// Day navigation focuses only the chosen header after scrolling, without a
// second browser focus-induced scroll. Native callbacks remain owner-layout
// scoped by the caller's current predicate.
export function jumpPlannerDayAnchor(node: unknown, options:
  | { kind: 'web' }
  | { kind: 'page'; scroll: (node: unknown) => void }
  | { kind: 'list'; inner: unknown; current: () => boolean; scroll: (y: number) => void },
): void {
  if (!node) return;
  if (options.kind === 'web') {
    scrollPlannerNodeIntoView(node, { block: 'start' });
    (node as { focus?: (options: { preventScroll: boolean }) => void }).focus?.({ preventScroll: true });
  } else if (options.kind === 'page') options.scroll(node);
  else {
    if (!options.inner || !options.current()) return;
    (node as { measureLayout?: (inner: unknown, success: (x: number, y: number) => void, failure: () => void) => void }).measureLayout?.(
      options.inner, (_x, y) => { if (options.current() && Number.isFinite(y)) options.scroll(Math.max(0, y)); }, () => undefined,
    );
  }
}
