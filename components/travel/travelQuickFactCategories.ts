import type { Travel } from '@/types/types'
import { getPointCategoryIds, getPointCategoryNames } from '@/utils/travelPointMeta'

type CategoryChip = { id?: string; label: string }

const isCategoryId = (id: string) => /^[1-9]\d*$/.test(id)

export function getTravelQuickFactCategories(
  travel: Travel,
  dictionary?: ReadonlyMap<string, string>,
): CategoryChip[] {
  const addresses = Array.isArray(travel.travelAddress) ? travel.travelAddress : []
  const positions = dictionary && Array.isArray(travel.coordsMeTravel) ? travel.coordsMeTravel : []
  const pointsById = new Map(positions.filter(point => point?.id != null).map(point => [String(point.id), point]))
  const chips = new Map<string, CategoryChip>()
  const mappedLegacyNames = new Set<string>()

  for (const address of addresses) {
    if (!address || typeof address !== 'object') continue

    const point = address.id == null ? undefined : pointsById.get(String(address.id))
    const embeddedId = typeof address.categoryName === 'object' ? getPointCategoryIds({ category: address.categoryName }) : []
    const verifiedIds = dictionary ? [...new Set([
      ...getPointCategoryIds(address),
      ...(point ? getPointCategoryIds(point) : []),
      ...embeddedId,
    ].filter(isCategoryId))] : []

    const rawName = typeof address.categoryName === 'string' ? address.categoryName : address.categoryName?.name
    const legacyName = typeof rawName === 'string' ? rawName.trim() : undefined
    let unresolved = false
    for (const id of verifiedIds) {
      // The legacy serializer joins its names with commas. Only a single-category
      // point can safely provide an untranslated label for a known ID.
      const label = dictionary?.get(id) || (verifiedIds.length === 1 ? legacyName : undefined)
      if (!label) {
        unresolved = true
        continue
      }
      if (verifiedIds.length === 1 && legacyName) {
        mappedLegacyNames.add(legacyName)
        chips.delete(`name:${legacyName}`)
      }
      chips.set(`id:${id}`, { id, label })
    }

    const names = verifiedIds.length === 0
      ? getPointCategoryNames({ categoryName: address.categoryName })
      : unresolved && legacyName ? [legacyName] : []
    for (const label of names) {
      if (!mappedLegacyNames.has(label)) chips.set(`name:${label}`, { label })
    }
  }

  return Array.from(chips.values()).slice(0, 5)
}
