import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest'
import type { ExpectedOwnerScope } from '@/api/expectedOwnerRequest'
import { parseHttpStatus, isTransportCancellation } from '@/utils/transportErrors'

/** A verified owner captured by the query/mutation activation, never from a later cookie. */
export type AchievementOwnerTransport = ExpectedOwnerScope & {
  signal?: AbortSignal
  confirmPrimary?: () => void
}

export const achievementOwnerOptions = (scope: AchievementOwnerTransport) => ({
  headers: expectedOwnerHeaders(scope.owner),
  beforeFetch: scope.beforeFetch,
  scopedMutation: true as const,
  ...(scope.signal ? { signal: scope.signal } : {}),
})

/** Guard real, forced development mock, and delayed fallback paths equally.
 * Only a genuine successful primary response can restore denied cache authority. */
export async function withAchievementOwner<T>(
  scope: AchievementOwnerTransport,
  request: () => Promise<T>,
  mock: () => T | Promise<T>,
  useMock: boolean,
  shouldFallback: (error: unknown) => boolean,
): Promise<T> {
  scope.beforeFetch()
  if (!useMock) {
    try {
      const result = await request()
      scope.beforeFetch()
      scope.confirmPrimary?.()
      return result
    } catch (error) {
      scope.beforeFetch()
      if ([401, 403, 409].includes(parseHttpStatus(error) ?? -1) || isTransportCancellation(error) || !shouldFallback(error)) throw error
    }
  }
  const fallback = await mock()
  scope.beforeFetch()
  return fallback
}
