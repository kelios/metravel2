/**
 * Политика встраиваемых iframe в rich-text — один источник для полного санитайзера
 * (`utils/sanitizeRichText.ts`) и последнего рубежа перед стоком (`utils/inertHtml.ts`).
 *
 * - Только `https:` (адрес `http:` с разрешённого хоста поднимается до `https:`).
 * - Хост — из списка или его поддомен; `www.google.com` — только карты (`/maps`, `/maps/…`).
 * - `allow` автора не наследуется целиком: остаются лишь функции плеера из списка,
 *   без списков origin. Камера, микрофон, геолокация, захват экрана и прочее
 *   встроенной странице не делегируются.
 */

const EMBED_IFRAME_HOSTS: ReadonlyArray<{ host: string; path?: string }> = [
  { host: 'youtube.com' },
  { host: 'youtube-nocookie.com' },
  { host: 'youtu.be' },
  { host: 'player.vimeo.com' },
  { host: 'instagram.com' },
  // Старый формат `/maps?q=…&output=embed` — путь `/maps` без слэша.
  { host: 'www.google.com', path: '/maps' },
]

const EMBED_IFRAME_FEATURES: ReadonlySet<string> = new Set([
  'accelerometer',
  'autoplay',
  'clipboard-write',
  'encrypted-media',
  'fullscreen',
  'gyroscope',
  'picture-in-picture',
  'web-share',
])

export const DEFAULT_EMBED_IFRAME_ALLOW =
  'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'

const isHostOrSubdomain = (hostname: string, host: string): boolean =>
  hostname === host || hostname.endsWith(`.${host}`)

/** Нормализованный `https:`-адрес разрешённого встраивания или `null`. */
export function normalizeEmbedIframeSrc(src: string | null | undefined): string | null {
  if (!src) return null
  let url: URL
  try {
    // Относительный адрес разрешается к нашему origin и отсекается списком хостов;
    // протокол-относительный `//www.youtube.com/…` получает `https:`.
    url = new URL(src.trim(), 'https://metravel.by')
  } catch {
    return null
  }
  if (url.protocol === 'http:') url.protocol = 'https:'
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const hostname = url.hostname.toLowerCase()
  const allowed = EMBED_IFRAME_HOSTS.some(
    ({ host, path }) =>
      isHostOrSubdomain(hostname, host) &&
      (!path || url.pathname === path || url.pathname.startsWith(`${path}/`)),
  )
  return allowed ? url.href : null
}

/** `allow` встраивания, сведённый к функциям плеера из списка; `null` — если не осталось ни одной. */
export function filterEmbedIframeAllow(value: string | null | undefined): string | null {
  if (!value) return null
  const features: string[] = []
  for (const directive of value.split(';')) {
    const feature = directive.trim().split(/\s+/)[0]?.toLowerCase()
    if (feature && EMBED_IFRAME_FEATURES.has(feature) && !features.includes(feature)) features.push(feature)
  }
  return features.length > 0 ? features.join('; ') : null
}
