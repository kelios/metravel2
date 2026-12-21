// Редакционная очередь сообщений о доступе к точкам статьи (#4357, бэкенд #4415).
//
//   GET  /api/editor/travel-point-access-reports/?page=<n>
//        → { count, next_page, previous_page, results: Row[] } по 25 записей,
//          только pending_review, старые первыми.
//   POST /api/editor/travel-point-access-reports/<id>/resolve/
//        { decision: 'reviewed' | 'dismissed' } → 204; 404 — уже разобрано.
//
// Право — `has_perm` модели на сервере (superuser проходит). Клиент роль не
// угадывает: 401/403 означают «очередь не для этого аккаунта», 404 — приём выключен.
// Отправитель в ответе не раскрывается. Название статьи и адрес точки
// подтягиваются отдельно по `address__travel_id`/`address_id` из детали статьи.
// Модуль загружается только экраном администратора, поэтому ключи — здесь.

import { apiClient, ApiError } from '@/api/client'

// Корень общий с capability статьи; его классификация для реестра блокировок —
// `travelPointAccessBlockExemption` в `api/travelPointAccessReports.ts`.
const ROOT = 'travel-point-access'

export const travelPointAccessQueueKeys = {
  all: () => [ROOT, 'queue'] as const,
  page: (page: number) => [ROOT, 'queue', page] as const,
  travel: (travelId: number) => [ROOT, 'queue-travel', travelId] as const,
}

export type TravelPointAccessQueueRow = {
  id: number
  pointId: number
  travelId: number
  issue: 'closed' | 'access_unclear' | 'missing_sign'
  observationDate: string
  observationPrecision: 'day' | 'month'
  createdAt: string
}

export type TravelPointAccessQueuePage =
  | { access: 'granted'; count: number; nextPage: number | null; previousPage: number | null; rows: TravelPointAccessQueueRow[] }
  | { access: 'denied' }
  | { access: 'disabled' }

const ISSUES = new Set(['closed', 'access_unclear', 'missing_sign'])
const DATE = /^\d{4}-\d{2}-\d{2}$/

const positiveId = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null

const pageNumber = (value: unknown): number | null => positiveId(value)

const toRow = (raw: unknown): TravelPointAccessQueueRow | null => {
  const row = raw as Record<string, unknown> | null
  const id = positiveId(row?.id)
  const pointId = positiveId(row?.address_id)
  const travelId = positiveId(row?.address__travel_id)
  const issue = row?.issue
  const observationDate = row?.observation_date
  const precision = row?.observation_precision
  const createdAt = row?.created_at
  if (
    id === null || pointId === null || travelId === null ||
    typeof issue !== 'string' || !ISSUES.has(issue) ||
    typeof observationDate !== 'string' || !DATE.test(observationDate) ||
    (precision !== 'day' && precision !== 'month') ||
    typeof createdAt !== 'string'
  ) {
    return null
  }
  return {
    id,
    pointId,
    travelId,
    issue: issue as TravelPointAccessQueueRow['issue'],
    observationDate,
    observationPrecision: precision,
    createdAt,
  }
}

export async function fetchTravelPointAccessQueue(page: number, signal?: AbortSignal): Promise<TravelPointAccessQueuePage> {
  const safePage = pageNumber(page) ?? 1
  let body: { count?: unknown; next_page?: unknown; previous_page?: unknown; results?: unknown } | null
  try {
    body = await apiClient.request(
      `/editor/travel-point-access-reports/?page=${safePage}`,
      { method: 'GET', signal },
    )
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return { access: 'denied' }
    if (error instanceof ApiError && error.status === 404) return { access: 'disabled' }
    throw error
  }
  if (!Array.isArray(body?.results) || typeof body?.count !== 'number') {
    throw new Error('Unexpected travel point access queue response')
  }
  return {
    access: 'granted',
    count: body.count,
    nextPage: pageNumber(body.next_page),
    previousPage: pageNumber(body.previous_page),
    rows: body.results.map(toRow).filter((row): row is TravelPointAccessQueueRow => row !== null),
  }
}

export type TravelPointAccessDecision = 'reviewed' | 'dismissed'

/** `false` — запись уже разобрана другим администратором (сервер ответил 404). */
export async function resolveTravelPointAccessReport(reportId: number, decision: TravelPointAccessDecision): Promise<boolean> {
  try {
    await apiClient.request<null>(
      `/editor/travel-point-access-reports/${reportId}/resolve/`,
      { method: 'POST', body: JSON.stringify({ decision }), expectedStatus: 204 },
    )
    return true
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return false
    throw error
  }
}

export type TravelPointAccessContext = {
  title: string | null
  slug: string | null
  /** id точки (TravelAddress.pk) → адрес из статьи; координаты не берём. */
  addresses: ReadonlyMap<number, string>
}

/** Название и адреса точек статьи для строки очереди (`GET /api/travels/<id>/`). */
export async function fetchTravelPointAccessContext(travelId: number, signal?: AbortSignal): Promise<TravelPointAccessContext> {
  const body = await apiClient.request<{ name?: unknown; slug?: unknown; travelAddress?: unknown } | null>(
    `/travels/${travelId}/`,
    { method: 'GET', signal },
  )
  const addresses = new Map<number, string>()
  if (Array.isArray(body?.travelAddress)) {
    for (const item of body.travelAddress as Array<{ id?: unknown; address?: unknown } | null>) {
      const id = positiveId(item?.id)
      if (id !== null && typeof item?.address === 'string' && item.address.trim()) addresses.set(id, item.address.trim())
    }
  }
  return {
    title: typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : null,
    slug: typeof body?.slug === 'string' && body.slug.trim() ? body.slug.trim() : null,
    addresses,
  }
}
