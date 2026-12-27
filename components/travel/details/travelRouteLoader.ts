import type { ImmutableRequest } from 'expo-server'
import { normalizeTravelItem } from '@/api/travelsNormalize'
import type { Travel, TravelMediaGroup, TravelMediaImage } from '@/types/types'
import { normalizeTravelRouteSegment } from '@/utils/travelRouteSegment'
import { memoizePublicRouteData } from '@/utils/ssr/publicRouteData'
import { sanitizeRichText } from '@/utils/sanitizeRichText'
import { fetchPublicRouteJson, fetchPublicRouteJsonResponse, publicRouteError } from '@/utils/ssr/fetchPublicRouteJson'
import { buildTravelSeoDescription } from '@/utils/travelSeoDescription'
import { buildTravelFaqJsonLd } from '@/utils/travelFaq'
import type { TravelLoaderPayload } from './travelLoaderData'
import { selectTravelArticlePracticalDetails } from './travelArticlePracticalDetails'
import { loadTravelLinkGraph } from './travelLinkGraphLoader'
import { fetchPublicUserProfile } from '@/components/screens/profile/userProfileRouteLoader'
import { resolveTravelAuthorId } from '@/utils/travelAuthorProfile'
import { readArticleBodyPhotoDimensions } from '@/utils/richTextImageReserve'

const INITIAL_TRAVEL_FIELDS = [
  'id', 'slug', 'name', 'title', 'travel_image_thumb_url', 'travel_image_thumb_small_url',
  'travel_image_detail_hd_url', 'travelImageDetailHdUrl',
  'travel_image_print_url', 'url', 'youtube_link', 'userName', 'authorRank', 'description',
  'seo_title', 'meta_description', 'recommendation', 'plus', 'minus', 'rich_text', 'cityName', 'countryName',
  'countUnicIpView', 'rating', 'rating_count', 'comment_count', 'comments_count', 'thread_id',
  'comment_thread_id', 'gallery', 'travelAddress', 'userIds', 'year', 'monthName', 'number_days',
  'companions', 'coordsMeTravel', 'countryCode', 'user', 'created_at', 'updated_at', 'publish',
  'moderation', 'publication_status', 'engagementStats', 'authorName', 'date_create', 'date_update',
  'datePublished', 'dateModified', 'media', 'content_updated_at', 'content_locale',
  'published_at', 'published_at_estimated', 'route_track_files_count', 'activities_count',
] as const

export function resolveTravelLoaderSegment(value: string | string[] | undefined): string | null {
  const segment = normalizeTravelRouteSegment(Array.isArray(value) ? value[0] : value)
  if (!segment || segment.length > 250 || /[\s/\\%[\]]/.test(segment)
      || [...segment].some((character) => character.charCodeAt(0) < 32)) return null
  if (/^(?:null|undefined)$/i.test(segment)) return null
  if (/^\d+$/.test(segment) && (!Number.isSafeInteger(Number(segment)) || Number(segment) <= 0)) return null
  return segment
}

async function fetchPublicTravel(request: ImmutableRequest, segment: string): Promise<unknown> {
  const encoded = encodeURIComponent(segment)
  const response = await fetchPublicRouteJsonResponse(request, `travels/by-slug/${encoded}/`, 'manual')
  if (response.ok) return response.data
  if (response.status === 404 || response.status === 410) throw publicRouteError(response.status)
  if (response.status !== 301 && response.status !== 308) throw publicRouteError(503)

  // The legacy endpoint redirects to an HTML document. Resolve the alias
  // through the API and keep the detail fetch on the configured API origin.
  const resolved = await fetchPublicRouteJson(request, `travels/resolve-slug/${encoded}/`)
  const alias = resolved as { status?: unknown; slug?: unknown } | null
  // A concurrent withdrawal can leave only a fuzzy match for the old slug.
  if (alias?.status === 'fuzzy') throw publicRouteError(404)
  if (alias?.status !== 'redirect' || typeof alias.slug !== 'string') throw publicRouteError(503)
  const canonical = resolveTravelLoaderSegment(alias.slug)
  if (!canonical || canonical === segment || /^\d+$/.test(canonical)) throw publicRouteError(503)
  // Resolver items can omit fields that the article projection needs.
  return fetchPublicRouteJson(request, `travels/by-slug/${encodeURIComponent(canonical)}/`)
}

const ARTICLE_BODY_SRCSET_FIELDS = ['srcset', 'srcset_cover', 'srcset_contain', 'srcset_print'] as const

