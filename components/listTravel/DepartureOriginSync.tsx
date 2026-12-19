import { useEffect } from 'react'

import { useDepartureOrigin, useDepartureOriginUrlSync } from '@/hooks/useDepartureOrigin'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'
import { applyDepartureOriginToSearchParams, type DepartureOrigin } from '@/utils/departureOrigin'

export type DepartureOriginReport = {
  origin: DepartureOrigin | null
  /** Ключ адреса, который уже применён к выбору; `null` — адрес не синхронизируется. */
  urlKey: string | null
  /** `from`/`from_lat`/`from_lng` для ссылки на ту же выдачу. */
  urlParams: Record<string, string>
}

export type DepartureOriginSyncProps = {
  urlKey: string | null
  onReport: (report: DepartureOriginReport | null) => void
}

/**
 * #4115: выбор города и синхронизация с адресом для экрана, который держит их
 * вне своего eager-графа. Грузится вместе с `DepartureOriginPicker`; экран
 * получает выбор через `onReport` и до первого отчёта не делает запрос.
 */
export function DepartureOriginSync({ urlKey, onReport }: DepartureOriginSyncProps) {
  const rendered = useDepartureOrigin()
  useDepartureOriginUrlSync(urlKey !== null)
  useEffect(() => {
    // The URL sync above may have adopted the linked city in this same commit.
    const origin = useDepartureOriginStore.getState().origin
    const params = new URLSearchParams()
    applyDepartureOriginToSearchParams(params, origin)
    onReport({ origin, urlKey, urlParams: Object.fromEntries(params) })
  }, [onReport, rendered, urlKey])
  useEffect(() => () => onReport(null), [onReport])
  return null
}
