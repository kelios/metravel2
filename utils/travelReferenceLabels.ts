import type { SupportedLocale } from '@/i18n/config'
import { getFormatLocale } from '@/i18n/format'
import { countryDisplayName } from './countryDisplayName'

// The public travel detail emits the Russian reference name; English is used by
// some data clients. Keep this table independent of the calendar scheduler.
const RU_MONTHS = 'январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь'.split(' ')
const EN_MONTHS = 'january february march april may june july august september october november december'.split(' ')

export function travelMonthLabel(value: string, locale: SupportedLocale): string {
  if (!value || locale === 'ru') return value
  const raw = value.trim().toLowerCase()
  const numeric = /^(?:0?[1-9]|1[0-2])$/.test(raw) ? Number(raw) - 1 : -1
  const month = Math.max(numeric, RU_MONTHS.indexOf(raw), EN_MONTHS.indexOf(raw))
  if (month < 0) return value
  return new Intl.DateTimeFormat(getFormatLocale(locale), { month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2020, month, 15)))
}

export function travelCountryLabel(value: string, code: string, locale: SupportedLocale): string {
  // A singular ISO field must not replace a multiple-country label.
  if (!value || value.includes(',')) return value
  return countryDisplayName({ title_ru: value, country_code: code }, locale)
}
