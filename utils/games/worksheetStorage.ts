/** Interactive worksheet storage is web-only. Never simulate persistence on native. */
export function readWorksheetStorage(_key: string): string | null { return null }
export function writeWorksheetStorage(_key: string, _value: string): boolean { return false }
export function subscribeWorksheetStorage(_key: string, _callback: () => void): () => void {
  return () => undefined
}
