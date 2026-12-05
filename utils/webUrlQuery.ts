/**
 * Web address as a store of page conditions (book catalogue #3695, book size #3618, place page #3617).
 *
 * `replaceWebUrlQuery` rewrites only the keys the caller owns through `history.replaceState`:
 * no new history entry and no router navigation, so a filter click neither grows «Back» nor
 * re-mounts the screen. Foreign keys (utm, `from`) and the hash are kept; an empty value removes
 * its key, so the default state keeps the plain address.
 *
 * Reading happens after hydration only (docs/RULES.md → «Web loading and hydration policy»): the
 * static HTML knows no query, so the first client render must match it.
 */
export function readWebUrlQuery(): URLSearchParams | null {
  if (typeof window === 'undefined' || !window.location) return null;
  return new URLSearchParams(window.location.search);
}

export function replaceWebUrlQuery(params: Readonly<Record<string, string | null | undefined>>): boolean {
  if (typeof window === 'undefined' || !window.history?.replaceState) return false;
  const current = new URL(window.location.href);
  const next = new URLSearchParams(current.search);
  for (const [key, value] of Object.entries(params)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  const search = next.toString();
  const target = `${current.pathname}${search ? `?${search}` : ''}${current.hash}`;
  if (target === `${current.pathname}${current.search}${current.hash}`) return false;
  window.history.replaceState(window.history.state, '', target);
  return true;
}