/**
 * #3420: адреса кадров тела статьи для серверного острова — и только они.
 *
 * Без манифеста остров адресовал кадр своим построителем (`…webp?w=480`), а
 * полный рендер после фонового запроса — манифестом (`…webp?pv=2&w=480`). Адрес
 * файла — дело бэкенда, поэтому один кадр качался дважды, а остров перерисовывался
 * целиком, как только манифест приходил. Замер прода 14.11.2026, статья 470:
 * первый кадр — три загрузки по 32 410 B на 1280.
 *
 * Берутся ровно те поля, из которых `buildArticleBodyMediaIndex` строит ступени:
 * `src` (ключ кадра) и `srcset*`. Повтор той же строки `srcset*` ступеней не
 * добавляет (объединение идёт по ширине, первая побеждает) и опускается.
 * #4310: две проверенные целые стороны сохраняют пропорции до декодирования.
 * Цвет, blurhash и `variants` остаются фоновому запросу: статья с 251 фото несёт
 * 515 КБ манифеста против 150 КБ адресов.
 */
export function projectArticleBodyAddresses(group: TravelMediaGroup | null | undefined): TravelMediaGroup | null {
  const frames: TravelMediaImage[] = []
  for (const item of Array.isArray(group?.gallery) ? group.gallery : []) {
    // Ответ API не доверенный: `buildArticleBodyMediaIndex` пустой элемент
    // пропускает, и loader из-за него не должен ронять страницу статьи.
    if (!item || typeof item !== 'object') continue
    const frame: TravelMediaImage = { id: item.id }
    const seen = new Set<string>()
    for (const field of ARTICLE_BODY_SRCSET_FIELDS) {
      const value = item[field]
      if (typeof value !== 'string' || !value.trim() || seen.has(value)) continue
      seen.add(value)
      frame[field] = value
    }
    // Кадр без ступеней индекс пропускает: остров адресует его своим построителем.
    if (!seen.size) continue
    if (typeof item.src === 'string' && item.src.trim()) frame.src = item.src
    const dimensions = readArticleBodyPhotoDimensions(item)
    frames.push(dimensions ? { ...frame, ...dimensions } : frame)
  }
  return frames.length ? { gallery: frames } : null
}

/** Keep the cover manifest, body image addresses and one canonical copy of the article body in loader JSON. */
export function projectTravelLoaderPayload(raw: Record<string, unknown>, routeKey: string): NonNullable<TravelLoaderPayload> {
  const media = raw.media as Travel['media']
  const articleBody = projectArticleBodyAddresses(media?.article_body)
  const loaderMedia = {
    ...(media?.cover ? { cover: media.cover } : null),
    ...(articleBody ? { article_body: articleBody } : null),
  }
  const normalized = normalizeTravelItem({ ...raw, media: Object.keys(loaderMedia).length ? loaderMedia : null })
  const fields: Record<string, unknown> = {}
  for (const key of INITIAL_TRAVEL_FIELDS) {
    const value = (normalized as unknown as Record<string, unknown>)[key]
    if (value !== undefined) fields[key] = value
  }
  // A shared HTML cache can outlive a change of visited-place privacy. Keep
  // marker identity but never embed captions or exact author dates into the
  // shared page or loader JSON. Only the live authorized response has them.
  if (Array.isArray(fields.travelAddress)) {
    fields.travelAddress = fields.travelAddress.map((point: unknown) => {
      if (!point || typeof point !== 'object' || Array.isArray(point)) return point
      const { place_description: _caption, place_description_translations: _translations, ...address } =
        point as Record<string, unknown>
      return address
    })
  }
  // Keep the entire positional mapping or none. Filtering an invalid ID
  // would associate a different country with the article's label.
  if (Array.isArray(raw.countries) && raw.countries.every(id => Number.isSafeInteger(id) && id > 0)) {
    fields.countries = raw.countries
  }
  // The hero navigator needs the article's catalog IDs in the initial response.
  // Point categories and transport-to-the-route are different fields (#3592).
  if (Array.isArray(raw.categories)) {
    const ids = raw.categories.filter((id): id is number =>
      typeof id === 'number' && Number.isSafeInteger(id) && id > 0)
    if (ids.length > 0 || raw.categories.length === 0) fields.categories = [...new Set(ids)]
  }
  fields.meta_description = buildTravelSeoDescription(normalized, normalized.description, normalized.meta_description)
  const richText = normalized.rich_text
  const safeDescription = richText?.description?.safe_html?.trim()
    ? richText.description.safe_html
    : sanitizeRichText(normalized.description)
  const serverDescriptionSanitized = typeof safeDescription === 'string' && Boolean(safeDescription.trim())
  if (serverDescriptionSanitized) {
    fields.description = safeDescription
    const { description: _description, ...otherBlocks } = richText ?? {}
    fields.rich_text = Object.keys(otherBlocks).length ? otherBlocks : undefined
  }
  const mediaPartial = Boolean(media && (media.gallery != null || media.address_images != null || media.article_body != null))
  const articlePracticalDetails = selectTravelArticlePracticalDetails({
    id: normalized.id,
    transports: normalized.transports,
    description: safeDescription,
  })
  return {
    travel: fields as unknown as Travel,
    routeKey,
    mediaPartial,
    serverDescriptionSanitized,
    ...(articlePracticalDetails ? { articlePracticalDetails } : null),
    // Same input as the static generator: safe_html drops the data-faq/itemprop FAQ markers.
    faqJsonLd: buildTravelFaqJsonLd(normalized.description),
  }
}

