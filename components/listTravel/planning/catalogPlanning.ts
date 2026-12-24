import { normalizeVerifiedTrackSelection } from '@/utils/catalogVerifiedTrack'
import { normalizeDurationRange } from '@/utils/catalogDurationRange'
import { normalizeContentLocaleSelection } from '@/utils/contentLocaleSelection'
import { useAuthStore } from '@/stores/authStore'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { resolveTravelPublicationStatus } from '@/utils/travelDraftStatus'
import type { Travel } from '@/types/types'
import type { FilterState } from '../utils/listTravelTypes'

export const MAX_PRESETS = 12
const ID_FILTERS = ['countries', 'categories', 'categoryTravelAddress', 'transports', 'companions', 'complexity', 'month', 'over_nights_stay'] as const
const SORT_IDS = new Set(['distance','newest','oldest','popular_desc','popular_asc','name_asc','name_desc','year_asc','year_desc','rating_desc','rating_asc','days_desc','days_asc','budget_desc','budget_asc','people_desc','people_asc','created_desc','created_asc','updated_desc','updated_asc','content_updated_desc'])
const clean = (value: unknown, length: number) => typeof value === 'string'
  ? [...value].filter(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127).slice(0, length).join('').trim() : ''
const positiveId = (value: unknown) => {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN
  return Number.isSafeInteger(number) && number > 0 ? number : null
}
const toRecord = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

/** Когда `/search` показывает сохранённые условия и сравнение, а когда держит под них место (#4304). */
export function resolveCatalogPlanning({ available, sessionSettled, sessionReady, filter, hasNamedCategoryFilters, resultsUsable, resultsLoading }: {
  available: boolean; sessionSettled: boolean; sessionReady: boolean; filter: FilterState
  hasNamedCategoryFilters: boolean; resultsUsable: boolean; resultsLoading: boolean
}) {
  const publicFilter = filter.moderation === undefined && !filter.draftsOnly && !filter.publishedOnly && !filter.allAuthorsUnpublishedOnly
  const planningEnabled = available && sessionSettled && sessionReady && publicFilter && !hasNamedCategoryFilters
  return {
    planningEnabled,
    presetsPending: available && publicFilter && !sessionSettled,
    compareEnabled: planningEnabled && resultsUsable && !resultsLoading,
    comparePending: available && publicFilter && resultsUsable && (resultsLoading || !sessionSettled),
  }
}

/** A public search preset deliberately cannot reproduce private flags or a departure location. */
export function sanitizeCatalogFilter(raw: unknown): FilterState {
  const value = toRecord(raw)
  const result: FilterState = {}
  for (const key of ID_FILTERS) {
    const rawIds = value[key]
    if (!Array.isArray(rawIds)) continue
    const ids = [...new Set(rawIds.slice(0, 100).map(positiveId).filter((id): id is number => id !== null))]
    if (ids.length) result[key] = ids
  }
  if (typeof value.year === 'string' && /^\d{4}$/.test(value.year)) result.year = value.year
  if (typeof value.sort === 'string' && SORT_IDS.has(value.sort)) result.sort = value.sort
  if (Array.isArray(value.duration)) {
    const duration = ['half_day','day'].filter(id => (value.duration as unknown[]).includes(id))
    if (duration.length) result.duration = duration
  }
  const verified = normalizeVerifiedTrackSelection(value.has_verified_track)
  if (verified !== undefined) result.has_verified_track = verified
  const ranges = normalizeDurationRange(value.duration_range)
  if (ranges.length) result.duration_range = ranges
  const contentLocales = normalizeContentLocaleSelection(value.content_locale)
  if (contentLocales.length) result.content_locale = contentLocales
  if (value.without_car === true) result.without_car = true
  return result
}

export type CatalogPreset = { id: string; name: string; filters: FilterState; search: string }
export const makeCatalogPreset = (id: string, name: string, filters: unknown, search: unknown): CatalogPreset => ({
  id, name: clean(name, 60), filters: sanitizeCatalogFilter(filters), search: clean(search, 120),
})
export function parseCatalogPresets(raw: string | null): CatalogPreset[] | null {
  if (!raw) return []
  if (raw.length > 128_000) return null
  try {
    const data = toRecord(JSON.parse(raw))
    if (data.version !== 1 || !Array.isArray(data.presets)) return null
    const names = new Set<string>(), ids = new Set<string>()
    return data.presets.slice(0, MAX_PRESETS).flatMap(entry => {
      const p = toRecord(entry)
      if (typeof p.id !== 'string' || !/^[a-z0-9-]{1,60}$/i.test(p.id)) return []
      const item = makeCatalogPreset(p.id, clean(p.name, 60), p.filters, p.search)
      const nameKey = item.name.toLowerCase()
      if (!item.name || ids.has(item.id) || names.has(nameKey)) return []
      ids.add(item.id); names.add(nameKey)
      return [item]
    })
  } catch { return null }
}

export function captureCatalogSession(owner: string | null, expectedSessionKey?: string | null) {
  const sessionKey = getCatalogMatchScopeKey()
  const isCurrent = () => {
    const auth = useAuthStore.getState()
    return sessionKey !== null && (expectedSessionKey === undefined || expectedSessionKey === sessionKey)
      && auth.authReady && auth.isAuthenticated === Boolean(owner) && auth.userId === owner
      && getCatalogMatchScopeKey() === sessionKey
  }
  return isCurrent() ? { isCurrent, owner, sessionKey, key: `catalog-presets:v1:${owner === null ? 'guest' : `user:${encodeURIComponent(owner)}`}` } : null
}

export const canCompareTravel = (travel: Travel) => Number.isSafeInteger(travel.id) && travel.id > 0
  && resolveTravelPublicationStatus(travel) === 'published'

export type ComparedTravel = { id: number; title: string; days: number | null; geography: string | null; transports: number[] | null }
export function comparedTravel(raw: Travel, id: number): ComparedTravel | null {
  if (!raw || raw.id !== id || !canCompareTravel(raw) || typeof raw.name !== 'string' || !raw.name.trim()) return null
  const localized = raw as Travel & { country_name?: unknown; city_name?: unknown }
  const stringValue = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null
  const country = stringValue(raw.countryName) ?? stringValue(localized.country_name)
  const city = stringValue(raw.cityName) ?? stringValue(localized.city_name)
  const transports = Array.isArray(raw.transports)
    ? [...new Set(raw.transports.map(positiveId).filter((value): value is number => value !== null))] : null
  return {
    id, title: raw.name, days: typeof raw.number_days === 'number' && Number.isSafeInteger(raw.number_days) && raw.number_days > 0 ? raw.number_days : null,
    geography: [country, city].filter(Boolean).join(' · ') || null,
    transports: transports?.length ? transports : null,
  }
}
