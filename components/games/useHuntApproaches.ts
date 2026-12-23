import { useEffect, useState } from 'react'

import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { fetchHuntApproaches } from './gameActivityApi'
import { parseHuntApproaches, type HuntApproach } from './huntApproaches'

export type HuntApproachesState = {
  /** False until the opt-in response settles. A disabled read is settled immediately. */
  ready: boolean
  /** `null` — absent or not schema 1. `[]` — confirmed empty. */
  items: HuntApproach[] | null
}

/**
 * Live exterior points. Kept off the activity query: the response is `no-store`
 * and must not sit in the five-minute catalog detail cache.
 */
export function useHuntApproaches(slug: string, enabled: boolean): HuntApproachesState {
  useTranslation()
  const lang = getActiveLocale()
  const [state, setState] = useState<{ slug: string; lang: string; items: HuntApproach[] | null } | null>(null)

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    let cancelled = false
    fetchHuntApproaches(slug, lang, controller.signal).then(body => {
      if (cancelled) return
      const record = body !== null && typeof body === 'object' ? body as Record<string, unknown> : null
      const items = record && 'hunt_approaches' in record ? parseHuntApproaches(record.hunt_approaches) : null
      setState({ slug, lang, items })
    }).catch(() => {
      if (!cancelled) setState({ slug, lang, items: null })
    })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [slug, lang, enabled])

  if (!enabled) return { ready: true, items: null }
  if (!state || state.slug !== slug || state.lang !== lang) return { ready: false, items: null }
  return { ready: true, items: state.items }
}
