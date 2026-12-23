/** Complete category counts supplied by the current radius API, not loaded rows. */
export type MapRadiusCategoryFacets = Readonly<Record<string, number>>

export function decodeMapRadiusCategoryFacets(value: unknown): MapRadiusCategoryFacets | undefined {
  if (!Array.isArray(value)) return undefined
  const result: Record<string, number> = {}
  for (const row of value) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return undefined
    const { category_id: id, count } = row
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 ||
        typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 ||
        Object.prototype.hasOwnProperty.call(result, String(id))) return undefined
    result[String(id)] = count
  }
  return result
}

export function radiusCategoryCount(facets: MapRadiusCategoryFacets | undefined, id: string | number, loadedCount: number): number | undefined {
  if (!facets) return loadedCount
  // Only stable numeric dictionary IDs can be compared with the server.
  const key = String(id)
  if (!/^[1-9][0-9]*$/.test(key) || !Number.isSafeInteger(Number(key))) return undefined
  return facets[key] ?? 0
}
