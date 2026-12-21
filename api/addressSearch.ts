import { useQuery } from '@tanstack/react-query'

import { apiClient } from '@/api/client'
import { queryKeys } from '@/api/queryKeys'
import { getActiveLocale } from '@/i18n'
import type { SupportedLocale } from '@/i18n/config'

/**
 * #4118/#4449: прямой поиск адресов идёт только через свой шлюз
 * `POST /api/routing/address-search/` (#4320, #4450). Публичный Nominatim
 * клиентское автодополнение запрещает, поэтому запасного пути на него или на
 * демо Photon нет: отказ шлюза — честная ошибка.
 *
 * Два режима шлюза (#4450):
 * - `suggest` — подсказки на лету (HeiGIT Photon). Photon не находит русские
 *   названия («Минск», «Брест»), поэтому при кириллице во вводе живых запросов
 *   нет вовсе (`addressSearchAllowsLiveSuggest`); запрос уходит после паузы
 *   ввода (дебаунс у поля), не короче `ADDRESS_SEARCH_MIN_LENGTH`.
 * - `search` — явный поиск (Enter, кнопка «Найти», поиск по действию) через
 *   серверный Nominatim: находит любую письменность, но глобально один запрос в
 *   секунду и 10 в минуту на клиента. Уходит только по действию пользователя;
 *   повтор того же текста отдаёт кэш React Query по ключу.
 *
 * Автоповторов нет, кроме одного: `address_search_busy` в `search` — штатный
 * ответ, когда двое ищут одновременно; он повторяется один раз через
 * `Retry-After` (не дольше `BUSY_RETRY_MAX_MS`). Устаревший запрос отменяет
 * React Query через `signal`, когда ключ сменился или поле ушло со страницы, —
 * вместе с ожиданием повтора.
 */
export const ADDRESS_SEARCH_MIN_LENGTH = 3
/** Явный поиск принимает и короткие названия («Ош»): нижняя граница шлюза — 2. */
export const ADDRESS_SEARCH_SUBMIT_MIN_LENGTH = 2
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

export type AddressSearchMode = 'suggest' | 'search'
export type AddressSearchFocus = { lat: number; lng: number }

// Кириллица (основной блок и дополнение): Photon по ней не находит (#4450).
const CYRILLIC = /[\u0400-\u052F]/

/** Подсказки на лету допустимы только без кириллицы во вводе (#4449). */
export const addressSearchAllowsLiveSuggest = (text: string): boolean => !CYRILLIC.test(text)

/**
 * `focus` смещает выдачу явного поиска к центру (viewbox, не фильтр). Точность
 * до сотых (~1 км) смещению не нужна, а ключ кэша от неё не дробится при
 * каждом сдвиге карты.
 */
export const normalizeAddressSearchFocus = (
  focus: AddressSearchFocus | null | undefined,
): AddressSearchFocus | null => {
  if (!focus || !Number.isFinite(focus.lat) || !Number.isFinite(focus.lng)) return null
  if (Math.abs(focus.lat) > 90 || Math.abs(focus.lng) > 180) return null
  return { lat: Math.round(focus.lat * 100) / 100, lng: Math.round(focus.lng * 100) / 100 }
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

export type SearchAddressesOptions = {
  mode?: AddressSearchMode
  focus?: AddressSearchFocus | null
  signal?: AbortSignal
}

// Один автоповтор `address_search_busy`: пауза из `Retry-After`, но не дольше.
const BUSY_RETRY_DEFAULT_MS = 1000
const BUSY_RETRY_MAX_MS = 3000

const errorCode = (error: unknown): unknown =>
  ((error as { data?: { code?: unknown } | null } | null)?.data ?? null)?.code

/** Секунды `Retry-After` отказа (шлюз и DRF отдают целые секунды); иначе `null`. */
export const addressSearchRetryAfterMs = (error: unknown): number | null => {
  const seconds = Number((error as { retryAfterHeader?: unknown } | null)?.retryAfterHeader)
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) * 1000 : null
}

const waitUnlessAborted = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const abortError = () => Object.assign(new Error('Aborted'), { name: 'AbortError' })
    if (signal?.aborted) {
      reject(abortError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })

// Пауза после отказа с `Retry-After` (лимит, бюджет, занятый слот) — на режим и
// на весь JS-контекст: лимит шлюза общий для всех полей, и пока он не истёк,
// ни ввод, ни Enter, ни «Повторить» не шлют запрос впустую.
const blockedUntil: Record<AddressSearchMode, number> = { suggest: 0, search: 0 }

