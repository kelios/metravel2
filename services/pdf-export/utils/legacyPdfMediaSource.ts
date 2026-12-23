const PRODUCTION_MEDIA_ORIGIN = 'https://metravel.by'

export type LegacyPdfMediaSource =
  | { kind: 'local'; url: string }
  | { kind: 'http'; url: string; parsed: URL; rootRelative: boolean }

export { currentPrintMediaOrigin as currentPdfMediaOrigin } from '@/utils/printMediaHost'

function isLegacyPrivateV4(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || /^10\.(?:\d+\.){2}\d+$/.test(host)
    || /^192\.168\.\d+\.\d+$/.test(host) || /^172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host)
}

// A legacy RFC1918 URL is rewritten to production, not fetched at that host.
// Other explicit local/loopback/link-local targets are not newly admitted.
function isRestrictedNetworkLiteral(host: string): boolean {
  const normalized = host.replace(/\.$/, '').toLowerCase()
  return normalized === 'localhost' || normalized.endsWith('.localhost') || normalized.endsWith('.local')
    || /^(?:0|127|169\.254)\./.test(normalized) || /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(normalized)
    || /^(?:22[4-9]|23\d|24\d|25[0-5])\./.test(normalized)
    || /^\[(?:::|f[cd]|fe[89ab]|ff)/i.test(normalized)
}

export function normalizeLegacyPdfMediaSource(raw: unknown, explicitOrigin?: string): LegacyPdfMediaSource | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('data:') || /^blob:/i.test(trimmed)) return { kind: 'local', url: trimmed }
  if (Array.from(trimmed).some(char => char === '\\' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null
  let source = trimmed
  const rootRelative = trimmed.startsWith('/') && !trimmed.startsWith('//')
  if (trimmed.startsWith('//')) source = `https:${trimmed}`
  else if (rootRelative) {
    let origin = PRODUCTION_MEDIA_ORIGIN
    if (explicitOrigin) {
      try {
        const candidate = new URL(explicitOrigin)
        if (/^https?:$/.test(candidate.protocol) && !candidate.username && !candidate.password) origin = candidate.origin
      } catch { /* malformed origin uses the existing production fallback */ }
    }
    source = origin + trimmed
  } else if (!/^[a-z][a-z\d+.-]*:/i.test(trimmed)) {
    source = `${PRODUCTION_MEDIA_ORIGIN}/${trimmed}`
  }
  if (!/^https?:\/\//i.test(source)) return null
  try {
    const parsed = new URL(source)
    if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || !parsed.hostname) return null
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
    if (isLegacyPrivateV4(host)) {
      parsed.protocol = 'https:'
      parsed.host = 'metravel.by'
      parsed.port = ''
      return { kind: 'http', url: parsed.toString(), parsed, rootRelative }
    }
    if (isRestrictedNetworkLiteral(host)) return null
    return { kind: 'http', url: source, parsed, rootRelative }
  } catch { return null }
}
