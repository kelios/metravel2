import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ADDRESS_SEARCH_MIN_LENGTH,
  addressSearchCooldownMs,
  addressSearchFailureKind,
  useAddressSearchQuery,
  type AddressSearchFailure,
  type AddressSearchResult,
} from '@/api/addressSearch'
import { isValidCoordinate } from '@/utils/coordinateValidator'
import type { MapCitySearchResult, MapCitySelection } from '@/types/mapUi'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'

/**
 * Населённый пункт — сам объект ответа, а не адрес внутри него: `category`
 * провайдера (`osm_key=osm_value`) называет класс именно этого объекта. Граница
 * на уровне города (`boundary=administrative` в слое `city`) — тоже город.
 */
const SETTLEMENT_CATEGORIES = new Set(['place=city', 'place=town', 'place=village', 'place=hamlet', 'place=municipality'])
const isSettlement = (result: AddressSearchResult) =>
  (result.category !== null && SETTLEMENT_CATEGORIES.has(result.category))
  || (result.layer === 'city' && (result.category === null || result.category === 'boundary=administrative'))
// Only this consumer, in this JS context. This is not an application-wide SLA.
let lastCityRequestAt = -Infinity
const CITY_REQUEST_INTERVAL_MS = 1000

/**
 * #4449: ответ шлюза `POST /api/routing/address-search/` → город для карты.
 * Улица, музей или остановка с тем же именем городом не становятся.
 */
export function resolveMapCity(result: AddressSearchResult): MapCitySearchResult | null {
  if (!result || !isSettlement(result)) return null
  const { lat, lng } = result
  const label = result.label.trim()
  if (!label || !isValidCoordinate(lat, lng)) return null
  return { id: `${result.id}:${lat},${lng}`, label, lat, lng }
}

export function useMapCitySearch({
  query,
  enabled,
  onSelect,
}: {
  query: string
  enabled: boolean
  onSelect: (city: MapCitySelection) => void
}) {
  const trimmed = query.trim()
  const locale = useLocaleRevision()
  const requestKey = JSON.stringify([trimmed, locale])
  const eligible = enabled && trimmed.length >= ADDRESS_SEARCH_MIN_LENGTH
  const [requestedKey, setRequestedKey] = useState<string | null>(null)
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null)
  const active = eligible && requestedKey === requestKey
  useEffect(() => {
    if (!eligible || requestedKey !== requestKey) setRequestedKey(null)
  }, [eligible, requestKey, requestedKey])
  useEffect(() => {
    if (cooldownUntil === null) return
    const timer = setTimeout(() => setCooldownUntil(null), Math.max(0, cooldownUntil - Date.now()))
    return () => clearTimeout(timer)
  }, [cooldownUntil])
  const takeRequestSlot = useCallback(() => {
    const now = Date.now()
    // Пауза после отказа шлюза с `Retry-After` (лимит, бюджет) — общая для всех
    // полей явного поиска: раньше неё ни «Найти», ни «Повторить» не шлют запрос.
    const nextAllowedAt = Math.max(lastCityRequestAt + CITY_REQUEST_INTERVAL_MS, now + addressSearchCooldownMs('search', now))
    if (now < nextAllowedAt) {
      setCooldownUntil(nextAllowedAt)
      return false
    }
    lastCityRequestAt = now
    setCooldownUntil(now + CITY_REQUEST_INTERVAL_MS)
    return true
  }, [])
  // #4449: свой шлюз, а не публичный Nominatim (OSMF запрещает автодополнение с
  // клиента). Поиск города уже запускается действием («Найти город вне
  // области», «Найти среди всех городов»), поэтому сразу явный режим `search`
  // (серверный Nominatim, находит кириллицу); повтор только по кнопке.
  const { data, error, isFetching, isPending, isError, refetch } = useAddressSearchQuery({ query: trimmed, enabled: active, mode: 'search' })
  const status = !eligible ? null : !active ? 'idle' : isFetching || isPending
    ? 'pending' : isError ? 'error' : 'settled'
  const failure: AddressSearchFailure | null = status === 'error' ? addressSearchFailureKind(error) : null
  // Отказ назвал паузу: «Повторить» недоступен до её конца.
  useEffect(() => {
    if (status !== 'error') return
    const blockedMs = addressSearchCooldownMs('search')
    if (blockedMs > 0) setCooldownUntil((until) => Math.max(until ?? 0, Date.now() + blockedMs))
  }, [status])
  const results = useMemo(() => {
    if (status !== 'settled') return []
    return (data ?? []).map(resolveMapCity).filter((city): city is MapCitySearchResult => city !== null)
  }, [data, status])
  const current = useRef({ results, onSelect, eligible, active, requestKey, isFetching, isError, refetch })
  current.current = { results, onSelect, eligible, active, requestKey, isFetching, isError, refetch }
  const request = useCallback(() => {
    const live = current.current
    if (!live.eligible || live.active || !takeRequestSlot()) return false
    setRequestedKey(live.requestKey)
    return true
  }, [takeRequestSlot])
  const select = useCallback((city: MapCitySearchResult) => {
    // Read the current offer, not the response/handler from an earlier query.
    const candidate = current.current.results.find(result => result.id === city.id && result.lat === city.lat && result.lng === city.lng)
    if (candidate) current.current.onSelect({ lat: candidate.lat, lng: candidate.lng, label: candidate.label })
  }, [])
  const retry = useCallback(() => {
    const live = current.current
    if (!live.active || !live.isError || live.isFetching || !takeRequestSlot()) return false
    void live.refetch()
    return true
  }, [takeRequestSlot])
  return { status, failure, results, select, retry, request, coolingDown: cooldownUntil !== null }
}
