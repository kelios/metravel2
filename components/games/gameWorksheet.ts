import { buildTravelPath } from '@/utils/routePaths'
import { isWorksheetPdf, type GameActivity } from './gameActivity'

export type WorksheetFormat = 'a4' | 'a5'
type WorksheetType = 'navigator' | 'diary' | 'tasting-bingo'
export type WorksheetVariant = { url: string; pageCount: number }
export type WorksheetPayload = {
  schemaVersion: 1
  worksheetType: WorksheetType
  contentLocale: string
  printVariants: Record<WorksheetFormat, WorksheetVariant>
}

function exactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const actual = Object.keys(record)
  return actual.length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(record, key)) ? record : null
}

function variant(value: unknown): WorksheetVariant | null {
  const item = exactRecord(value, ['url', 'pageCount'])
  if (!item || !isWorksheetPdf(item.url) || typeof item.pageCount !== 'number' ||
    !Number.isInteger(item.pageCount) || item.pageCount < 1 || item.pageCount > 100) return null
  return { url: item.url, pageCount: item.pageCount }
}

export function worksheetSourceLinks(bindings: GameActivity['bindings']): { href: string; label: string | null }[] {
  const links = new Map<string, { href: string; label: string | null }>()
  for (const binding of bindings ?? []) {
    const slug = binding.travelSlug
    if (binding.targetType !== 'travel' || !slug || /^\d+$/.test(slug) || /[/?#\\]/.test(slug)) continue
    const href = buildTravelPath(slug)
    if (href && !links.has(href)) links.set(href, { href, label: binding.label })
  }
  return [...links.values()]
}

/** Fail closed when a public source article or either published format is missing. */
export function parseWorksheetPayload(activity: Pick<GameActivity, 'payload' | 'contentLocale' | 'printLocale' | 'printUrl' | 'bindings'>): WorksheetPayload | null {
  const payload = exactRecord(activity.payload, ['schemaVersion', 'worksheetType', 'contentLocale', 'printVariants'])
  if (!payload || payload.schemaVersion !== 1 ||
    (payload.worksheetType !== 'navigator' && payload.worksheetType !== 'diary' && payload.worksheetType !== 'tasting-bingo') ||
    payload.contentLocale !== activity.contentLocale || payload.contentLocale !== activity.printLocale ||
    worksheetSourceLinks(activity.bindings).length === 0) return null
  const formats = exactRecord(payload.printVariants, ['a4', 'a5'])
  const a4 = variant(formats?.a4)
  const a5 = variant(formats?.a5)
  if (!a4 || !a5 || a4.url === a5.url || a4.url !== activity.printUrl) return null
  return { schemaVersion: 1, worksheetType: payload.worksheetType, contentLocale: activity.contentLocale, printVariants: { a4, a5 } }
}
