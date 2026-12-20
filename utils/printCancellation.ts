/**
 * ExpoPrintWithPrinter.swift rejects a dismissed iOS print sheet with
 * PrintIncompleteException. Expo Modules can surface either its code or just
 * its reason (#2160), appended to a wrapper as an exact cause line.
 * The printer-picker route has a separate cancellation code.
 */
export function isExpoPrintCancellation(error: unknown, { includePrinterPicker = false } = {}): boolean {
  for (let current: unknown = error, depth = 0; current && depth < 3; depth += 1) {
    const { code, message, cause } = current as { code?: unknown; message?: unknown; cause?: unknown }
    if (code === 'ERR_PRINTING_JOB_FAILED') return false
    if (code === 'ERR_PRINT_INCOMPLETE' || (includePrinterPicker && code === 'ERR_PICKER_CANCELED')) return true
    if (typeof message === 'string' && message.split('\n').some(line => {
      const reason = line.trim().replace(/^→ Caused by: /, '')
      return reason === 'Printing did not complete' || (includePrinterPicker && reason === 'Printer picker has been cancelled')
    })) return true
    current = cause
  }
  return false
}
