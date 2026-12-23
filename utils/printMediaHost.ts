import { isMetravelMediaHostname } from '@/utils/webResourceHints'

export function currentPrintMediaOrigin(): string | undefined {
  try { return typeof window !== 'undefined' ? window.location?.origin : undefined }
  catch { return undefined }
}

/** Shared exact predicate. The historical API hostname is a PDF HTTPS-upgrade
 * compatibility alias, never implicit permission to resize/proxy media. The
 * caller supplies development origin or its separately validated host:port. */
export function isFirstPartyPrintMediaHost(hostname: string, hostWithPort?: string, options: {
  developmentOrigin?: string; configuredHostPort?: string | null; allowLegacyPdfApi?: boolean
} = {}): boolean {
  const host = hostname.toLowerCase()
  if (isMetravelMediaHostname(host)) return true
  if (options.allowLegacyPdfApi && host === 'api.metravel.by') return true
  const actual = hostWithPort?.toLowerCase()
  if (!actual) return false
  if (options.configuredHostPort && actual === options.configuredHostPort.toLowerCase()) return true
  if (!options.developmentOrigin) return false
  try {
    const origin = new URL(options.developmentOrigin)
    return /^https?:$/.test(origin.protocol) && !origin.username && !origin.password && origin.host.toLowerCase() === actual
  } catch { return false }
}
