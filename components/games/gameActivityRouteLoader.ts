import type { ImmutableRequest } from 'expo-server'

import { isClientLoaderDataRequest } from '@/components/quests/runtime/questRouteLoader'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { fetchPublicRouteJsonResponse, publicRouteError } from '@/utils/ssr/fetchPublicRouteJson'
import { memoizePublicRouteData, type PublicRouteRequest } from '@/utils/ssr/publicRouteData'
import { manifestToGameActivities, parseGameActivityDetail, type GameActivity } from './gameActivity'
import { parseGameActivitySlug } from './gameActivityAddress'
import type { GameActivityNotFound } from './gameActivityNotFound'
import { parseColoringSheets, parseGamesMediaManifest } from './gamesMedia'

export { isGameActivityNotFound, type GameActivityNotFound } from './gameActivityNotFound'

/** `null` — у сервера данных нет (сборка без SSR, шаблон маршрута, сбой источника): экран читает их сам. */
export type GameActivityLoaderPayload = { kind: 'activity'; activity: GameActivity } | GameActivityNotFound | null

/** Язык содержания у раздела один на адрес: языковых адресов нет, первый выпуск — на русском. */
const CONTENT_LOCALE = 'ru'
const MEDIA_TIMEOUT_MS = 6000

/** Файл манифеста лежит на адресе сайта (S3 через nginx), а не в API: читается по публичному адресу. */
async function readMediaJson(request: PublicRouteRequest, path: string): Promise<unknown> {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  request.signal.addEventListener('abort', cancel, { once: true })
  const timeout = setTimeout(cancel, MEDIA_TIMEOUT_MS)
  try {
    const response = await fetch(new URL(path, SITE_CANONICAL_ORIGIN).href, {
      credentials: 'omit', redirect: 'error', signal: controller.signal, headers: { Accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`Games media response unavailable (${response.status})`)
    return await response.json()
  } finally {
    clearTimeout(timeout)
    request.signal.removeEventListener('abort', cancel)
  }
}

/** Занятие только из манифеста; `undefined` — манифест не прочитан и ответа «нет» дать нельзя. */
async function findManifestActivity(request: PublicRouteRequest, slug: string): Promise<GameActivity | null | undefined> {
  try {
    const manifest = parseGamesMediaManifest(await readMediaJson(request, '/travel-games-media/manifest.json'))
    const listed = manifestToGameActivities(manifest).find(activity => activity.id === slug)
    if (listed) return listed
    const sheets = parseColoringSheets(await readMediaJson(request, manifest.coloringIndexUrl), manifest.revision)
    return manifestToGameActivities({ ...manifest, quizzes: [], decks: [], routeTasks: [], collections: [] }, sheets)
      .find(activity => activity.id === slug) ?? null
  } catch {
    return undefined
  }
}

/**
 * Занятие по адресу: сначала деталь каталога `GET /api/games/activities/{slug}/`, затем манифест.
 * «Не найдено» — только когда оба источника ответили «нет»; сбой любого из них — `null`.
 */
export function resolveGameActivityRoute(request: PublicRouteRequest, slug: string): Promise<GameActivityLoaderPayload> {
  return memoizePublicRouteData(request, `game-activity:${slug}`, async () => {
    let catalogMissing = false
    try {
      const response = await fetchPublicRouteJsonResponse(request, `games/activities/${slug}/?lang=${CONTENT_LOCALE}`)
      const activity = response.ok ? parseGameActivityDetail(response.data) : null
      if (activity) return { kind: 'activity', activity }
      // Деталь, которую эта сборка не умеет показать, для страницы равна отсутствию занятия.
      catalogMissing = response.ok || response.status === 404 || response.status === 410
    } catch {
      catalogMissing = false
    }
    const manifestActivity = await findManifestActivity(request, slug)
    if (manifestActivity) return { kind: 'activity', activity: manifestActivity }
    return catalogMissing && manifestActivity === null ? { kind: 'not_found', slug } : null
  })
}

/**
 * Loader маршрута `app/(tabs)/games/[slug]`: на сервере с SSR-рантаймом, иначе `null`.
 * «Не найдено» клиентскому запросу данных (`/_expo/loaders/…`) — маркер: брошенный там 404
 * стал бы экраном ошибки loader'а (#2896). Документу — настоящий 404 рендерера, который шлюз
 * отдаёт оболочкой «не найдено» с noindex.
 */
export async function loadGameActivityRoute(
  request: ImmutableRequest | undefined,
  params: Record<string, string | string[]>,
): Promise<GameActivityLoaderPayload> {
  if (!request || process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR !== 'true') return null
  const slug = parseGameActivitySlug(params.slug)
  const raw = Array.isArray(params.slug) ? params.slug[0] : params.slug
  // Зарезервированное слово или чужой формат — не занятие: источники не спрашиваем.
  const payload: GameActivityLoaderPayload = slug
    ? await resolveGameActivityRoute(request, slug)
    : { kind: 'not_found', slug: typeof raw === 'string' ? raw.slice(0, 100) : '' }
  if (payload?.kind === 'not_found' && !isClientLoaderDataRequest(request)) throw publicRouteError(404)
  return payload
}

/** Метаданные маршрута: занятие — его head, «не найдено» — noindex, без данных — нейтральный шаблон. */
export async function gameActivityRouteMetadata(
  request: ImmutableRequest | undefined,
  params: Record<string, string | string[]>,
) {
  const { notFoundRouteMetadata, routeMetadata, shellRouteMetadata } = await import('@/utils/seoRoutes/routeMetadata')
  const { gameActivitySeo } = await import('./gameActivitySeo')
  const payload = await loadGameActivityRoute(request, params)
  if (!payload) return shellRouteMetadata()
  if (payload.kind === 'not_found') return notFoundRouteMetadata()
  const seo = gameActivitySeo(payload.activity)
  return routeMetadata({ ...seo, ogType: 'website' })
}
