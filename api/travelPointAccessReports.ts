// Сообщение читателя о закрытом или неясном доступе к точке маршрута статьи
// (#4357, бэкенд #4415: travels/views_travel_point_access_reports.py).
//
//   GET  /api/travel-point-access-reports/capability/?travel_id=<id>
//        → { schema_version: 1, enabled: true, travel_id, point_ids: number[] }
//        404 — приём выключен флагом, статья непубличная или неизвестная.
//   POST /api/travel-point-access-reports/
//        { schema_version: 1, travel_id, point_id, issue,
//          observed_on: 'YYYY-MM-DD' | observed_month: 'YYYY-MM' }
//        → { report_id, status: 'pending_review' }; 401 гость, 404 пара
//        статья/точка недоступна, 400 тело, 429 лимит 6/мин с Retry-After.
//
// Сервер принимает только эти ключи: лишнее поле (в том числе ссылка-источник)
// даёт 400. Автор сообщения берётся из сессии, не из тела.
//
// Модуль живёт в отложенном чанке статьи (`travelPageDeferredWidgets`), поэтому
// ключи запросов здесь, а не в стартовом `api/queryKeys.ts` (как `gameQueryKeys`, #4267).

import { apiClient, ApiError } from '@/api/client'

export const TRAVEL_POINT_ACCESS_ISSUES = ['closed', 'access_unclear', 'missing_sign'] as const
export type TravelPointAccessIssue = (typeof TRAVEL_POINT_ACCESS_ISSUES)[number]

export type TravelPointAccessObservation =
  | { precision: 'day'; value: string }
  | { precision: 'month'; value: string }

// Один корень с очередью (`api/travelPointAccessReportQueue.ts`). Реестр блокировок
// `api/blockSensitiveQueries.ts` лежит в стартовом чанке, поэтому классификация
// корня живёт здесь, а полноту реестра сверяет `__tests__/api/blockSensitiveQueries.test.ts`.
const ROOT = 'travel-point-access'

export const travelPointAccessBlockExemption = {
  [ROOT]: 'id точек статьи и редакционная очередь сообщений о доступе (#4357): без авторского контента; блок проверяет сервер',
} as const

export const travelPointAccessReportKeys = {
  capability: (travelId: number) => [ROOT, 'capability', travelId] as const,
}

const MAX_POINT_IDS = 512

const isPositiveId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/**
 * Точки статьи, о которых сейчас принимаются сообщения. Пустой набор — приём
 * выключен или ответ не по контракту: действие на точке не показывается.
 */
export async function fetchTravelPointAccessCapability(
  travelId: number,
  signal?: AbortSignal,
): Promise<ReadonlySet<number>> {
  if (!isPositiveId(travelId)) return new Set()
  let response: unknown
  try {
    response = await apiClient.request<unknown>(
      `/travel-point-access-reports/capability/?travel_id=${travelId}`,
      { method: 'GET', skipAuth: true, signal },
    )
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return new Set()
    throw error
  }
  const body = response as { schema_version?: unknown; enabled?: unknown; travel_id?: unknown; point_ids?: unknown } | null
  if (
    body?.schema_version !== 1 ||
    body.enabled !== true ||
    body.travel_id !== travelId ||
    !Array.isArray(body.point_ids) ||
    body.point_ids.length > MAX_POINT_IDS ||
    !body.point_ids.every(isPositiveId)
  ) {
    return new Set()
  }
  return new Set(body.point_ids)
}

export type TravelPointAccessReportFailure =
  | 'auth'
  | 'not_found'
  | 'rate_limited'
  | 'invalid'
  | 'server'
  | 'network'

export class TravelPointAccessReportError extends Error {
  constructor(readonly kind: TravelPointAccessReportFailure) {
    super(`Travel point access report failed: ${kind}`)
    this.name = 'TravelPointAccessReportError'
  }
}

const classifyFailure = (error: unknown): TravelPointAccessReportError => {
  if (!(error instanceof ApiError)) return new TravelPointAccessReportError('network')
  if (error.status === 401) return new TravelPointAccessReportError('auth')
  if (error.status === 404) return new TravelPointAccessReportError('not_found')
  if (error.status === 429) return new TravelPointAccessReportError('rate_limited')
  if (error.status === 400 || error.status === 413) return new TravelPointAccessReportError('invalid')
  // 403 — устаревший CSRF-токен cookie-сессии; для читателя это тот же сбой, что 5xx.
  return new TravelPointAccessReportError('server')
}

export async function submitTravelPointAccessReport(input: {
  travelId: number
  pointId: number
  issue: TravelPointAccessIssue
  observation: TravelPointAccessObservation
}): Promise<{ reportId: number }> {
  const { travelId, pointId, issue, observation } = input
  if (!isPositiveId(travelId) || !isPositiveId(pointId) || !TRAVEL_POINT_ACCESS_ISSUES.includes(issue)) {
    throw new TravelPointAccessReportError('invalid')
  }
  const body = {
    schema_version: 1,
    travel_id: travelId,
    point_id: pointId,
    issue,
    ...(observation.precision === 'day'
      ? { observed_on: observation.value }
      : { observed_month: observation.value }),
  }
  let response: { report_id?: unknown; status?: unknown } | null
  try {
    response = await apiClient.request<{ report_id?: unknown; status?: unknown } | null>(
      '/travel-point-access-reports/',
      { method: 'POST', body: JSON.stringify(body), expectedStatus: 200 },
    )
  } catch (error) {
    throw classifyFailure(error)
  }
  if (!isPositiveId(response?.report_id) || response?.status !== 'pending_review') {
    throw new TravelPointAccessReportError('server')
  }
  return { reportId: response.report_id }
}
