import { getInfoAsync } from 'expo-file-system/legacy'
import { isOfflineGamePdf } from '@/services/offline/offlineAssets.native'
import { Platform } from 'react-native'

import { deleteAsync, downloadAsync, isShareAvailable, resolveCacheDirectory, shareAsync } from '@/utils/fileTransfer'
import { isExpoPrintCancellation } from '@/utils/printCancellation'
import type { PrintResult } from '@/utils/printHtml.types'
import { isPrintAvailable } from '@/utils/printAvailability'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { gameMediaLocation } from './gameMediaLocation'

let request = 0

export const isGameFilePrintAvailable = isPrintAvailable

/** Accept only published game PDFs, including relative paths in the v1 manifest. */
async function withGamePdf(raw: string, operation: (uri: string) => Promise<true | 'cancelled'>): Promise<boolean | 'cancelled'> {
  let target: string | undefined
  try {
    if (isOfflineGamePdf(raw)) {
      const file = await getInfoAsync(raw)
      return file.exists && !file.isDirectory && file.size > 0 ? await operation(raw) : false
    }
    const url = new URL(gameMediaLocation(raw))
    const file = /^\/travel-games-media\/[a-z0-9_-]+\/([a-z0-9_-]+\.pdf)$/i.exec(url.pathname)?.[1]
    if (url.origin !== SITE_CANONICAL_ORIGIN || url.username || url.password || url.search || url.hash || !file) return false
    const base = resolveCacheDirectory()
    if (!base) return false
    target = `${base}game-${Date.now()}-${++request}-${file}`
    const download = await downloadAsync(url.href, target)
    if (download.status !== undefined && (download.status < 200 || download.status >= 300)) throw new Error('PDF download failed')
    const result = await operation(download.uri)
    if (result === 'cancelled') await deleteAsync(target, { idempotent: true }).catch(() => undefined)
    // Keep the cache file: Android's print service may keep reading after the sheet opens.
    return result
  } catch {
    if (target) await deleteAsync(target, { idempotent: true }).catch(() => undefined)
    return false
  }
}

export async function startGameFileAction(url: string): Promise<boolean> {
  try {
    if (!(await isShareAvailable())) return false
    return await withGamePdf(url, async (uri) => {
      await shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' })
      return true
    }) === true
  } catch {
    return false
  }
}

export async function startGamePrintAction(url: string): Promise<PrintResult> {
  if (!isGameFilePrintAvailable()) return 'unavailable'
  const result = await withGamePdf(url, async (uri) => {
    const { printAsync } = await import('expo-print')
    try {
      await printAsync({ uri })
      return true
    } catch (error) {
      // Android resolves when the dialog is shown; the normal dismissal reject is specific to iOS.
      if (Platform.OS === 'ios' && isExpoPrintCancellation(error)) return 'cancelled'
      throw error
    }
  })
  return result === true ? 'printed' : result === 'cancelled' ? 'cancelled' : 'unavailable'
}
