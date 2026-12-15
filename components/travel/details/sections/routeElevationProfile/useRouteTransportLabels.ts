import { useEffect, useState } from 'react'

import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import type { FilterDictionaryOption } from '@/types/types'

const isDictionaryId = (hint: string): boolean => /^\d+$/.test(hint)

export function useRouteTransportLabels(hints: readonly string[]): string[] {
  const locale = useLocaleRevision()
  const hasIds = hints.some(isDictionaryId)
  const [dictionary, setDictionary] = useState<{
    locale: typeof locale
    entries: FilterDictionaryOption[]
  } | null>(null)

  useEffect(() => {
    if (!hasIds) return
    const controller = new AbortController()

    // Keep the shared dictionary out of the article's eager startup path.
    // Metro may return a bare thenable; normalize it before chaining.
    void Promise.resolve(import('@/api/miscOptimized'))
      .then(({ fetchFiltersOptimized }) => controller.signal.aborted
        ? null
        : fetchFiltersOptimized({ lang: locale, signal: controller.signal }))
      .then((filters) => {
        if (filters && !controller.signal.aborted) {
          setDictionary({ locale, entries: filters.transports })
        }
      })
      .catch(() => {
        // Transport is supplementary: retain usable text, never expose an ID.
      })

    return () => controller.abort()
  }, [hasIds, locale])

  const entries = dictionary?.locale === locale ? dictionary.entries : []
  const labels = hints.map((hint) => isDictionaryId(hint)
    ? entries.find((entry) => entry.id === Number(hint))?.name.trim() ?? ''
    : hint)

  return [...new Set(labels.filter(Boolean))]
}
