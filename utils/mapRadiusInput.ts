/** Shared URL/editor contract: whole kilometres; no truncation/clamping. */
export const MAX_MAP_URL_RADIUS_KM = 500
export function parseMapRadiusInput(raw: string): string | null {
  const value = Number(raw)
  return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value >= 1 && value <= MAX_MAP_URL_RADIUS_KM
    ? String(value) : null
}
