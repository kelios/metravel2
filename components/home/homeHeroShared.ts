export type QuickFilterValue =
  | string
  | number
  | Array<string | number>
  | ReadonlyArray<string | number>

export type QuickFilterParams = Record<string, QuickFilterValue | undefined>

/**
 * Home quick filters share the catalog comma-list contract. Omit blank values,
 * keep numeric identity (including country IDs), and encode query delimiters.
 * Commas remain literal list separators, matching existing public hrefs.
 */
export function buildFilterPath(base: string, params?: QuickFilterParams): string {
  if (!params) return base
  const query = Object.entries(params).flatMap(([key, value]) => {
    if (value == null) return []
    const values = Array.isArray(value) ? value : [value]
    const normalized = values.map(item => String(item ?? '').trim()).filter(Boolean)
    if (!normalized.length) return []
    const encoded = normalized.map(item => encodeURIComponent(item).replace(/%2C/gi, ',')).join(',')
    return [`${encodeURIComponent(key)}=${encoded}`]
  }).join('&')
  return query ? `${base}?${query}` : base
}

/**
 * #1541: hero-набор рисуется в ОДНОМ кадре с кросс-фейдом, поэтому пропорция
 * кадра — константа набора, а не функция конкретной обложки: слот-от-контента
 * (приём #1487) дёргал бы геометрию hero на каждом автопереключении. Владелец
 * 2026-08-23 выбрал ландшафт 3:2 — под него нормализован и сам набор.
 */
export const HOME_HERO_MEDIA_SLOT_RATIO = 3 / 2

/**
 * Потолок доли плоского поля с одной стороны под `contain`
 * (`docs/RULES.md` → «Images and placeholders»). Слайд с пропорцией, дающей
 * больше, в набор не допускается — это и проверяет regression-тест #1541.
 */
export const HOME_HERO_MAX_FLAT_SHARE = 0.1
