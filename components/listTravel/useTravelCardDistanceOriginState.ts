import { useEffect, useMemo, useState } from 'react'

import { useDepartureOrigin } from '@/hooks/useDepartureOrigin'

import type { CardDistanceOrigin } from './travelCardDecisionMeta'

type LatLng = { lat: number; lng: number }

const isUsable = (point: LatLng | null): point is LatLng =>
  !!point &&
  Number.isFinite(point.lat) &&
  Number.isFinite(point.lng) &&
  point.lat >= -90 &&
  point.lat <= 90 &&
  point.lng >= -180 &&
  point.lng <= 180

let originPromise: Promise<CardDistanceOrigin | null> | null = null

/**
 * Первый кадр — без точки отсчёта, чтобы SSR и клиент совпали; карточка тогда
 * показывает только длительность. Смена только на уже известную точку (#3566).
 * Выбранный город отправления важнее геопозиции (#3567).
 */
export function useTravelCardDistanceOriginState(
  readPosition: () => Promise<LatLng | null>,
): CardDistanceOrigin | null {
  const departure = useDepartureOrigin()
  const [origin, setOrigin] = useState<CardDistanceOrigin | null>(null)

  useEffect(() => {
    let live = true
    if (!originPromise) {
      originPromise = readPosition()
        .then((point): CardDistanceOrigin | null => (isUsable(point) ? { ...point, kind: 'user' } : null))
        .catch(() => null)
    }
    originPromise.then((next) => {
      if (live && next) setOrigin(next)
    })
    return () => {
      live = false
    }
  }, [readPosition])

  return useMemo<CardDistanceOrigin | null>(
    () => (departure ? { lat: departure.lat, lng: departure.lng, kind: 'city', name: departure.name } : origin),
    [departure, origin],
  )
}
