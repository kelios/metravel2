import { Platform } from 'react-native'
import { APP_STORE_LISTING_URLS } from '@/constants/appStore'
import { openExternalUrl } from '@/utils/externalLinks'

/** Server-provided URLs are never accepted. This action never clears storage. */
export function openQuestUpgrade(): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.location.reload()
  } else if (Platform.OS === 'ios' || Platform.OS === 'android') {
    void openExternalUrl(APP_STORE_LISTING_URLS[Platform.OS], { allowedProtocols: ['https:'] })
  }
}
