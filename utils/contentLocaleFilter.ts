import { SUPPORTED_LOCALES } from '@/i18n/config';
import { translate as i18nT } from '@/i18n';

export function contentLocaleLabel(value: unknown): string | undefined {
  // Literal keys are required for the web compile-time translation catalog.
  switch (value) {
    case 'ru': return i18nT('common:language.ru');
    case 'be': return i18nT('common:language.be');
    case 'uk': return i18nT('common:language.uk');
    case 'pl': return i18nT('common:language.pl');
    case 'en': return i18nT('common:language.en');
    default: return undefined;
  }
}
export function contentLocaleFilterOptions() {
  return SUPPORTED_LOCALES.map(id => ({ id, name: contentLocaleLabel(id)! }));
}
