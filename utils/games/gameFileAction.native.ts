import { deleteAsync, downloadAsync, isShareAvailable, resolveCacheDirectory, shareAsync } from '@/utils/fileTransfer'
import { isPrintAvailable } from '@/utils/printAvailability'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { gameMediaLocation } from './gameMediaLocation'

let request = 0

export const isGameFilePrintAvailable = isPrintAvailable

/** Accept only published game PDFs, including relative paths in the v1 manifest. */
async function withGamePdf(raw: string, operation: (uri: string) => Promise<void>): Promise<boolean> {
  let target: string | undefined
  try {
    const url = new URL(gameMediaLocation(raw))
    const file = /^\/travel-games-media\/[a-z0-9_-]+\/([a-z0-9_-]+\.pdf)$/i.exec(url.pathname)?.[1]
    if (url.origin !== SITE_CANONICAL_ORIGIN || url.username || url.password || url.search || url.hash || !file) return false
    const base = resolveCacheDirectory()
    if (!base) return false
    target = `${base}game-${Date.now()}-${++request}-${file}`
    const download = await downloadAsync(url.href, target)
    if (download.status !== undefined && (download.status < 200 || download.status >= 300)) throw new Error('PDF download failed')
    await operation(download.uri)
    // Keep the cache file: Android's print service may keep reading after the sheet opens.
    return true
  } catch {
    if (target) await deleteAsync(target, { idempotent: true }).catch(() => undefined)
    return false
  }
}

export async function startGameFileAction(url: string): Promise<boolean> {
  try {
    if (!(await isShareAvailable())) return false
    return withGamePdf(url, uri => shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }))
  } catch {
    return false
  }
}

export async function startGamePrintAction(url: string): Promise<boolean> {
  if (!isGameFilePrintAvailable()) return false
  return withGamePdf(url, async (uri) => {
    const { printAsync } = await import('expo-print')
    await printAsync({ uri })
  })
}
