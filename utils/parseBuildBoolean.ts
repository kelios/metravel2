/** Build-flag vocabulary is explicit; e.g. 'yes' and 'on' are not enabled. */
export const parseBuildBoolean = (value: string | null | undefined): boolean => {
  const normalized = String(value ?? '').trim().toLowerCase()
  return normalized === '1' || normalized === 'true'
}
