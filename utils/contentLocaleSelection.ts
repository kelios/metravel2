import { SUPPORTED_LOCALES, type SupportedLocale } from '@/i18n/config';

/** Catalog filter selects the actual original language, never the UI fallback. */
export function normalizeContentLocaleSelection(input: unknown): SupportedLocale[] {
  const values = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : [];
  return SUPPORTED_LOCALES.filter(locale => values.some(value => value === locale));
}
