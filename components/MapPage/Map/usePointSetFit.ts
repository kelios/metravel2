import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'

import { isValidCoordinate } from '@/utils/coordinateValidator'

import {
  beginProgrammaticMapMove,
  hasUserAdjustedMapView,
  isProgrammaticMapMoveActive,
} from './programmaticMoveSignal'
import type { Point, PointSetFit } from './types'
import { strToLatLng } from './utils'

/** Ближе этого зума смена набора точек карту не приближает. */
const POINT_SET_MAX_ZOOM = 14

type UsePointSetFitArgs = {
  L: any
  mapRef: MutableRefObject<any>
  mapInstance: any
  /** Все точки поверхности: по ним работает «Показать всё». */
  points: Pick<Point, 'coord'>[]
  hintCenter: { lat: number; lng: number } | null
  /** Стартовый вид применён (`MapLogicComponent`): раньше кадр ставит он. */
  ready: boolean
  /** Цель кадра поверхности со своим набором точек; `null` — цели нет. */
  fit: PointSetFit | null
}

/**
 * Кадр веб-карты по набору точек. Холодный старт — у `MapLogicComponent`, здесь все
 * последующие смены цели: новый ключ двигает карту один раз, обновление точек под тем
 * же ключом — нет. Возвращает подгонку под весь набор для «Показать всё».
 */
export function usePointSetFit({ L, mapRef, mapInstance, points, hintCenter, ready, fit }: UsePointSetFitArgs) {
  const fitPoints = useCallback(
    (target: Pick<Point, 'coord'>[], animate: boolean): boolean => {
      const map = mapRef.current
      if (!map || typeof L?.latLngBounds !== 'function') return false
      try {
        const latLngs = target
          .map((point) => strToLatLng(String(point?.coord ?? ''), hintCenter))
          .filter((c): c is [number, number] => Array.isArray(c) && isValidCoordinate(c[1], c[0]))
          .map(([lng, lat]) => L.latLng(lat, lng))
        if (latLngs.length === 0) return false
        beginProgrammaticMapMove()
        map.fitBounds(
          L.latLngBounds(latLngs).pad(0.2),
          animate ? { animate: true, duration: 0.35 } : { animate: false, maxZoom: POINT_SET_MAX_ZOOM },
        )
        return true
      } catch {
        // Панель карты ещё не готова: кадр останется в ожидании до следующего прохода.
        return false
      }
    },
    [L, hintCenter, mapRef],
  )

  // Жест человека с последней подгонки. Свой, а не общий `noteUserMapGesture`: тот
  // отключает и стартовую подгонку радиуса на `/map`.
  const movedByUserRef = useRef(false)
  useEffect(() => {
    if (typeof mapInstance?.on !== 'function') return
    const markMoved = () => {
      if (!isProgrammaticMapMoveActive()) movedByUserRef.current = true
    }
    mapInstance.on('dragstart', markMoved)
    mapInstance.on('zoomstart', markMoved)
    return () => {
      mapInstance.off?.('dragstart', markMoved)
      mapInstance.off?.('zoomstart', markMoved)
    }
  }, [mapInstance])

  const appliedRef = useRef({ key: fit?.key ?? null, pending: false })
  useEffect(() => {
    const applied = appliedRef.current
    const key = fit?.key ?? null
    if (applied.key !== key) {
      // Цель, пришедшая сама (позиция определилась поверх каталога), уступает жесту.
      const yields = Boolean(fit?.passive) && applied.key === null
        && (movedByUserRef.current || hasUserAdjustedMapView(mapInstance))
      applied.key = key
      // До готовности стартовый вид ставит `MapLogicComponent` по этой же цели.
      applied.pending = key !== null && ready && !yields
    }
    if (!applied.pending || !ready || !mapInstance) return
    // Результаты нового выбора могут прийти позже него: ждём непустой набор.
    if (fitPoints(fit?.points ?? points, false)) {
      applied.pending = false
      movedByUserRef.current = false
    }
  }, [fit, fitPoints, mapInstance, points, ready])

  return useCallback(() => { fitPoints(points, true) }, [fitPoints, points])
}
