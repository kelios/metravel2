export type QuestTravelMode = 'car' | 'foot' | 'bike'

const CAR_MODES = new Set(['car', 'drive', 'driving', 'auto'])
const FOOT_MODES = new Set(['foot', 'walk', 'walking', 'pedestrian'])
const BIKE_MODES = new Set(['bike', 'bicycle', 'cycling'])

export function readQuestTransportMode(value: unknown): QuestTravelMode | null {
  if (typeof value !== 'string') return null
  const mode = value.trim().toLowerCase()
  if (CAR_MODES.has(mode)) return 'car'
  if (FOOT_MODES.has(mode)) return 'foot'
  if (BIKE_MODES.has(mode)) return 'bike'
  return null
}
