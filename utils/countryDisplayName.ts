import type { SupportedLocale } from '@/i18n/config'
import { getFormatLocale } from '@/i18n/format'
import { belarusianRegionName } from '@/i18n/beRegionNames'

export type CountryLabelSource = {
  title_ru?: string | null
  name?: string | null
  country_code?: string | null
}

const regionNamesCache = new Map<string, Intl.DisplayNames | null>()

const regionNames = (locale: SupportedLocale): Intl.DisplayNames | null => {
  const tag = getFormatLocale(locale)
  if (regionNamesCache.has(tag)) return regionNamesCache.get(tag) ?? null
  const DisplayNames = (Intl as { DisplayNames?: typeof Intl.DisplayNames }).DisplayNames
  if (!DisplayNames) {
    regionNamesCache.set(tag, null)
    return null
  }
  try {
    // DisplayNames silently resolves unsupported tags to the system locale.
    // Refuse that result even on engines missing supportedLocalesOf.
    if (typeof DisplayNames.supportedLocalesOf === 'function' && !DisplayNames.supportedLocalesOf([tag]).length) {
      regionNamesCache.set(tag, null)
      return null
    }
    const names = new DisplayNames(tag, { type: 'region' })
    const resolved = names.resolvedOptions().locale.split('-')[0].toLowerCase()
    if (resolved !== tag.split('-')[0].toLowerCase()) {
      regionNamesCache.set(tag, null)
      return null
    }
    regionNamesCache.set(tag, names)
    return names
  } catch {
    regionNamesCache.set(tag, null)
    return null
  }
}

/** ISO 3166-1 alpha-2 only. Longer or mixed codes stay unlabeled. */
export const countryCodeOf = (country: CountryLabelSource | null | undefined): string => {
  const code = String(country?.country_code ?? '').trim().toUpperCase()
  return /^[A-Z]{2}$/.test(code) ? code : ''
}

export const countrySourceName = (country: CountryLabelSource | null | undefined): string =>
  String(country?.title_ru || country?.name || '').trim()

/**
 * Russian keeps `title_ru`. Other locales use `country_code` through
 * `Intl.DisplayNames`, with known Belarusian data as a deterministic fallback.
 * Other missing codes or engines fall back to the source name.
 */
export const countryDisplayName = (
  country: CountryLabelSource | null | undefined,
  locale: SupportedLocale,
): string => {
  const fallback = countrySourceName(country)
  if (locale === 'ru') return fallback
  const code = countryCodeOf(country)
  if (!code) return fallback
  return regionDisplayName(code, locale) ?? fallback
}

/**
 * Name of an ISO 3166-1 alpha-2 region in the given locale, or `null` when there
 * is no name: the engine lacks `Intl.DisplayNames` (Hermes in the Android build,
 * #4449), no Belarusian fallback exists or the engine only echoes the code back. Callers omit the country then; a bare
 * code such as «PL» reads as noise in a place label.
 */
export const regionDisplayName = (code: string, locale: SupportedLocale): string | null => {
  const normalized = code.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(normalized)) return null
  try {
    const label = regionNames(locale)?.of(normalized)
    if (label && label.toUpperCase() !== normalized) return label
  } catch {
    // Use only known Belarusian region data; never host-locale output.
  }
  return locale === 'be' ? belarusianRegionName(normalized) : null
}

/** Localize a comma-separated `countryName` using the already loaded dictionary. */
export const localizeCountryNameList = (
  countryName: string,
  countries: ReadonlyArray<CountryLabelSource> | undefined,
  locale: SupportedLocale,
): string => {
  if (!countryName || locale === 'ru' || !countries?.length) return countryName
  const byTitle = new Map<string, string>()
  for (const country of countries) {
    const title = countrySourceName(country).toLocaleLowerCase()
    const label = countryDisplayName(country, locale)
    if (title && label) byTitle.set(title, label)
  }
  return countryName
    .split(',')
    .map((part) => {
      const trimmed = part.trim()
      return byTitle.get(trimmed.toLocaleLowerCase()) || trimmed
    })
    .filter(Boolean)
    .join(', ')
}