export const addressSearchCooldownMs = (mode: AddressSearchMode, now: number = Date.now()): number =>
  Math.max(0, blockedUntil[mode] - now)

const noteFailure = (mode: AddressSearchMode, error: unknown) => {
  const status = (error as { status?: unknown } | null)?.status
  const retryAfterMs = status === 429 || status === 503 ? addressSearchRetryAfterMs(error) : null
  if (retryAfterMs !== null) blockedUntil[mode] = Math.max(blockedUntil[mode], Date.now() + retryAfterMs)
}

/**
 * Запрос в паузу лимита отказывает сразу, без сети, тем же «лимитом» (429), что
 * назвал паузу: поле честно показывает отказ с «Повторить», а не молчит. Пауза
 * соблюдается здесь, а не выключением запроса (`enabled`): React Query сам
 * перезапросил бы ошибку при обратном включении, то есть повторил бы отказ без
 * действия пользователя.
 */
const cooldownRefusal = () =>
  Object.assign(new Error('address_search_cooldown'), { status: 429, data: { code: 'address_search_cooldown' } })

/** Только для тестов: сбросить паузы после отказов. */
export const resetAddressSearchCooldownsForTests = () => {
  blockedUntil.suggest = 0
  blockedUntil.search = 0
}

const requestAddresses = async (
  text: string,
  lang: SupportedLocale,
  mode: AddressSearchMode,
  focus: AddressSearchFocus | null,
  signal?: AbortSignal,
) => {
  const body: Record<string, unknown> = { text, lang }
  // `suggest` — значение шлюза по умолчанию: тело подсказок прежнее (#4118).
  if (mode === 'search') body.mode = 'search'
  if (focus) body.focus = focus
  const payload = await apiClient.request<unknown>('/routing/address-search/', {
    method: 'POST',
    body: JSON.stringify(body),
    // Шлюз анонимный: сессия и токен ему не нужны.
    skipAuth: true,
    signal,
  })
  return parseAddressSearchResponse(payload)
}

export async function searchAddresses(
  text: string,
  lang: SupportedLocale,
  { mode = 'suggest', focus = null, signal }: SearchAddressesOptions = {},
): Promise<AddressSearchResult[]> {
  const normalizedFocus = normalizeAddressSearchFocus(focus)
  if (addressSearchCooldownMs(mode) > 0) throw cooldownRefusal()
  try {
    return await requestAddresses(text, lang, mode, normalizedFocus, signal)
  } catch (error) {
    if (mode !== 'search' || errorCode(error) !== 'address_search_busy' || signal?.aborted) {
      noteFailure(mode, error)
      throw error
    }
    // Занятый слот Nominatim — не лимит: один тихий повтор, затем честный отказ.
    await waitUnlessAborted(Math.min(addressSearchRetryAfterMs(error) ?? BUSY_RETRY_DEFAULT_MS, BUSY_RETRY_MAX_MS), signal)
    try {
      return await requestAddresses(text, lang, mode, normalizedFocus, signal)
    } catch (retryError) {
      noteFailure(mode, retryError)
      throw retryError
    }
  }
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

export function useAddressSearchQuery({
  query,
  enabled,
  mode = 'suggest',
  focus = null,
}: {
  query: string
  enabled: boolean
  mode?: AddressSearchMode
  /** Только для `search`: центр, к которому смещается выдача. */
  focus?: AddressSearchFocus | null
}) {
  const text = normalizeAddressSearchText(query)
  const locale = getActiveLocale()
  const searchFocus = mode === 'search' ? normalizeAddressSearchFocus(focus) : null
  const minLength = mode === 'search' ? ADDRESS_SEARCH_SUBMIT_MIN_LENGTH : ADDRESS_SEARCH_MIN_LENGTH
  return useQuery<AddressSearchResult[]>({
    queryKey: queryKeys.routingAddressSearch(text, locale, mode, searchFocus),
    enabled: enabled && text.length >= minLength,
    // Повтор только по кнопке: автоповтор тратит общий бюджет и упирается в тот
    // же лимит (единственный тихий повтор занятого слота — в `searchAddresses`).
    retry: false,
    // Офлайн запрос не встаёт на паузу (`online` молча оставил бы поле в
    // «ничего не найдено»), а честно падает отказом сети. Фокус, возврат сети и
    // повторный монтаж не перезапрашивают: запрос уходит только по вводу,
    // Enter или кнопке.
    networkMode: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    staleTime: ADDRESS_SEARCH_STALE_TIME_MS,
    gcTime: ADDRESS_SEARCH_GC_TIME_MS,
    queryFn: ({ signal }) => searchAddresses(text, locale, { mode, focus: searchFocus, signal }),
  })
}
