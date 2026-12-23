import { ApiError } from '@/api/clientErrors'
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope'

export type ExpectedOwnerScope = Pick<SettingsOwnerScope, 'owner' | 'beforeFetch'>
export const EXPECTED_OWNER_HEADER = 'X-MeTravel-Expected-Owner'
const MAX_OWNER_ID = '9223372036854775807'

/** An expectation, not an auth secret. It must come from the captured operation,
 * not from the current store after credential lookup. Match the BE ASCII ID bound. */
export function expectedOwnerHeaders(owner: string): Record<string, string> {
  if (typeof owner !== 'string' || !/^[1-9][0-9]{0,18}$/.test(owner) || (owner.length === MAX_OWNER_ID.length && owner > MAX_OWNER_ID)) {
    throw Object.assign(new Error('Invalid expected owner'), { name: 'AbortError' })
  }
  return { [EXPECTED_OWNER_HEADER]: owner }
}

export function isExpectedOwnerMismatch(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409 &&
    Boolean(error.data && typeof error.data === 'object' && (error.data as { code?: unknown }).code === 'session_owner_mismatch')
}
