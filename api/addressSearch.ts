import { useQuery } from '@tanstack/react-query'

import { apiClient } from '@/api/client'
import { queryKeys } from '@/api/queryKeys'
import { getActiveLocale } from '@/i18n'
import type { SupportedLocale } from '@/i18n/config'

/**
 * #4118: подсказки адресов планировщика маршрута (поля «Старт/Финиш» на /map и
 * формы точек поездки) идут только через свой шлюз `POST /api/routing/address-search/`
 * (#4320, HeiGIT Photon). Публичный Nominatim автодополнение запрещает, поэтому
 * запасного пути на него или на демо Photon нет: отказ шлюза — честная ошибка.
 *
 * Бюджет шлюза общий (30 запросов в минуту на клиента и суточный лимит), поэтому
 * запрос уходит только после паузы ввода (дебаунс у поля), не короче
 * `ADDRESS_SEARCH_MIN_LENGTH`, без автоповторов; устаревший запрос отменяет
 * React Query через `signal`, когда ключ сменился.
 */
export const ADDRESS_SEARCH_MIN_LENGTH = 3
const ADDRESS_SEARCH_MAX_LENGTH = 200
const ADDRESS_SEARCH_STALE_TIME_MS = 10 * 60 * 1000
const ADDRESS_SEARCH_GC_TIME_MS = 30 * 60 * 1000

export interface AddressSearchResult {
  /** Номер в ответе: ответ на один текст неизменен, а координаты могут совпасть. */
  id: string
  label: string
  name: string
  street: string | null
  locality: string | null
  countryCode: string | null
  layer: string | null
  /** `osm_key=osm_value` провайдера или `null`. */
  category: string | null
  lat: number
  lng: number
}

/** Пробелы схлопываются так же, как на шлюзе; длина — в пределах контракта. */
export const normalizeAddressSearchText = (text: string): string =>
  text.split(/\s+/).filter(Boolean).join(' ').slice(0, ADDRESS_SEARCH_MAX_LENGTH)

const optionalText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const toResult = (item: unknown, index: number): AddressSearchResult | null => {
  if (!item || typeof item !== 'object') return null
  const raw = item as Record<string, unknown>
  const name = optionalText(raw.name)
  const lat = raw.lat
  const lng = raw.lng
  if (!name || typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null
  }
  return {
    id: String(index),
    label: optionalText(raw.label) ?? name,
    name,
    street: optionalText(raw.street),
    locality: optionalText(raw.locality),
    countryCode: optionalText(raw.country_code),
    layer: optionalText(raw.layer),
    category: optionalText(raw.category),
    lat,
    lng,
  }
}

/**
 * Ответ 200 без списка `results` — нарушение контракта, а не «ничего не
 * найдено»: пустой успех при сбое показал бы ложное пустое состояние.
 */
export class AddressSearchResponseError extends Error {
  constructor() {
    super('Address search response has no results list')
    this.name = 'AddressSearchResponseError'
  }
}

export const parseAddressSearchResponse = (payload: unknown): AddressSearchResult[] => {
  const results = (payload as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) throw new AddressSearchResponseError()
  return results
    .map(toResult)
    .filter((result): result is AddressSearchResult => result !== null)
}

export async function searchAddresses(
  text: string,
  lang: SupportedLocale,
  signal?: AbortSignal,
): Promise<AddressSearchResult[]> {
  const payload = await apiClient.request<unknown>('/routing/address-search/', {
    method: 'POST',
    body: JSON.stringify({ text, lang }),
    // Шлюз анонимный: сессия и токен ему не нужны.
    skipAuth: true,
    signal,
  })
  return parseAddressSearchResponse(payload)
}

export type AddressSearchFailure = 'connection' | 'limited' | 'unavailable'

/**
 * Что показать при отказе: 429/503 — лимит или бюджет поиска (`Retry-After`);
 * любой другой HTTP-ответ, включая 502 провайдера, и нарушенный ответ — служба
 * недоступна; без статуса — запрос не дошёл (сеть, таймаут).
 */
export const addressSearchFailureKind = (error: unknown): AddressSearchFailure => {
  if (error instanceof AddressSearchResponseError) return 'unavailable'
  const status = (error as { status?: unknown } | null)?.status
  if (typeof status !== 'number' || status <= 0) return 'connection'
  return status === 429 || status === 503 ? 'limited' : 'unavailable'
}

export function useAddressSearchQuery({ query, enabled }: { query: string; enabled: boolean }) {
  const text = normalizeAddressSearchText(query)
  const locale = getActiveLocale()
  return useQuery<AddressSearchResult[]>({
    queryKey: queryKeys.routingAddressSearch(text, locale),
    enabled: enabled && text.length >= ADDRESS_SEARCH_MIN_LENGTH,
    // Повтор только по кнопке: автоповтор тратит общий бюджет и упирается в тот же лимит.
    retry: false,
    // Офлайн запрос не встаёт на паузу (`online` молча оставил бы поле в
    // «ничего не найдено»), а честно падает отказом сети. Фокус и возврат сети
    // не перезапрашивают: запрос уходит только по вводу или кнопке.
    networkMode: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: ADDRESS_SEARCH_STALE_TIME_MS,
    gcTime: ADDRESS_SEARCH_GC_TIME_MS,
    queryFn: ({ signal }) => searchAddresses(text, locale, signal),
  })
}
