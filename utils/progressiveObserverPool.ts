/** One viewport observer per constructor/options for distinct targets. No change
 * to visibility thresholds, timer policies, or native loading behaviour. */
type ObserverConstructor = typeof IntersectionObserver;
type EntryListener = (entry: IntersectionObserverEntry) => void;
type Subscription = { listener: EntryListener; registeredAt: number };
type Pool = { observer: IntersectionObserver; targets: Map<Element, Subscription>; everSeen:WeakSet<Element> };
const constructors = new WeakMap<ObserverConstructor, Map<string, Pool[]>>();

export function observeProgressiveTarget(
  IntersectionObserverCtor: ObserverConstructor,
  target: Element,
  options: { rootMargin: string; threshold: number },
  listener: EntryListener,
  now = () => performance.now(),
): () => void {
  // Every existing caller observes the viewport root. Do not mix rootMargin or
  // threshold variants; a duplicate target has its own initial callback.
  const key = JSON.stringify([options.rootMargin, options.threshold]);
  let registry = constructors.get(IntersectionObserverCtor);
  if (!registry) { registry = new Map(); constructors.set(IntersectionObserverCtor, registry); }
  let pools = registry.get(key);
  if (!pools) { pools = []; registry.set(key, pools); }
  let pool = pools.find(existing => !existing.everSeen.has(target));
  if (!pool) {
    const targets = new Map<Element, Subscription>();
    const observer = new IntersectionObserverCtor(entries => {
      for (const entry of entries) {
        const subscription = targets.get(entry.target);
        // Ignore an already queued entry from before a target was (re)bound.
        if (subscription && entry.time >= subscription.registeredAt) subscription.listener(entry);
      }
    }, { root: null, rootMargin: options.rootMargin, threshold: options.threshold });
    pool = { observer, targets, everSeen:new WeakSet() };
    pools.push(pool);
  }
  const selected = pool;
  const subscription = { listener, registeredAt: now() };
  selected.targets.set(target, subscription);
  // Retained only weakly: a rebind cannot receive an old queued same-tick
  // IntersectionObserver entry from an observer still serving other targets.
  selected.everSeen.add(target);
  const release = () => {
    if (selected.targets.get(target) !== subscription) return;
    selected.targets.delete(target);
    selected.observer.unobserve(target);
    if (selected.targets.size) return;
    selected.observer.disconnect();
    const index = pools.indexOf(selected);
    if (index >= 0) pools.splice(index, 1);
    if (!pools.length) registry.delete(key);
  };
  try { selected.observer.observe(target); }
  catch (error) { release(); throw error; }
  return release;
}
