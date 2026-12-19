import { openExternalUrl } from '@/utils/externalLinks'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'

/**
 * В приложениях файл игры открывается системным браузером по адресу сайта:
 * у пути выпуска нет экрана приложения. Собственный просмотр и печать PDF в
 * приложениях — отдельная задача раздела (#4276).
 */
export async function startGameFileAction(url: string): Promise<boolean> {
  return openExternalUrl(url, { allowRelative: true, baseUrl: SITE_CANONICAL_ORIGIN })
}
