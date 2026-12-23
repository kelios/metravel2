import { isSupportedLocale } from '@/i18n/config'

type NativeDiagnosticInput = {
  appVersion: unknown
  buildVersion?: unknown
  platform: unknown
  osVersion: unknown
  locale: unknown
}

// Store release/build identifiers are numeric (possibly dotted). Reject
// arbitrary strings so malformed runtime metadata cannot inject extra fields.
const numericVersion = (value: unknown): string => {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : ''
  // Unlike $, the end assertion cannot match before a final line terminator.
  return /^\d{1,8}(?:\.\d{1,8}){0,3}(?![\s\S])/.test(text) ? text : 'unknown'
}

/** A deliberately tiny local support payload; never extend it with identifiers,
 * account data, location, user-agent, device model, logs or runtime config. */
export function formatNativeSupportDiagnostics(input: NativeDiagnosticInput): string | null {
  const { platform } = input
  if (platform !== 'ios' && platform !== 'android') return null
  const osVersion = numericVersion(input.osVersion)
  const os = platform === 'android' && osVersion !== 'unknown'
    ? /^\d{1,3}(?![\s\S])/.test(osVersion) ? `API ${osVersion}` : 'unknown'
    : osVersion
  const locale = isSupportedLocale(input.locale) ? input.locale : 'unknown'

  // Stable machine-readable names are intentionally not translated.
  return [
    `app_version=${numericVersion(input.appVersion)}`,
    `build_version=${numericVersion(input.buildVersion)}`,
    `platform=${platform}`,
    `os_version=${os}`,
    `locale=${locale}`,
  ].join('\n')
}
