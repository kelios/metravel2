// GET /api/getFiltersTravel/ → companions (#4250). Cat (10) is intentionally excluded.
const DOG = 9
const CHILDREN = [3, 4, 5, 8]

export function travelCompanionIds(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  // Saved forms can carry string IDs. Never match translated names or coerce arbitrary values.
  return [DOG, ...CHILDREN].filter(id => value.includes(id) || value.includes(String(id)))
}

export function travelCompanionKinds(value: unknown) {
  const ids = travelCompanionIds(value)
  return { dog: ids.includes(DOG), child: ids.some(id => CHILDREN.includes(id)) }
}
