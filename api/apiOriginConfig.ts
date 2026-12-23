import { Platform } from 'react-native'
import { resolveApiBaseUrl } from '@/utils/resolveApiBaseUrl'

/** Each feature resolves at its own existing module boundary, not a stale global SSR/native snapshot. */
export function getApiOriginConfig(): { baseUrl: string; isE2E: boolean } {
  // Literal Expo public environment references must remain statically inlinable.
  const isLocalApi = String(process.env.EXPO_PUBLIC_IS_LOCAL_API || '').toLowerCase() === 'true'
  const isE2E = String(process.env.EXPO_PUBLIC_E2E || '').toLowerCase() === 'true'
  const baseUrl = resolveApiBaseUrl({
    platformOS: Platform.OS,
    envApiUrl: process.env.EXPO_PUBLIC_API_URL,
    prodApiUrl: process.env.PROD_API_URL,
    nodeEnv: process.env.NODE_ENV,
    isE2E,
    isLocalApi,
    windowOrigin: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.origin : null,
    windowHostname: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.hostname : null,
  })
  if (!baseUrl) throw new Error('EXPO_PUBLIC_API_URL is not defined. Please set this environment variable.')
  return { baseUrl, isE2E }
}
