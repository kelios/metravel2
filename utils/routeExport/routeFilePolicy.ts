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

export type NativeRouteFileHandoff = (file: {
  filename: string
  fallbackName: string
  text: string
  bytes?: ArrayBuffer
  mimeType: string
  dialogTitle: string
  confirmCurrentAfterHandoff?: boolean
  /** Личный файл (архив данных): отдельный корень, который чистит `clearPrivateShares`. */
  isPrivate?: boolean
}, isCurrent: () => boolean) => Promise<boolean>

/** `expired` — записи старше срока передачи; `all` — весь корень, при смене владельца. */
export type ClearPrivateShares = (scope: 'expired' | 'all') => Promise<void>
