import { Platform } from 'react-native'

import { downloadPlannedTripRouteFileBlob } from '@/api/plannedTripRoutes'
import { downloadTravelRouteFileBlob } from '@/api/travelRoutes'
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb'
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
import { translate as i18nT } from '@/i18n'
import { createUuidV4 } from '@/utils/uuid'
import { devWarn } from '@/utils/logger'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'


type DownloadableRouteFile = {
  id: number
  ext?: string | null
  original_name?: string | null
}

type RouteFileBlobResponse = {
  text: string
  blob?: Blob
  bytes?: ArrayBuffer
  contentType?: string
  filename?: string
}

const fallbackRouteFileName = (file: DownloadableRouteFile): string => {
  const ext = String(file.ext ?? '').replace(/^\./, '') || 'gpx'
  return file.original_name || `route-${file.id}.${ext}`
}

/** Keep a user-visible Unicode name, but never let response metadata become a
 * directory, encoded separator, dot traversal or control-containing path. */
export function safeRouteDownloadFilename(raw: string, fallback: string): string {
  const safe = (value: string) => {
    const cleaned = Array.from(value.normalize('NFC'), char => {
      const code = char.charCodeAt(0)
      return char === '\\' || char === '/' || code <= 0x1f
        || (code >= 0x7f && code <= 0x9f) || (code >= 0x202a && code <= 0x202e)
        || (code >= 0x2066 && code <= 0x2069) ? '-' : char
    }).join('').trim().replace(/^\.+/, '').replace(/[. ]+$/, '')
    const chars = Array.from(cleaned, char => {
      const code = char.codePointAt(0) ?? 0
      return code >= 0xd800 && code <= 0xdfff ? '-' : char
    })
    const extension = chars.join('').match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? ''
    const base = extension ? chars.slice(0, -extension.length) : chars
    let bytes = extension.length
    let result = ''
    for (const char of base) {
      const code = char.codePointAt(0) ?? 0
      const length = code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4
      if (bytes + length > 240) break
      bytes += length
      result += char
    }
    return result + extension
  }
  return safe(raw) || safe(fallback) || 'route.gpx'
}

// Android's sharing activity result acknowledges the chooser, not the receiver's
// content-URI read. Keep each attempted handoff for a bounded grace period.
export const ANDROID_ROUTE_SHARE_RETENTION_MS = 24 * 60 * 60 * 1000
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

async function androidRouteShareRoot(cacheDir: string): Promise<string | null> {
  // Dedicated namespace, never scan/delete generic cache files. All calls to
  // this function run in the serialized route-sharing queue.
  const root = `${cacheDir.replace(/\/+$/, '')}/metravel-route-share-v1/`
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

/** Bind the requested bytes to the initiating auth session, including guests.
 * Account IDs alone cannot detect logout→login or same-owner token replacement. */
function captureRouteDownloadScope() {
  const { userId, isAuthenticated } = useAuthStore.getState()
  const generation = getAuthSessionGeneration()
  const mark = getSessionWriteMark()
  return () => {
    const current = useAuthStore.getState()
    return current.userId === userId && current.isAuthenticated === isAuthenticated
      && getAuthSessionGeneration() === generation && getSessionWriteMark() === mark
  }
}

/**
 * Сохраняет уже скачанный файл маршрута: web — Blob + программное скачивание,
 * native — запись в cache + системный share-лист (авторизованный эндпоинт не
 * уходит в системный браузер). Возвращает `true`, если действие выполнено.
 */
async function saveRouteFileResponse(
  response: RouteFileBlobResponse,
  fallbackName: string,
  isCurrent: () => boolean,
): Promise<boolean> {
  if (!isCurrent()) return false
  const filename = response.filename || fallbackName
  const mimeType = response.contentType || 'application/octet-stream'

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const blob = response.blob ?? new Blob([response.text], { type: mimeType })
    return downloadBlobOnWeb(blob, filename)
  }

  const android = Platform.OS === 'android'
  const saveNative = async () => {
    if (!isCurrent()) return false
    const cacheDir = resolveCacheDirectory(true)
    if (!cacheDir || !(await isShareAvailable()) || !isCurrent()) return false
    const root = android ? await androidRouteShareRoot(cacheDir) : `${cacheDir.replace(/\/+$/, '')}/`
    if (!root || !isCurrent()) return false
    const directory = `${root}metravel-route-${createUuidV4()}/`
    const uri = directory + encodeURIComponent(safeRouteDownloadFilename(filename, fallbackName))
    let created = false
    let attemptedHandoff = false
    try {
      await createDirectoryAsync(directory)
      created = true
      if (!isCurrent()) return false
      if (response.bytes) {
        const bytes = new Uint8Array(response.bytes)
        let base64 = ''
        // 24 KiB кратны трём: чанки можно base64-кодировать независимо и склеивать.
        for (let offset = 0; offset < bytes.length; offset += 24 * 1024) {
          const chunk = bytes.subarray(offset, Math.min(bytes.length, offset + 24 * 1024))
          let binary = ''
          for (const byte of chunk) binary += String.fromCharCode(byte)
          base64 += btoa(binary)
        }
        await writeAsStringAsync(uri, base64, { encoding: 'base64' })
      } else {
        await writeAsStringAsync(uri, response.text)
      }
      if (!isCurrent()) return false
      attemptedHandoff = true
      await shareAsync(uri, {
        mimeType,
        dialogTitle: i18nT('shared:utils.travelRouteDownload.sohranit_fayl_marshruta_7edbd35d'),
      })
      return true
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
  }
  return android ? queueAndroidRouteShare(saveNative) : saveNative()
}

/**
 * Скачивает файл маршрута путешествия через авторизованный `apiClient.download`
 * (Token-заголовок) и сохраняет его нативно-безопасно.
 * Возвращает `true`, если действие выполнено, иначе `false` (caller показывает ошибку).
 */
export async function downloadTravelRouteFile(
  travelId: string | number,
  file: DownloadableRouteFile,
): Promise<boolean> {
  const isCurrent = captureRouteDownloadScope()
  const response = await downloadTravelRouteFileBlob(travelId, file.id)
  return saveRouteFileResponse(response, fallbackRouteFileName(file), isCurrent)
}

/**
 * То же для исходного файла маршрута запланированной поездки (#1496): бэкенд
 * отдаёт ровно те байты, которые были загружены, поэтому скачанный файл
 * побайтно совпадает с оригиналом.
 */
export async function downloadPlannedTripRouteFile(
  tripId: string | number,
  file: DownloadableRouteFile,
): Promise<boolean> {
  const isCurrent = captureRouteDownloadScope()
  const response = await downloadPlannedTripRouteFileBlob(tripId, file.id)
  return saveRouteFileResponse(response, fallbackRouteFileName(file), isCurrent)
}
