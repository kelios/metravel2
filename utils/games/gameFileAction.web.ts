import { startBrowserFileDownload } from '@/utils/externalLinks'

/**
 * Файл игры (PDF колоды, книжки, листа раскраски) на сайте скачивается в этой
 * вкладке. Адрес выпуска относительный — к нему достраивается origin сайта.
 * Возвращает, ушёл ли запрос, а не скачался ли файл.
 */
export async function startGameFileAction(url: string): Promise<boolean> {
  return startBrowserFileDownload(new URL(url, window.location.origin).href)
}
