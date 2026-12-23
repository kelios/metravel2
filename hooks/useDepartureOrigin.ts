import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { Platform } from 'react-native'

import { useDepartureOriginStore } from '@/stores/departureOriginStore'
import {
  applyDepartureOriginToSearchParams,
  DEPARTURE_ORIGIN_URL_KEYS,
  isSameDepartureOrigin,
  readDepartureOriginFromParams,
  type DepartureOrigin,
} from '@/utils/departureOrigin'

/**
 * #3567: выбранный город отправления для отрисовки. На сервере и при гидратации
 * — `null` (сохранённый выбор есть только в localStorage клиента), после неё
 * React сам перерисует подписчика, но только если выбор действительно есть:
 * карточки каталога без выбранного города лишнего кадра не получают.
 */
const subscribeOrigin = (onChange: () => void) => useDepartureOriginStore.subscribe(onChange)
const readOrigin = () => useDepartureOriginStore.getState().origin
const readServerOrigin = (): DepartureOrigin | null => null
const originParamSignature = (routeKey: string, params: URLSearchParams) =>
  JSON.stringify([routeKey, ...DEPARTURE_ORIGIN_URL_KEYS.map((key) => params.getAll(key))])

export function useDepartureOrigin(): DepartureOrigin | null {
  return useSyncExternalStore(subscribeOrigin, readOrigin, readServerOrigin)
}

/**
 * #3567: адрес страницы ↔ выбранный город. При входе город из ссылки важнее
 * сохранённого выбора и становится текущим; дальше каждое изменение выбора
 * переписывает `from`/`from_lat`/`from_lng` через `history.replaceState`
 * (как остальные условия каталога, #3569). Только web и только там, где
 * `enabled` (каталог, карта).
 */
export function useDepartureOriginUrlSync(enabled: boolean): void {
  const { from, from_lat: fromLat, from_lng: fromLng, from__lat: fromLatAlias, from__lng: fromLngAlias } = useLocalSearchParams()
  // Expo params trigger the effect on SPA navigation; browser URL remains the
  // source because our replaceState does not update Expo's params.
  const routeOriginKey = JSON.stringify([from, fromLat, fromLng, fromLatAlias, fromLngAlias])
  const origin = useDepartureOriginStore((state) => state.origin)
  const setOrigin = useDepartureOriginStore((state) => state.setOrigin)
  const seenParamsRef = useRef<string | null>(null)

  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof window === 'undefined') {
      seenParamsRef.current = null
      return
    }

    const url = new URL(window.location.href)
    const signature = originParamSignature(routeOriginKey, url.searchParams)
    if (signature !== seenParamsRef.current) {
      seenParamsRef.current = signature
      const fromUrl = readDepartureOriginFromParams(url.searchParams)
      if (fromUrl && !isSameDepartureOrigin(origin, fromUrl)) {
        setOrigin(fromUrl)
        return
      }
    }
    if (!applyDepartureOriginToSearchParams(url.searchParams, origin)) return
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    seenParamsRef.current = originParamSignature(routeOriginKey, url.searchParams)
  }, [enabled, origin, routeOriginKey, setOrigin])
}
