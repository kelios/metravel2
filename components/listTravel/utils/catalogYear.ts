/**
 * #3723: фильтр каталога по году принимает только полный допустимый год —
 * четыре цифры в том же диапазоне, что и год путешествия в мастере
 * (`validateYear`, utils/formValidation.ts: 1900…следующий год). Промежуточный
 * ввод («202») и заведомо пустой год («9999») не становятся условием выдачи,
 * адреса и чипа.
 */
export const CATALOG_YEAR_MIN = 1900

export const getCatalogYearMax = (now: Date = new Date()): number => now.getFullYear() + 1

export function normalizeCatalogYear(value: unknown, now?: Date): string | undefined {
  const text = String(value ?? '').trim()
  if (!/^\d{4}$/.test(text)) return undefined
  const year = Number(text)
  return year >= CATALOG_YEAR_MIN && year <= getCatalogYearMax(now) ? text : undefined
}
