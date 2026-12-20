import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { parseGameActivitySlug, type GameEntry } from './gameActivityAddress'
import type { GameActivity } from './gameActivity'

/**
 * Адрес занятия — единственное место, где он строится: `/games/<slug>` у всех видов (#4272).
 * `id` занятия — канонический slug каталога, у игр первого выпуска манифеста тоже
 * (`manifestActivitySlug`). Занятие, чей id не годится в адрес (будущая игра манифеста с
 * зарезервированным словом), своей страницы не имеет: ссылка ведёт в каталог `/games`.
 * `entry` — откуда ведёт ссылка (каталог, статья или блок занятий другой поверхности): по
 * нему страница выбирает источник события и шаг «Что дальше». Канонический адрес страницы
 * `entry` не несёт.
 */
export function gameActivityHref(activity: Pick<GameActivity, 'id'>, entry?: GameEntry): string {
  const slug = parseGameActivitySlug(activity.id)
  if (!slug) return '/games'
  const path = `/games/${slug}`
  if (!entry) return path
  if (entry.source === 'catalog' || entry.source === 'slot') return `${path}?from=${entry.source}`
  return entry.travelSlug ? `${path}?from=article&travel=${encodeURIComponent(entry.travelSlug)}` : `${path}?from=article`
}

/** Only release manifests can give us a public PDF before Django exposes the game document. */
export function gameManifestPdfHref(activity: Pick<GameActivity, 'origin' | 'printUrl'>): string | null {
  return activity.origin === 'manifest' && activity.printUrl
    ? new URL(activity.printUrl, SITE_CANONICAL_ORIGIN).href
    : null
}
