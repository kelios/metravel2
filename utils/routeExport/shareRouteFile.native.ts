import { Platform } from 'react-native'

import {
  createDirectoryAsync,
  deleteAsync,
  inspectCacheEntry,
  listCacheDirectory,
  isShareAvailable,
  resolveCacheDirectory,
  shareAsync,
  writeAsStringAsync,
} from '@/utils/fileTransfer'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { createUuidV4 } from '@/utils/uuid'
import { devWarn } from '@/utils/logger'
import { ANDROID_ROUTE_SHARE_RETENTION_MS, safeRouteDownloadFilename, type ClearPrivateShares, type NativeRouteFileHandoff } from './routeFilePolicy'

const ROUTE_SHARE_ROOT = 'metravel-route-share-v1'
const PRIVATE_SHARE_ROOT = 'metravel-private-share-v1'
const MAX_RETAINED_ROUTE_SHARES = 32
const MAX_QUEUED_ANDROID_SHARES = 4
const OWNED_ROUTE_DIR = /^metravel-route-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
let androidShareTail: Promise<void> = Promise.resolve()
let androidShareQueued = 0

function queueAndroidRouteShare(work: () => Promise<boolean>): Promise<boolean> {
  if (androidShareQueued >= MAX_QUEUED_ANDROID_SHARES) return Promise.resolve(false)
  androidShareQueued++
  const result = androidShareTail.then(work).finally(() => { androidShareQueued-- })
  androidShareTail = result.then(() => undefined, () => undefined)
  return result
}

const shareRootUri = (cacheDir: string, name: string) => `${cacheDir.replace(/\/+$/, '')}/${name}/`

async function maintainedShareRoot(cacheDir: string, rootName: string): Promise<string | null> {
  // Dedicated namespace, never scan/delete generic cache files. Android calls
  // run in the serialized route-sharing queue; iOS deletes its own folder right
  // after the sheet, so a parallel sweep can only add a marker to it.
  const root = shareRootUri(cacheDir, rootName)
  const rootInfo = await inspectCacheEntry(root)
  if (!rootInfo.exists) await createDirectoryAsync(root)
  else if (!rootInfo.isDirectory) return null
  const names = await listCacheDirectory(root)
  const owned = names.filter(name => OWNED_ROUTE_DIR.test(name))
  // Bound maintenance IO as well as new retained folders. Unknown or invalid
  // paths are never used for deletion. If full, fail closed instead of
  // deleting a recent handoff that another app may still be reading.
  let retained = owned.length
  const now = Date.now()
  for (const name of owned.slice(0, MAX_RETAINED_ROUTE_SHARES * 2)) {
    const directory = root + name + '/'
    try {
      const info = await inspectCacheEntry(directory)
      if (!info.exists) { retained--; continue }
      if (!info.isDirectory) continue
      const marker = await inspectCacheEntry(directory + '.handoff')
      if (!marker.exists) {
        // A crash/failed marker write may follow a long chooser handoff. Its
        // directory timestamp does not prove that the receiver is finished.
        // Start a fresh durable grace period; never delete this pass.
        await writeAsStringAsync(directory + '.handoff', '')
        continue
      }
      if (marker.isDirectory) continue
      const modified = marker.modifiedMs
      if (modified !== null && modified > 0 && now - modified >= ANDROID_ROUTE_SHARE_RETENTION_MS) {
        await deleteAsync(directory, { idempotent: true })
        retained--
      }
    } catch { /* unreadable or uncertain entries are retained */ }
  }
  return retained < MAX_RETAINED_ROUTE_SHARES ? root : null
}

/** Архив данных не должен лежать в кэше бессрочно и переживать выход из аккаунта:
 * уборка внутри следующей передачи файла может не случиться никогда. */
export const clearPrivateShares: ClearPrivateShares = async scope => {
  const cacheDir = resolveCacheDirectory(true)
  if (!cacheDir) return
  const root = shareRootUri(cacheDir, PRIVATE_SHARE_ROOT)
  // Смена владельца не ждёт открытого share-листа: незавершённая запись увидит
  // чужую сессию и удалит свою папку сама.
  if (scope === 'all') return deleteAsync(root, { idempotent: true })
  if (!(await inspectCacheEntry(root)).exists) return
  await queueAndroidRouteShare(async () => (await maintainedShareRoot(cacheDir, PRIVATE_SHARE_ROOT)) !== null)
}

export const shareRouteFile: NativeRouteFileHandoff = async (
  { filename, fallbackName, text, bytes, mimeType, dialogTitle, confirmCurrentAfterHandoff, isPrivate }, requestIsCurrent,
) => {
  // Capture before entering the Android queue. Generated files may come from a
  // private itinerary even when the caller provides no route-specific guard.
  const key = getCatalogMatchScopeKey()
  if (key === null || !requestIsCurrent()) return false
  const isCurrent = () => requestIsCurrent() && getCatalogMatchScopeKey() === key
  const android = Platform.OS === 'android'
  const saveNative = async () => {
    if (!isCurrent()) return false
    const cacheDir = resolveCacheDirectory(true)
    if (!cacheDir || !(await isShareAvailable()) || !isCurrent()) return false
    const root = android || isPrivate
      ? await maintainedShareRoot(cacheDir, isPrivate ? PRIVATE_SHARE_ROOT : ROUTE_SHARE_ROOT)
      : `${cacheDir.replace(/\/+$/, '')}/`
    if (!root || !isCurrent()) return false
    const directory = `${root}metravel-route-${createUuidV4()}/`
    const uri = directory + encodeURIComponent(safeRouteDownloadFilename(filename, fallbackName))
    let created = false
    let attemptedHandoff = false
    try {
      await createDirectoryAsync(directory)
      created = true
      if (!isCurrent()) return false
      if (bytes) {
        const data = new Uint8Array(bytes)
        let base64 = ''
        // 24 KiB кратны трём: чанки можно base64-кодировать независимо и склеивать.
        for (let offset = 0; offset < data.length; offset += 24 * 1024) {
          const chunk = data.subarray(offset, Math.min(data.length, offset + 24 * 1024))
          let binary = ''
          for (const byte of chunk) binary += String.fromCharCode(byte)
          base64 += btoa(binary)
        }
        await writeAsStringAsync(uri, base64, { encoding: 'base64' })
      } else {
        await writeAsStringAsync(uri, text)
      }
      if (!isCurrent()) return false
      attemptedHandoff = true
      await shareAsync(uri, { mimeType, dialogTitle })
    } finally {
      if (created) {
        if (android && attemptedHandoff) {
          // Expo Android resolves the same way for chooser success/cancel.
          // Even ambiguous rejection is retained; only a later maintenance
          // pass beyond the grace period can remove this content URI.
          await writeAsStringAsync(directory + '.handoff', '').catch(() => {
            devWarn('[travelRouteDownload] handoff timestamp unavailable')
          })
        } else await deleteAsync(directory, { idempotent: true }).catch(() => {
          devWarn('[travelRouteDownload] temporary share directory cleanup failed')
        })
      }
    }
    // Downloads report dispatch (#4749). A generated export can trigger
    // further actions, so its result also belongs to this exact session.
    return !confirmCurrentAfterHandoff || isCurrent()
  }
  return android ? queueAndroidRouteShare(saveNative) : saveNative()
}
