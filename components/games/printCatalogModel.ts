import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { normalizeSiteSearchText } from '@/utils/siteSearchQuestCity'
import { searchableGamePlaceLabels, type GameActivity } from './gameActivity'

// This is the immutable v3 coloring release's actual legacy ID contract; never
// group arbitrary titles or unrelated activities that happen to name one city.
const RELEASE_VARIANT = /^([a-z0-9][a-z0-9-]*)-(3-5|6-10|10-plus|complete-half)$/

function releaseFamily(activity: GameActivity) {
  if (activity.kind !== 'coloring' || activity.id !== `raskraska-${activity.legacyId}`) return null
  const match = RELEASE_VARIANT.exec(activity.legacyId)
  const separator = activity.title.lastIndexOf(' · ')
  if (!match || separator <= 0) return null
  const title = activity.title.slice(0, separator).trim()
  if (!title) return null
  return { family: match[1], variant: match[2], title }
}

export function printVariantIsHalf(activity: GameActivity): boolean {
  return releaseFamily(activity)?.variant === 'complete-half'
}

export type PrintGroup = { key: string; title: string; lang: string; variants: GameActivity[] }

export function groupPrintActivities(activities: readonly GameActivity[]): PrintGroup[] {
  const groups = new Map<string, PrintGroup>()
  for (const activity of activities) {
    const family = releaseFamily(activity)
    // Base release ID and place title must both match; don't merge different
    // localized names or publishers based solely on a title.
    const key = family ? `family:${family.family}:${activity.contentLocale}:${family.title}` : `activity:${activity.id}`
    const group = groups.get(key)
    if (group) group.variants.push(activity)
    else groups.set(key, { key, title: family?.title ?? activity.title, lang: activity.contentLocale, variants: [activity] })
  }
  return [...groups.values()]
}

/** Distinct actual age ranges, including the absence of an age recommendation. */
export function getPrintAgeKey(activity: Pick<GameActivity,'ageMin'|'ageMax'>): string {
  return activity.ageMin === null && activity.ageMax === null ? 'none' : `age:${activity.ageMin ?? ''}:${activity.ageMax ?? ''}`
}

export function printAgeOptions(activities: readonly GameActivity[]): GameActivity[] {
  const distinct = new Map<string, GameActivity>()
  for (const activity of activities) if (!distinct.has(getPrintAgeKey(activity))) distinct.set(getPrintAgeKey(activity), activity)
  return [...distinct.values()].sort((a,b) => (a.ageMin ?? Number.MAX_SAFE_INTEGER) - (b.ageMin ?? Number.MAX_SAFE_INTEGER)
    || (a.ageMax ?? Number.MAX_SAFE_INTEGER) - (b.ageMax ?? Number.MAX_SAFE_INTEGER))
}

export type PrintFilter = { age: string; country: string; search: string }
const normalize = (value: string) => normalizeSiteSearchText(value).replace(/ł/g, 'l')

export function filterPrintActivities(activities: readonly GameActivity[], filter: PrintFilter): GameActivity[] {
  const words = normalize(filter.search).split(' ').filter(Boolean)
  return activities.filter(activity => {
    if (filter.age !== 'all' && getPrintAgeKey(activity) !== filter.age) return false
    if (filter.country === 'unknown' && activity.countryCodes.length) return false
    if (filter.country !== 'all' && filter.country !== 'unknown' && !activity.countryCodes.includes(filter.country)) return false
    const publicContext = activity.kind === 'coloring' || activity.kind === 'worksheet'
      || activity.kind === 'route-tasks' || (activity.kind === 'mini-game' && activity.engine === 'memory')
    const bindings = publicContext ? (activity.bindings ?? []).filter(binding =>
      binding.targetType === 'travel' || (activity.kind !== 'route-tasks'
        && ['place', 'city', 'country'].includes(binding.targetType)),
    ) : []
    const text = normalize([activity.title, ...searchableGamePlaceLabels(activity), ...bindings.map(binding => binding.label ?? '')].join(' '))
    return words.every(word => text.includes(word))
  })
}

function safeAsset(value: string | null, extension: 'pdf' | 'webp') {
  if (!value) return null
  try {
    const url = new URL(value, SITE_CANONICAL_ORIGIN)
    const valid = url.origin === SITE_CANONICAL_ORIGIN && !url.search && !url.hash && !url.username && !url.password &&
      new RegExp(`^/travel-games-media/[a-z0-9][a-z0-9_-]*/[a-z0-9][a-z0-9_-]*\\.${extension}$`).test(url.pathname)
    return valid ? url : null
  } catch { return null }
}

/**
 * A manifest book's sheet count describes its own immutable file. The merged
 * API row may carry that legacy count while choosing a newer/different PDF;
 * without a matching file identity it must not be presented as authoritative.
 */
export function printKnownSheetCount(activity: Pick<GameActivity,'origin'|'sheetCount'>): number | null {
  return activity.origin === 'manifest' ? activity.sheetCount : null
}

/** Only an actual sheet preview, not a generic cover, collection image or PDF. */
export function printSheetPreview(activity: GameActivity): string | null {
  if (activity.kind !== 'coloring' || activity.sheetCount !== null) return null
  const preview = safeAsset(activity.coverUrl, 'webp')
  const pdf = safeAsset(activity.printUrl, 'pdf')
  if (!preview || !pdf) return null
  // Manifest coloring-index explicitly identifies previewUrl for bound sheets.
  if (activity.origin === 'manifest' && activity.bindings?.some(binding => binding.targetType === 'travel')) return activity.coverUrl
  // In the known coloring release, the matching immutable PDF/WebP stem is
  // evidence that the asset is this exact worksheet preview, not a cover.
  if (releaseFamily(activity) && /^\/travel-games-media\/coloring-03-[a-z0-9_-]+\//.test(pdf.pathname)
      && preview.pathname === pdf.pathname.replace(/\.pdf$/, '.webp')) return activity.coverUrl
  return null
}
