import type { CategoryDictionaryItem } from './userPointsCategories'
import { getPointCategoryIds, type PointCategorySource } from './travelPointMeta'

const isStableCategoryId = (id: string) => /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))

/** Conflicting names for the same ID are non-authoritative; never pick a winner. */
export function travelPointDisplayCategoryNames(dictionary: readonly CategoryDictionaryItem[]): ReadonlyMap<string, string> {
  const names = new Map<string, string>()
  const ambiguous = new Set<string>()
  for (const entry of dictionary) {
    const id = String(entry.id).trim()
    const name = String(entry.name).trim()
    if (!isStableCategoryId(id) || !name || name === id || ambiguous.has(id)) continue
    const existing = names.get(id)
    if (existing && existing !== name) {
      names.delete(id)
      ambiguous.add(id)
    } else {
      names.set(id, name)
    }
  }
  return names
}

export function travelPointReferenceCategoryIds(point: PointCategorySource): string[] {
  const references = (Array.isArray(point.categoryName) ? point.categoryName : [point.categoryName])
    .filter((entry) => entry != null && typeof entry === 'object')
  return [...new Set([
    ...getPointCategoryIds({ categories: references }),
    ...getPointCategoryIds(point),
  ].filter(isStableCategoryId))]
}

export function localizeTravelPointCategoryLabel(
  label: string,
  sourceIds: ReadonlyMap<string, readonly string[]>,
  localNames: ReadonlyMap<string, string>,
  referenceIds: readonly string[] = [],
): string {
  if (!label || localNames.size === 0) return label
  if (referenceIds.length > 0) {
    // Mismatched source cardinality or unavailable IDs must not cause authored
    // parts to disappear or be reclassified by reverse lookup.
    if (referenceIds.length !== label.split(',').length) return label
    const names = referenceIds.map((id) => localNames.get(id))
    return names.every(Boolean) ? names.join(', ') : label
  }
  if (sourceIds.size === 0) return label
  return label.split(',').map(part => {
    const ids = sourceIds.get(part.trim().toLowerCase())
    if (ids?.length !== 1) return part
    const replacement = localNames.get(String(ids[0]))
    return replacement ? part.replace(/\S(?:[\s\S]*\S)?/, () => replacement) : part
  }).join(',')
}
