/** #5236: first-party capability; not an app version or authorization credential. */
export const QUEST_PROTOCOL_HEADER = 'X-MeTravel-Quest-Protocol'
export const QUEST_PROTOCOL_VERSION = '2'
export const QUEST_UPGRADE_CODE = 'quest_client_upgrade_required'

export function isQuestProtocolEndpoint(endpoint: string): boolean {
  const path = endpoint.split(/[?#]/, 1)[0]
  // Reject path-normalization escapes and encoded separators before matching.
  if (/[\\]|%2f|%5c|%2e/i.test(path) || path.split('/').some(part => part === '.' || part === '..')) return false
  return /^\/quests\/(?:[1-9]\d*|by-quest-id\/[^/]+)\/$/.test(path)
    || /^\/quest-steps\/[1-9]\d*\/check-answer\/$/.test(path)
    || /^\/quest-progress\/(?:[1-9]\d*\/|quest\/[^/]+\/|guest-handoff\/)?$/.test(path)
}

export function questProtocolHeaders(endpoint: string, headers: HeadersInit): HeadersInit {
  if (!isQuestProtocolEndpoint(endpoint)) return headers
  // Preserve the plain-object transport shape used by ApiClient.
  if (!Array.isArray(headers) && !(typeof Headers !== 'undefined' && headers instanceof Headers)) {
    return { ...Object.fromEntries(Object.entries(headers).filter(([key]) => key.toLowerCase() !== QUEST_PROTOCOL_HEADER.toLowerCase())), [QUEST_PROTOCOL_HEADER]: QUEST_PROTOCOL_VERSION }
  }
  const result = new Headers(headers)
  result.set(QUEST_PROTOCOL_HEADER, QUEST_PROTOCOL_VERSION)
  return result
}

export type QuestUpgradeRequirement = { code: typeof QUEST_UPGRADE_CODE; minimum_protocol: number }

export function readQuestUpgradeRequirement(error: unknown): QuestUpgradeRequirement | null {
  if (!error || typeof error !== 'object') return null
  const { status, data } = error as { status?: unknown; data?: unknown }
  if (status !== 426 || !data || typeof data !== 'object') return null
  const { code, minimum_protocol } = data as Partial<QuestUpgradeRequirement>
  return code === QUEST_UPGRADE_CODE && typeof minimum_protocol === 'number' && Number.isSafeInteger(minimum_protocol) && minimum_protocol >= 2
    ? { code, minimum_protocol } : null
}

export class QuestClientUpgradeRequiredError extends Error {
  readonly status = 426
  constructor(readonly data: QuestUpgradeRequirement, readonly draftStorageBase?: string) {
    super('Quest client upgrade required')
    this.name = 'QuestClientUpgradeRequiredError'
  }
}

export function asQuestUpgradeError(error: unknown): QuestClientUpgradeRequiredError | null {
  if (error instanceof QuestClientUpgradeRequiredError) return error
  const requirement = readQuestUpgradeRequirement(error)
  return requirement ? new QuestClientUpgradeRequiredError(requirement) : null
}

/** Authoritative address/permission/protocol rejection cannot be represented by warm data. */
export function isAuthoritativeQuestBundleDenial(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429
}
