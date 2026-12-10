/**
 * Единый резолвер имени категории места.
 *
 * Категория может прийти строкой или объектом из фильтров/данных
 * (`{ id, name }`, иногда `{ value }`). Раньше эта логика дублировалась в
 * FiltersPanelBody и FiltersPanelRadiusSection с расходящимся приоритетом
 * полей — теперь единый источник: строка → `name` → `value`.
 */
export type CategoryOption =
  | string
  | { id?: string | number; name?: string; value?: string; localizedName?: string }

export function getCategoryName(category: CategoryOption): string {
  if (typeof category === 'string') return category.trim()
  if (category && typeof category === 'object') {
    if (typeof category.name === 'string') return category.name.trim()
    if (typeof category.value === 'string') return category.value.trim()
  }
  return ''
}

/**
 * Подпись категории на языке интерфейса (#3864): `localizedName` словаря карты,
 * иначе ключ `getCategoryName`. Только для показа и поиска — выбор, счётчики,
 * иконки и URL работают по `getCategoryName`.
 */
export function getCategoryLabel(category: CategoryOption): string {
  if (category && typeof category === 'object' && typeof category.localizedName === 'string') {
    const label = category.localizedName.trim()
    if (label) return label
  }
  return getCategoryName(category)
}

/**
 * Подпись выбранного токена (русский ключ) по словарю карты; неизвестный токен —
 * как есть. Один источник для панели, сводки и чипов активных фильтров (#3864).
 */
export function createCategoryLabelLookup(dictionary: readonly CategoryOption[] | null | undefined) {
  const labels = new Map<string, string>()
  ;(Array.isArray(dictionary) ? dictionary : []).forEach((category) => {
    const name = getCategoryName(category)
    if (name) labels.set(name.toLowerCase(), getCategoryLabel(category))
  })
  return (token: string): string => labels.get(String(token).trim().toLowerCase()) || token
}
