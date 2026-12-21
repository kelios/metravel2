import React from 'react'

import {
  ADDRESS_SEARCH_SUBMIT_MIN_LENGTH,
  addressSearchCooldownMs,
  addressSearchFailureKind,
  normalizeAddressSearchText,
  searchAddresses,
  type AddressSearchFailure,
} from '@/api/addressSearch'
import { getActiveLocale } from '@/i18n'
import type { MapUiApi } from '@/types/mapUi'

export type UserPointsSearchMarker = { lat: number; lng: number; label?: string }

export type UserPointsGeocodeStatus = 'idle' | 'pending' | 'found' | 'empty' | 'error'

export type UserPointsGeocodeState = {
  marker: UserPointsSearchMarker | null
  /** Применённый запрос, который можно искать на карте (после нормализации). */
  query: string
  status: UserPointsGeocodeStatus
  /** Коллекция по запросу пуста — можно предложить «Найти на карте». */
  canLookup: boolean
  /** Шлюз отказал: не «ничего не найдено», а ошибка с повтором (#4449). */
  failure: AddressSearchFailure | null
  /** Пауза после отказа с `Retry-After`: «Повторить» ждёт её конца. */
  coolingDown: boolean
  /** Явное действие: Enter в поиске или кнопка «Найти на карте». */
  request: () => void
  retry: () => void
}

const GEOCODE_HIT_ZOOM = 13
const GEOCODE_FALLBACK_ZOOM = 10

type Params = {
  appliedSearchQuery: string
  /**
   * Текст поля прямо сейчас. Пока дебаунс его не применил, коллекция и
   * «Найти на карте» ещё про прежний запрос: Enter в эту паузу не ищет на карте
   * прежний текст (#4449). Без него — применённый запрос.
   */
  searchQuery?: string
  filteredPoints: ReadonlyArray<unknown>
  isSearching: boolean
  mapUiApi: MapUiApi | null
  /**
   * Куда смотреть, если геокодер ничего не нашёл: геолокация или центр
   * коллекции (#3135; раньше — зашитый Минск). `null` — карту не двигаем. Он
   * же смещает выдачу поиска (`focus`, #4449).
   */
  fallbackCenter: { lat: number; lng: number } | null
}

/**
 * Поиск без результатов в коллекции → место на карте (#3135: вынесено из
 * `PointsListGrid`).
 *
 * #4449: только по явному действию (Enter в поле поиска или кнопка «Найти на
 * карте»), а не по вводу: источник — явный поиск своего шлюза
 * `POST /api/routing/address-search/` (`mode: "search"`, серверный Nominatim с
 * лимитом 1 запрос/с на всё приложение), который находит и кириллицу. Тот же
 * запрос повторно не уходит; отказ шлюза карту не двигает и маркер не ставит, а
 * возвращается как `failure` с `retry` (не раньше `Retry-After`). Смена запроса
 * или найденные в коллекции точки сбрасывают результат.
 */
export function useUserPointsGeocode({
  appliedSearchQuery,
  searchQuery = appliedSearchQuery,
  filteredPoints,
  isSearching,
  mapUiApi,
  fallbackCenter,
}: Params): UserPointsGeocodeState {
  const [searchMarker, setSearchMarker] = React.useState<UserPointsSearchMarker | null>(null)
  const [status, setStatus] = React.useState<UserPointsGeocodeStatus>('idle')
  const [failure, setFailure] = React.useState<AddressSearchFailure | null>(null)
  const [requested, setRequested] = React.useState<{ query: string; revision: number } | null>(null)
  const [, setCooldownRevision] = React.useState(0)
  const fallbackRef = React.useRef(fallbackCenter)
  fallbackRef.current = fallbackCenter
  // Запрос уходит по действию, а не по смене идентичности API карты.
  const mapUiApiRef = React.useRef(mapUiApi)
  mapUiApiRef.current = mapUiApi

  const query = normalizeAddressSearchText(String(appliedSearchQuery || ''))
  const inputApplied = normalizeAddressSearchText(String(searchQuery || '')) === query
  const canLookup =
    query.length >= ADDRESS_SEARCH_SUBMIT_MIN_LENGTH && inputApplied && filteredPoints.length === 0 && !isSearching
    && Boolean(mapUiApi?.focusOnCoord)

  // Запрос сменился или коллекция что-то нашла: прежний результат не про неё.
  const resetKey = filteredPoints.length > 0 ? null : query
  const resetKeyRef = React.useRef(resetKey)
  React.useEffect(() => {
    if (resetKeyRef.current === resetKey) return
    resetKeyRef.current = resetKey
    setRequested(null)
    setSearchMarker(null)
    setFailure(null)
    setStatus('idle')
  }, [resetKey])

  React.useEffect(() => {
    if (!requested || !mapUiApiRef.current?.focusOnCoord) return undefined
    const controller = new AbortController()
    const focusOn = (lat: number, lng: number, zoom: number) => {
      try {
        mapUiApiRef.current?.focusOnCoord?.(`${lat},${lng}`, { zoom })
      } catch {
        // noop
      }
    }
    setStatus('pending')
    setFailure(null)
    searchAddresses(requested.query, getActiveLocale(), {
      mode: 'search',
      focus: fallbackRef.current,
      signal: controller.signal,
    })
      .then((results) => {
        if (controller.signal.aborted) return
        const hit = results[0]
        if (!hit) {
          // Ничего не нашли: карту ведём к геолокации/центру коллекции, но
          // маркер «найдено» не ставим — пустой ответ не выглядит находкой.
          setSearchMarker(null)
          setStatus('empty')
          const fallback = fallbackRef.current
          if (fallback) focusOn(fallback.lat, fallback.lng, GEOCODE_FALLBACK_ZOOM)
          return
        }
        setSearchMarker({ lat: hit.lat, lng: hit.lng, label: hit.label })
        setStatus('found')
        focusOn(hit.lat, hit.lng, GEOCODE_HIT_ZOOM)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setSearchMarker(null)
        setStatus('error')
        setFailure(addressSearchFailureKind(error))
      })
    return () => controller.abort()
  }, [requested])

  const cooldownMs = status === 'error' ? addressSearchCooldownMs('search') : 0
  React.useEffect(() => {
    if (cooldownMs <= 0) return undefined
    const timer = setTimeout(() => setCooldownRevision((revision) => revision + 1), cooldownMs + 50)
    return () => clearTimeout(timer)
  }, [cooldownMs])

  // Пауза лимита здесь не глушит действие: `searchAddresses` откажет без сети,
  // и отказ покажется с «Повторить» вместо молчащей кнопки.
  const request = React.useCallback(() => {
    if (!canLookup) return
    setRequested((current) => {
      // Тот же запрос уже найден/не найден/в пути — второй раз не ищем.
      if (current?.query === query && status !== 'error') return current
      return { query, revision: (current?.revision ?? 0) + 1 }
    })
  }, [canLookup, query, status])

  const retry = React.useCallback(() => {
    if (addressSearchCooldownMs('search') > 0) return
    setRequested((current) => (current ? { ...current, revision: current.revision + 1 } : current))
  }, [])

  return {
    marker: searchMarker,
    query,
    status,
    canLookup,
    failure,
    coolingDown: cooldownMs > 0,
    request,
    retry,
  }
}
