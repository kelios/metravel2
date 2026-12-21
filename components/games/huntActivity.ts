/** A hunt reveals an outdoor detail, then delegates the actual answer verdict to its public quest step. */
export type HuntDetail = {
  id: string
  questStepId: number
  prompt: string
  imageUrl: string
}

const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/
const MEDIA = /^\/travel-games-media\/[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*\.webp$/

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function contour(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.origin === 'https://metravel.by' && !url.search && !url.hash && !url.username &&
      !url.password && MEDIA.test(url.pathname) ? url.href : null
  } catch {
    return null
  }
}

/** Refuse absent/partial/malformed packs and never accept embedded correct answers. */
export function parseHunt(payload: unknown): HuntDetail[] | null {
  const data = record(payload)
  if (!data || data.schemaVersion !== 1 || Object.keys(data).some(key => !['schemaVersion', 'details'].includes(key)) ||
      !Array.isArray(data.details) || data.details.length < 1 || data.details.length > 8) return null
  const ids = new Set<string>()
  const steps = new Set<number>()
  const result: HuntDetail[] = []
  for (const raw of data.details) {
    const value = record(raw)
    if (!value || Object.keys(value).some(key => !['id', 'questStepId', 'prompt', 'imageUrl'].includes(key))) return null
    const { id, questStepId, prompt, imageUrl } = value
    const image = contour(imageUrl)
    if (typeof id !== 'string' || !ID.test(id) || ids.has(id) || typeof questStepId !== 'number' ||
        !Number.isSafeInteger(questStepId) || questStepId < 1 || steps.has(questStepId) ||
        typeof prompt !== 'string' || !prompt.trim() || Array.from(prompt.trim()).length > 1200 || !image) return null
    ids.add(id)
    steps.add(questStepId)
    result.push({ id, questStepId, prompt: prompt.trim(), imageUrl: image })
  }
  return result
}
