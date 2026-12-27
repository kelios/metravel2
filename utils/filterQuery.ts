import { verifiedTrackWhere } from '@/utils/catalogVerifiedTrack'
import { normalizeDurationRange } from '@/utils/catalogDurationRange'
import { normalizeContentLocaleSelection } from '@/utils/contentLocaleSelection'

const DEFAULT_BELARUS_ID = 3

export const NUMERIC_FILTER_FIELDS = [
  'countries',
  'categories',
  'transports',
  'companions',
  'complexity',
  'month',
  'over_nights_stay',
  'categoryTravelAddress',
]

export interface TravelFilterContext {
  isMeTravel?: boolean
  isSuperuser?: boolean
  isExport?: boolean
  isTravelBy?: boolean
  belarusId?: number
  userId?: string | null
  routeUserId?: string
}

const isEmptyValue = (value: any) => {
  if (value === undefined || value === null) return true
  if (typeof value === 'string' && value.trim() === '') return true
  if (Array.isArray(value) && value.length === 0) return true
  return false
}

const unique = <T,>(items: T[]): T[] => Array.from(new Set(items))

export const normalizeNumericArray = (values: any): number[] => {
  if (!Array.isArray(values)) return []

  const normalized = values
    .filter((item) => !isEmptyValue(item))
    .map((item) => (typeof item === 'number' ? item : Number(String(item).trim())))
    .filter((item) => Number.isFinite(item))

  return unique(normalized).sort((a, b) => a - b)
}

const normalizeStringArray = (values: any[]): string[] => {
  const cleaned = values
    .map((item) => (typeof item === 'string' ? item : String(item ?? '').toString()))
    .map((item) => item.trim())
    .filter((item) => item.length > 0)

  return unique(cleaned).sort((a, b) => a.localeCompare(b))
}

const sanitizeFilterObject = (
  filter: Record<string, any>,
  numericFields: string[] = NUMERIC_FILTER_FIELDS,
) => {
  const sanitized: Record<string, any> = {}
  const numericSet = new Set(numericFields)

  Object.entries(filter || {}).forEach(([key, value]) => {
    if (key === 'has_verified_track') {
      const verified = verifiedTrackWhere(value)
      if (verified !== undefined) sanitized[key] = verified
      return
    }
    if (key === 'duration_range') {
      const ranges = normalizeDurationRange(value)
      if (ranges.length) sanitized[key] = ranges
      return
    }
    if (key === 'content_locale') {
      const locales = normalizeContentLocaleSelection(value)
      if (locales.length) sanitized[key] = locales
      return
    }
    // ✅ ИСПРАВЛЕНИЕ: Год обрабатываем отдельно - всегда как строка, если не пустой
    if (key === 'year') {
      // Год должен быть строкой и не пустой
      if (value !== undefined && value !== null) {
        const yearStr = String(value).trim()
        if (yearStr !== '') {
          sanitized[key] = yearStr
        }
      }
      return
    }

    if (isEmptyValue(value)) return

    if (Array.isArray(value)) {
      const isNumeric = numericSet.has(key)
      const cleanedArray = isNumeric
        ? normalizeNumericArray(value)
        : normalizeStringArray(value)

      if (cleanedArray.length > 0) {
        sanitized[key] = cleanedArray
      }
      return
    }

    sanitized[key] = value
  })

  return sanitized
}

const sortObjectKeys = (obj: Record<string, any>) => {
  return Object.keys(obj)
    .sort()
    .reduce<Record<string, any>>((acc, key) => {
      acc[key] = obj[key]
      return acc
    }, {})
}

export const buildTravelQueryParams = (
  filter: Record<string, any>,
  context: TravelFilterContext = {},
) => {
  const {
    isMeTravel,
    isSuperuser,
    isExport,
    isTravelBy,
    belarusId = DEFAULT_BELARUS_ID,
    userId,
    routeUserId,
  } = context

  const normalized = sanitizeFilterObject(filter)
  const params: Record<string, any> = { ...normalized }
  const moderationValue = normalized.moderation !== undefined ? normalized.moderation : filter.moderation
  const publishValue = normalized.publish !== undefined ? normalized.publish : filter.publish
  const draftsOnly = filter.draftsOnly === true || normalized.draftsOnly === true
  const publishedOnly = filter.publishedOnly === true || normalized.publishedOnly === true

  delete params.draftsOnly
  delete params.publishedOnly
  delete params.allAuthorsUnpublishedOnly

  if (!(isMeTravel || isExport)) {
    const hasExplicitModeration = 'moderation' in normalized || 'moderation' in filter
    const hasExplicitPublish = 'publish' in normalized || 'publish' in filter

    if (!hasExplicitModeration && !hasExplicitPublish) {
      params.publish = 1
      params.moderation = 1
    } else {
      if (hasExplicitModeration && !hasExplicitPublish) {
        if (moderationValue === 0 || moderationValue === '0') {
          delete params.moderation
          params.publication_status = 'pending_review'
        } else if (moderationValue === 1 || moderationValue === '1') {
          params.publish = 1
        }
      }

      if (!hasExplicitModeration && hasExplicitPublish) {
        if (publishValue === 1 || publishValue === '1') {
          params.moderation = 1
        }
      }

      if (hasExplicitModeration && !hasExplicitPublish && moderationValue === 1) {
        params.publish = 1
      }
    }
  }

  if (isMeTravel || isExport) {
    if (userId) params.user_id = userId
  } else if (routeUserId) {
    params.user_id = routeUserId
  }

  if (isTravelBy) {
    params.countries = [belarusId]
  }

  if (isExport) {
    // Match the /export count even after a filter reset or a stale draft URL.
    params.publish = 1
    params.moderation = 1
    delete params.publication_status
    delete params.includeDrafts
    delete params.exclude_current_user
  } else if (isMeTravel) {
    if (isSuperuser && userId && filter.allAuthorsUnpublishedOnly === true) {
      delete params.user_id
      delete params.moderation
      delete params.publication_status
      params.publish = 0
      params.includeDrafts = true
      // Own unpublished stays on draftsOnly; this catalog is other authors only.
      params.exclude_current_user = true
    } else if (!draftsOnly && !publishedOnly && (moderationValue === 0 || moderationValue === '0')) {
      delete params.user_id
      delete params.publish
      delete params.moderation
      delete params.includeDrafts
      params.publication_status = 'pending_review'
    } else if (draftsOnly) {
      params.publish = 0
      params.moderation = 0
      delete params.publication_status
      params.includeDrafts = true
    } else if (publishedOnly) {
      params.publish = 1
      params.moderation = 1
      delete params.publication_status
    } else {
      delete params.publish
      delete params.moderation
      delete params.publication_status
      params.includeDrafts = true
    }
  }

  return sortObjectKeys(params)
}

export const mapCategoryNamesToIds = (
  selectedNames: string[],
  availableCategories: { id: string | number; name: string }[] = [],
): number[] => {
  if (!selectedNames?.length || !availableCategories?.length) return []

  const lookup = new Map<string, number>()
  availableCategories.forEach((category) => {
    const nameKey = String(category?.name || '').trim().toLowerCase()
    if (!nameKey) return
    const numericId =
      typeof category.id === 'number' ? category.id : Number(String(category.id).trim())
    if (!Number.isFinite(numericId)) return
    lookup.set(nameKey, numericId)
  })

  const ids = selectedNames
    .map((name) => lookup.get(String(name || '').trim().toLowerCase()))
    .filter((id): id is number => typeof id === 'number' && Number.isFinite(id))

  return unique(ids)
}
