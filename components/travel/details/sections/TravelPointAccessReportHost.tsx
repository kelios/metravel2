// Хозяин действия «Сообщить об изменении доступа» на точках статьи (#4357).
//
// Грузится лениво из `travelPageDeferredWidgets`: блок точек получает только
// построитель пункта меню точки (`onReady`). Пока capability бэкенда не ответила
// `enabled` с этой точкой в `point_ids` (до выката — 404), пункта нет.
//
// Гость уходит на вход с `?accessReport=<id точки>` в адресе возврата; после
// входа диалог этой точки открывается сам, а параметр снимается.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useQuery } from '@tanstack/react-query'

import {
  fetchTravelPointAccessCapability,
  travelPointAccessReportKeys,
} from '@/api/travelPointAccessReports'
import type { ActionChip } from '@/components/places/PlaceListCard.types'
import { useAuthStore } from '@/stores/authStore'
import { translate as i18nT } from '@/i18n'
import { buildLoginHref, getWebRedirectPath, normalizeInternalAuthRedirect } from '@/utils/authNavigation'
import { readRetryOnce } from '@/utils/queryRetryPolicy'
import { buildTravelPathFromTravel } from '@/utils/routePaths'
import { resolveTravelPointLabel } from '@/utils/travelDisplayLocation'

import TravelPointAccessReportDialog from './TravelPointAccessReportDialog'

export type ReportablePoint = { id?: string | number | null; address?: string | null; name?: string | null }
export type PointAccessActionsBuilder = (point: ReportablePoint) => ActionChip[]

const RETURN_PARAM = 'accessReport'
const AUTH_INTENT = 'travel-point-report'
const CAPABILITY_STALE_MS = 10 * 60 * 1000

const toPointId = (value: unknown): number | null => {
  const id = typeof value === 'number' ? value : /^[1-9]\d*$/.test(String(value ?? '')) ? Number(value) : NaN
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

/** Адрес возврата после входа: текущая статья плюс точка, диалог которой открыть. */
export function buildAccessReportReturnPath(path: string, pointId: number): string {
  const [beforeHash, ...hash] = normalizeInternalAuthRedirect(path).split('#')
  const [pathname, ...search] = beforeHash.split('?')
  const params = new URLSearchParams(search.join('?'))
  params.set(RETURN_PARAM, String(pointId))
  return [`${pathname}?${params}`, ...hash].join('#')
}

/** Web: действие точки — пункт «⋯» карточки или кнопка строки списка. */
const findReturnTarget = (pointId: number): HTMLElement | null => {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null
  return (
    document.querySelector<HTMLElement>(`[data-testid="travel-point-access-report-${pointId}"]`) ??
    document.querySelector<HTMLElement>(`[data-testid="travel-point-card-viewport-${pointId}"] [aria-expanded]`)
  )
}

type Props = {
  travel: { id?: number | string | null; slug?: string | null }
  /** `travel.travelAddress`: нужен только для подписи точки при возврате после входа. */
  points: ReadonlyArray<ReportablePoint | string>
  onReady: (builder: PointAccessActionsBuilder | null) => void
}

const pointName = (point: ReportablePoint) => {
  const raw = point.address ?? point.name ?? ''
  return resolveTravelPointLabel(raw) ?? raw
}

export default function TravelPointAccessReportHost({ travel, points, onReady }: Props) {
  const travelId = toPointId(travel.id)
  const router = useRouter()
  const params = useLocalSearchParams<{ accessReport?: string }>()
  // Стор напрямую, как у формы неточности квеста: блок точек живёт и вне AuthProvider.
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const authReady = useAuthStore((state) => state.authReady)
  const capability = useQuery({
    queryKey: travelPointAccessReportKeys.capability(travelId ?? 0),
    queryFn: ({ signal }) => fetchTravelPointAccessCapability(travelId ?? 0, signal),
    enabled: travelId !== null,
    staleTime: CAPABILITY_STALE_MS,
    retry: readRetryOnce,
  })
  const pointIds = capability.data
  const [active, setActive] = useState<{ id: number; name: string; session: number } | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  const travelPath = useMemo(
    () => buildTravelPathFromTravel({ id: travel.id, slug: travel.slug }) ?? '/',
    [travel.id, travel.slug],
  )

  const goToLogin = useCallback((pointId: number) => {
    const current = Platform.OS === 'web' ? getWebRedirectPath(travelPath) : travelPath
    const href = buildLoginHref({
      redirect: buildAccessReportReturnPath(current, pointId),
      intent: AUTH_INTENT,
      fallbackRedirect: travelPath,
    })
    router.push(href as unknown as Parameters<typeof router.push>[0])
  }, [router, travelPath])

  const open = useCallback((pointId: number, name: string) => {
    returnFocusRef.current = findReturnTarget(pointId)
    setActive((previous) => ({ id: pointId, name, session: (previous?.session ?? 0) + 1 }))
  }, [])

  const builder = useMemo<PointAccessActionsBuilder | null>(() => {
    if (!pointIds || pointIds.size === 0 || travelId === null) return null
    return (point) => {
      const pointId = toPointId(point.id)
      if (pointId === null || !pointIds.has(pointId)) return []
      const name = pointName(point)
      return [{
        key: 'access-report',
        label: i18nT('travel:components.travel.details.pointAccessReport.action'),
        title: i18nT('travel:components.travel.details.pointAccessReport.action'),
        accessibilityLabel: i18nT('travel:components.travel.details.pointAccessReport.actionFor', { value1: name }),
        icon: 'flag',
        onPress: () => {
          if (!authReady) return
          if (!isAuthenticated) {
            goToLogin(pointId)
            return
          }
          open(pointId, name)
        },
      }]
    }
  }, [authReady, goToLogin, isAuthenticated, open, pointIds, travelId])

  useEffect(() => {
    onReady(builder)
  }, [builder, onReady])
  useEffect(() => () => onReady(null), [onReady])

  // Возврат после входа: открыть диалог той точки, ради которой гость входил.
  const returnPoint = toPointId(params.accessReport)
  const consumedReturnRef = useRef<number | null>(null)
  useEffect(() => {
    if (returnPoint === null || !authReady || !pointIds || consumedReturnRef.current === returnPoint) return
    consumedReturnRef.current = returnPoint
    router.setParams({ [RETURN_PARAM]: undefined })
    const point = points.find((item): item is ReportablePoint => typeof item === 'object' && toPointId(item.id) === returnPoint)
    if (!isAuthenticated || !point || !pointIds.has(returnPoint)) return
    open(returnPoint, pointName(point))
  }, [authReady, isAuthenticated, open, pointIds, points, returnPoint, router])

  if (!active || travelId === null) return null
  return (
    <TravelPointAccessReportDialog
      key={active.session}
      visible
      travelId={travelId}
      point={{ id: active.id, name: active.name }}
      returnFocusRef={returnFocusRef}
      onClose={() => setActive(null)}
      onLoginRequired={() => {
        setActive(null)
        goToLogin(active.id)
      }}
    />
  )
}
