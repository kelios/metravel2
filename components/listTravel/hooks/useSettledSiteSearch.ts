import { useEffect, useMemo, useState } from 'react'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { PLACES_SEARCH_DEBOUNCE_MS } from '@/utils/catalogSearchPolicy'
import { normalizeSiteSearchText, SITE_SEARCH_MIN_QUERY_LENGTH } from '@/utils/siteSearchQuestCity'

export type CatalogSearchEntry = { value: string; applyImmediately: boolean }

// Keep the spelling used by article/facet/place APIs. Use the existing
// normalized minimum (Unicode code points), not an unrelated input cutoff.
export function isShortSiteSearch(value: string) {
  return value.trim() !== '' && Array.from(normalizeSiteSearchText(value)).length < SITE_SEARCH_MIN_QUERY_LENGTH
}

export function useSettledSiteSearch(entry: CatalogSearchEntry) {
  const text = entry.value.trim()
  const short = isShortSiteSearch(text)
  const candidate = useMemo(() => ({
    value: short ? null : text,
    // Raw edits (including a separator space mid-phrase) restart the quiet
    // interval. The network identity remains trimmed; whitespace after an
    // already committed value cannot issue another request.
    draft: entry.value,
    immediate: text === '' || entry.applyImmediately,
  }), [short, text, entry.value, entry.applyImmediately])
  const debounced = useDebouncedValue(candidate, PLACES_SEARCH_DEBOUNCE_MS, value => value.immediate)
  const [committed, setCommitted] = useState(short ? '' : text)
  // Never publish the old timer's value after a newer draft, including a short
  // draft. Clear and intentional submit are visible in their initiating render.
  const next = !short && debounced.value === text && debounced.draft === entry.value ? text : committed
  useEffect(() => { if (next !== committed) setCommitted(next) }, [committed, next])
  return { query: next, short, current: !short && text === next }
}

/** Latch only the current activation's secondary key. Existing ready keys stay
 * ready through article sort/refetch (which do not change the secondary key). */
export function useSecondarySearchReady(key: string, mayStart: boolean) {
  const [readyKey, setReadyKey] = useState<string | null>(null)
  useEffect(() => {
    if (mayStart) setReadyKey(key)
    else setReadyKey(previous => previous === key ? previous : null)
  }, [key, mayStart])
  return mayStart || readyKey === key
}
