import { Platform } from 'react-native'

import { downloadPlannedTripRouteFileBlob } from '@/api/plannedTripRoutes'
import { downloadTravelRouteFileBlob } from '@/api/travelRoutes'
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb'
import { translate as i18nT } from '@/i18n'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'
import { shareRouteFile } from '@/utils/routeExport/shareRouteFile'

export { ANDROID_ROUTE_SHARE_RETENTION_MS, safeRouteDownloadFilename } from '@/utils/routeExport/routeFilePolicy'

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

  return shareRouteFile({
    filename, fallbackName, mimeType, text: response.text, bytes: response.bytes,
    dialogTitle: i18nT('shared:utils.travelRouteDownload.sohranit_fayl_marshruta_7edbd35d'),
  }, isCurrent)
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
