export type CatalogMatchReason =
  | { kind: 'title' }
  | { kind: 'point'; point_id: number; point_name: string }

/** No excerpt, inferred trigger, category or geography from undocumented fields. */
export function readCatalogMatchReason(value: unknown): CatalogMatchReason | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const reason = value as Record<string, unknown>
  if (reason.kind === 'title' && Object.keys(reason).length === 1) return { kind: 'title' }
  const id = reason.point_id
  const label = reason.point_name
  if (reason.kind !== 'point' || typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 ||
      typeof label !== 'string' || !label.trim() || label.length > 255 || label.includes('<') || label.includes('>') ||
      Object.keys(reason).length !== 3) return undefined
  for (let index = 0; index < label.length; index += 1) {
    const code = label.charCodeAt(index)
    if (code <= 31 || code === 127) return undefined
  }
  return { kind: 'point', point_id: id, point_name: label.trim() }
}
