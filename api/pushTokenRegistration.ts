import { Platform } from 'react-native';
import { API_BASE_URL, DEFAULT_TIMEOUT } from '@/api/apiConfig';
import { readRetryAfterSeconds } from '@/api/authShared';
import { getApiRequestCredentials, hasUsableAuthCredential, shouldUseStoredAuthToken, ACCESS_TOKEN_STORAGE_KEY } from '@/utils/authPlatform';
import { getSecureItem } from '@/utils/secureStorage';
import { getCsrfHeader } from '@/utils/csrf';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { devWarn } from '@/utils/logger';

export const PUSH_TOKEN = `${API_BASE_URL}/user/push-token/`;
export type PushTokenOutcome = 'registered' | 'stopped' | { retryAfterMs: number };

/** A single registration lifecycle must never adopt a replacement credential.
 * Keep the credential in this closure only, never in the published snapshot. */
export function createPushTokenRegistration(isCurrent: () => boolean) {
  let boundCredential: string | null | undefined;
  return async (pushToken: string): Promise<PushTokenOutcome> => {
    if (!isCurrent()) return 'stopped';
    let dispatched = false;
    try {
      const token = shouldUseStoredAuthToken() ? await getSecureItem(ACCESS_TOKEN_STORAGE_KEY) : null;
      if (!isCurrent() || !hasUsableAuthCredential(token)
        || (boundCredential !== undefined && token !== boundCredential)) return 'stopped';
      boundCredential = token;
      dispatched = true;
      const response = await fetchWithTimeout(PUSH_TOKEN, {
        method: 'POST',
        ...getApiRequestCredentials(),
        headers: {
          ...(token ? { Authorization: `Token ${token}` } : {}),
          'Content-Type': 'application/json',
          ...getCsrfHeader(),
        },
        body: JSON.stringify({ push_token: pushToken, platform: Platform.OS }),
      }, DEFAULT_TIMEOUT, { retry: false });
      if (!isCurrent()) return 'stopped';
      if (response.ok) return 'registered';
      if (response.status === 408 || response.status === 429 || (response.status >= 500 && response.status < 600)) {
        return { retryAfterMs: (readRetryAfterSeconds(response) ?? 0) * 1000 };
      }
    } catch (error) {
      devWarn('Push token registration unavailable');
      if (dispatched && isCurrent() && (error as { name?: string })?.name !== 'AbortError') return { retryAfterMs: 0 };
    }
    return 'stopped';
  };
}