// `author.sameAs` — необязательная разметка, а бэкенд один на 1 CPU: профиль автора
// читается не дольше AUTHOR_PROFILE_TIMEOUT_MS и помнится процессом AUTHOR_SAME_AS_TTL_MS
// (у сотен статей несколько авторов). Сбой и таймаут дают `[]` и не кэшируются.
const AUTHOR_PROFILE_TIMEOUT_MS = 2_000
const AUTHOR_SAME_AS_TTL_MS = 10 * 60_000
const AUTHOR_SAME_AS_CACHE_LIMIT = 500
/** `linkable: false` — публичного профиля с именем нет: `/user/<id>` отдаёт 404 (#3326). */
type TravelAuthorProfileState = { sameAs: string[]; linkable?: boolean }
const authorSameAsCache = new Map<number, { expiresAt: number; state: TravelAuthorProfileState }>()

async function loadTravelAuthorProfileState(
  request: ImmutableRequest,
  authorId: number,
): Promise<TravelAuthorProfileState> {
  const cached = authorSameAsCache.get(authorId)
  if (cached && cached.expiresAt > Date.now()) return cached.state
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = setTimeout(abort, AUTHOR_PROFILE_TIMEOUT_MS)
  request.signal.addEventListener('abort', abort, { once: true })
  if (request.signal.aborted) abort()
  const remember = (state: TravelAuthorProfileState) => {
    if (authorSameAsCache.size >= AUTHOR_SAME_AS_CACHE_LIMIT) authorSameAsCache.clear()
    authorSameAsCache.set(authorId, { expiresAt: Date.now() + AUTHOR_SAME_AS_TTL_MS, state })
    return state
  }
  try {
    const profile = await fetchPublicUserProfile({ signal: controller.signal }, authorId)
    return remember({ sameAs: profile.sameAs, linkable: true })
  } catch (error) {
    // Нет публичного профиля с именем (404/410 или пустое имя) — ответ, а не сбой:
    // помним, и ссылки на профиль нет. Сбой и таймаут состояние не знают (#3326).
    return (error as { httpStatus?: number })?.httpStatus === 404
      ? remember({ sameAs: [], linkable: false })
      : { sameAs: [] }
  } finally {
    clearTimeout(timer)
    request.signal.removeEventListener('abort', abort)
  }
}

// #3563: день рендера по Минску — часовой пояс основной аудитории. Контейнер SSR живёт
// в UTC, и его полночь на три часа позже местной; клиент всё равно сверяет день сам.
const RENDER_TIME_ZONE = 'Europe/Minsk'
const renderDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: RENDER_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function renderCalendarDate(date: Date): string {
  return renderDateFormat.format(date)
}

export async function loadTravelRoute(
  request: ImmutableRequest | undefined,
  params: Record<string, string | string[]>,
): Promise<TravelLoaderPayload> {
  if (!request || process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR !== 'true') return null
  const segment = resolveTravelLoaderSegment(params.param)
  if (!segment) throw publicRouteError(404)
  // Numeric URLs are the author's authenticated preview boundary. Django
  // resolves document requests; SPA previews keep their credential-aware query.
  if (/^\d+$/.test(segment)) return null
  return memoizePublicRouteData(request, `travel:${segment}`, async () => {
    const raw = await fetchPublicTravel(request, segment)
    try {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw publicRouteError(503)
      const record = raw as Record<string, unknown>
      if ([record.publish, record.moderation].some((value) => value === false || value === 0 || value === '0')
          || (record.publication_status != null && record.publication_status !== 'published')) {
        throw publicRouteError(404)
      }
      const payload = projectTravelLoaderPayload(record, segment)
      if (!payload.travel.id || !payload.travel.name) throw publicRouteError(503)
      // #3237: соцсети автора для `author.sameAs` — из его публичного профиля. Сбой
      // профиля не роняет статью: разметка просто остаётся без `sameAs`.
      const authorId = resolveTravelAuthorId(payload.travel)
      const [linkGraph, author] = await Promise.all([
        loadTravelLinkGraph(request, payload.travel.id),
        authorId === null ? Promise.resolve<TravelAuthorProfileState>({ sameAs: [] }) : loadTravelAuthorProfileState(request, authorId),
      ])
      payload.linkGraph = linkGraph
      payload.authorSameAs = author.sameAs
      payload.renderedOn = renderCalendarDate(new Date())
      if (author.linkable === false) payload.travel = { ...payload.travel, authorProfileLinkable: false }
      return payload
    } catch (error) {
      if (error instanceof Error && 'httpStatus' in error) throw error
      throw publicRouteError(503)
    }
  })
}
