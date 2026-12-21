import { useCallback, useEffect, useState } from 'react'

import {
  ADDRESS_SEARCH_SUBMIT_MIN_LENGTH,
  addressSearchAllowsLiveSuggest,
  addressSearchCooldownMs,
  addressSearchFailureKind,
  normalizeAddressSearchFocus,
  normalizeAddressSearchText,
  useAddressSearchQuery,
  type AddressSearchFailure,
  type AddressSearchFocus,
  type AddressSearchMode,
  type AddressSearchResult,
} from '@/api/addressSearch'
import { getActiveLocale } from '@/i18n'
import type { SupportedLocale } from '@/i18n/config'

type Submitted = { text: string; locale: SupportedLocale; focus: AddressSearchFocus | null }

export type AddressLookup = {
  /** Чей ответ сейчас показан: явный поиск по тексту поля или подсказки. */
  mode: AddressSearchMode
  results: AddressSearchResult[]
  loading: boolean
  isError: boolean
  error: unknown
  failure: AddressSearchFailure | null
  /** Ответ на текущий текст пришёл (для «ничего не найдено»). */
  settled: boolean
  /** Текст годится для явного поиска (Enter / «Найти»). */
  canSubmit: boolean
  /**
   * Подсказок на лету для этого текста нет (кириллица), а явного поиска ещё не
   * было: поле подсказывает «Нажмите Enter / Найти».
   */
  awaitingSubmit: boolean
  /** Пауза после отказа с `Retry-After`: повтор и Enter ждут её конца. */
  coolingDown: boolean
  /** Enter или «Найти»: один запрос `search`; тот же текст — из кэша. */
  submit: () => boolean
  retry: () => void
}

/**
 * #4449: правила поиска адреса в полях с подсказками (планировщик, мастер
 * статьи, заметка) — один хук, чтобы поверхности не разошлись.
 *
 * 1. Подсказки на лету (`suggest`, Photon) — только без кириллицы во вводе:
 *    Photon её не находит, и при кириллице живых запросов нет вовсе.
 * 2. `submit` (Enter без активного варианта, кнопка «Найти») — один запрос
 *    `search` (Nominatim) для любой письменности; его ответ показывается вместо
 *    подсказок, пока текст поля тот же.
 * 3. Тот же текст повторно не уходит: ключ React Query тот же (дедуп двойного
 *    Enter); после отказа Enter повторяет запрос, но не раньше `Retry-After`.
 * 4. Текст или язык ушли от явного поиска — он закрыт: возврат к тому же тексту
 *    сам ничего не шлёт (React Query перезапросил бы при обратном включении
 *    ошибку или устаревший ответ), а ожидание повтора `busy` отменяется.
 *    Пауза лимита соблюдается в `searchAddresses` (отказ без сети), а не
 *    выключением запроса: иначе конец паузы сам повторил бы отказ.
 *
 * `liveQuery` — задебаунсенный текст, `liveEnabled` — гейт поля (фокус, черновик,
 * актуальность ввода); хук добавляет к нему правило письменности и паузу лимита.
 */
export function useAddressLookup({
  query,
  liveQuery,
  liveEnabled,
  requireCurrentLive = true,
  focus = null,
}: {
  query: string
  liveQuery: string
  liveEnabled: boolean
  /** `false` — подсказки на задебаунсенный текст видны, пока ввод его не догнал. */
  requireCurrentLive?: boolean
  focus?: AddressSearchFocus | null
}): AddressLookup {
  const text = normalizeAddressSearchText(query)
  const liveText = normalizeAddressSearchText(liveQuery)
  const locale = getActiveLocale()
  const [submitted, setSubmitted] = useState<Submitted | null>(null)
  const [, setCooldownRevision] = useState(0)
  const searchActive = submitted !== null && submitted.text === text && submitted.locale === locale

  useEffect(() => {
    if (submitted && !searchActive) setSubmitted(null)
  }, [searchActive, submitted])

  const suggest = useAddressSearchQuery({
    query: liveText,
    enabled: liveEnabled && !searchActive && addressSearchAllowsLiveSuggest(liveText),
  })
  const search = useAddressSearchQuery({
    query: submitted?.text ?? '',
    mode: 'search',
    focus: submitted?.focus ?? null,
    enabled: searchActive,
  })
  const mode: AddressSearchMode = searchActive ? 'search' : 'suggest'
  const shown = searchActive ? search : suggest
  const cooldownMs = addressSearchCooldownMs(mode)

  // Пауза лимита кончилась — перерисовать, чтобы «Повторить» снова был доступен.
  useEffect(() => {
    if (!shown.isError || cooldownMs <= 0) return undefined
    const timer = setTimeout(() => setCooldownRevision((revision) => revision + 1), cooldownMs + 50)
    return () => clearTimeout(timer)
  }, [cooldownMs, shown.isError, shown.errorUpdatedAt])

  const searchRefetch = search.refetch
  const searchIsError = searchActive && search.isError
  const searchInFlight = searchActive && search.isFetching
  const submit = useCallback(() => {
    if (text.length < ADDRESS_SEARCH_SUBMIT_MIN_LENGTH) return false
    // Запрос на этот текст уже в пути — второго нет.
    if (searchInFlight) return true
    if (searchIsError) {
      // Пауза лимита ещё идёт: отказ уже на экране, запрос впустую не шлём.
      if (addressSearchCooldownMs('search') <= 0) void searchRefetch()
      return true
    }
    setSubmitted((current) => {
      // Тот же текст — то же состояние: ни нового ключа, ни второго запроса.
      if (current?.text === text && current.locale === locale) return current
      return { text, locale, focus: normalizeAddressSearchFocus(focus) }
    })
    return true
  }, [focus, locale, searchInFlight, searchIsError, searchRefetch, text])

  const shownRefetch = shown.refetch
  const shownFetching = shown.isFetching
  const retry = useCallback(() => {
    if (shownFetching || addressSearchCooldownMs(mode) > 0) return
    void shownRefetch()
  }, [mode, shownFetching, shownRefetch])

  const isCurrent = searchActive || liveText === text || !requireCurrentLive
  const isError = isCurrent && shown.isError
  const liveAllowed = addressSearchAllowsLiveSuggest(text)
  return {
    mode,
    results: isCurrent && !shown.isError ? (shown.data ?? []) : [],
    loading: shown.isFetching,
    isError,
    error: isError ? shown.error : null,
    failure: isError ? addressSearchFailureKind(shown.error) : null,
    settled: isCurrent && shown.isSuccess && !shown.isFetching,
    canSubmit: text.length >= ADDRESS_SEARCH_SUBMIT_MIN_LENGTH,
    awaitingSubmit: !searchActive && !liveAllowed && text.length >= ADDRESS_SEARCH_SUBMIT_MIN_LENGTH,
    coolingDown: isError && cooldownMs > 0,
    submit,
    retry,
  }
}

