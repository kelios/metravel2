import { startBrowserFileDownload } from '@/utils/externalLinks'
import type { PrintResult } from '@/utils/printHtml.types'

/**
 * Файл игры (PDF колоды, книжки, листа раскраски) на сайте скачивается в этой
 * вкладке. Адрес выпуска относительный — к нему достраивается origin сайта.
 * Возвращает, ушёл ли запрос, а не скачался ли файл.
 */
export async function startGameFileAction(url: string): Promise<boolean> {
  return startBrowserFileDownload(new URL(url, window.location.origin).href)
}

// Web keeps the existing PDF download; browsers already print from their own PDF viewer.
export function isGameFilePrintAvailable(): boolean {
  return false
}

export async function startGamePrintAction(_url: string): Promise<PrintResult> {
  return 'unavailable'
}
