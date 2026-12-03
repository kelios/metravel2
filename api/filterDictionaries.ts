import type {
  FilterCountryOption,
  FilterDictionaries,
  FilterDictionaryOption,
  FilterSortingOption,
  TravelFilters,
} from '@/types/types';

const asRecord = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid ${label}: expected an object`);
  }
  return value as Record<string, unknown>;
};

const asNonEmptyString = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ${label}: expected a non-empty string`);
  }
  return value.trim();
};

const normalizeDictionaryOption = (value: unknown, label: string): FilterDictionaryOption => {
  const item = asRecord(value, label);
  if (typeof item.id !== 'number' || !Number.isInteger(item.id)) {
    throw new Error(`Invalid ${label}.id: expected an integer`);
  }
  return {
    id: item.id,
    name: asNonEmptyString(item.name, `${label}.name`),
  };
};

const normalizeSortingOption = (value: unknown, label: string): FilterSortingOption => {
  const item = asRecord(value, label);
  const sortOrder = asNonEmptyString(item.sortOrder, `${label}.sortOrder`);
  if (sortOrder !== 'asc' && sortOrder !== 'desc') {
    throw new Error(`Invalid ${label}.sortOrder: expected asc or desc`);
  }
  return {
    id: asNonEmptyString(item.id, `${label}.id`),
    name: asNonEmptyString(item.name, `${label}.name`),
    sortBy: asNonEmptyString(item.sortBy, `${label}.sortBy`),
    sortOrder,
  };
};

const normalizeArray = <T>(
  value: unknown,
  label: string,
  normalizeItem: (item: unknown, itemLabel: string) => T,
): T[] => {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${label}: expected an array`);
  }
  return value.map((item, index) => normalizeItem(item, `${label}[${index}]`));
};

const isCalendarMonthId = (id: number): boolean => id >= 1 && id <= 12;

// `/getFiltersTravel/` orders months by the Russian name for every `lang`;
// the dictionary id is the calendar month number. Unknown ids keep API order.
const sortByCalendarMonth = (months: FilterDictionaryOption[]): FilterDictionaryOption[] => {
  const calendar = months.filter((month) => isCalendarMonthId(month.id)).sort((a, b) => a.id - b.id);
  return [...calendar, ...months.filter((month) => !isCalendarMonthId(month.id))];
};

export const normalizeFilterDictionaries = (payload: unknown): FilterDictionaries => {
  const response = asRecord(payload, 'filters response');

  return {
    categories: normalizeArray(response.categories, 'categories', normalizeDictionaryOption),
    categoryTravelAddress: normalizeArray(
      response.categoryTravelAddress,
      'categoryTravelAddress',
      normalizeDictionaryOption,
    ),
    companions: normalizeArray(response.companions, 'companions', normalizeDictionaryOption),
    complexity: normalizeArray(response.complexity, 'complexity', normalizeDictionaryOption),
    month: sortByCalendarMonth(normalizeArray(response.month, 'month', normalizeDictionaryOption)),
    over_nights_stay: normalizeArray(
      response.over_nights_stay,
      'over_nights_stay',
      normalizeDictionaryOption,
    ),
    sortings: normalizeArray(response.sortings, 'sortings', normalizeSortingOption),
    transports: normalizeArray(response.transports, 'transports', normalizeDictionaryOption),
    // #3576: быстрые чипы каталога (#3571). Поле необязательное, а его элементы
    // разбирает и отсеивает каталог (`normalizeQuickFilters`): сломанный чип не
    // должен ронять весь справочник фильтров.
    ...(Array.isArray(response.quick_filters) ? { quick_filters: response.quick_filters } : {}),
  };
};

export const normalizeFilterCountries = (payload: unknown): FilterCountryOption[] =>
  normalizeArray(payload, 'countries response', (value, label) => {
    const item = asRecord(value, label);
    if (typeof item.country_id !== 'number' || !Number.isInteger(item.country_id)) {
      throw new Error(`Invalid ${label}.country_id: expected an integer`);
    }
    const codes = [
      item.country_code, item.code, item.iso2, item.iso, item.alpha2, item.alpha_2,
      item.ISO3166_1_alpha2,
    ]
      .filter((code) => code !== undefined && code !== null)
      .map((code) => typeof code === 'string' && /^[a-z]{2}$/i.test(code.trim())
        ? code.trim().toUpperCase()
        : undefined);
    // Optional identity must be unambiguous; invalid aliases cannot select a country.
    const countryCode = codes.length > 0 && codes.every((code) => code === codes[0])
      ? codes[0]
      : undefined;
    return {
      country_id: item.country_id,
      title_ru: asNonEmptyString(item.title_ru, `${label}.title_ru`),
      ...(countryCode ? { country_code: countryCode } : {}),
    };
  });

/**
 * Raw dictionaries payload accepted by the upsert wizard surface: an
 * already-normalized `TravelFilters`, a `{ data: { filters } }` / `{ data }`
 * wrapper, or a raw backend object using alias keys.
 */
export type UpsertFilterDictionariesInput =
  | TravelFilters
  | Record<string, unknown>
  | null
  | undefined;

const asPlainRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

// Upsert wizard binds dictionary options to `MultiSelectField`, whose selection is
// persisted as `string[]` in `TravelFormData`. Option ids are therefore canonicalized
// to strings here, unlike the strict number-id `normalizeFilterDictionaries` that feeds
// the search/list filters.
const toStringOptions = (value: unknown): TravelFilters['categories'] => {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const rec = asPlainRecord(item);
    if (rec) {
      const id = rec.id ?? rec.value ?? rec.category_id ?? rec.pk ?? index;
      const name =
        rec.name ?? rec.name_ru ?? rec.title_ru ?? rec.title ?? rec.text ?? String(id);
      return { id: String(id), name: String(name) };
    }
    return { id: String(index), name: String(item) };
  });
};

const toCountryOptions = (value: unknown): TravelFilters['countries'] => {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const rec = asPlainRecord(item);
    if (rec) {
      const id = rec.country_id ?? rec.id ?? rec.pk ?? index;
      const titleRu = rec.title_ru ?? rec.name_ru ?? rec.name ?? rec.title ?? String(id);
      return { country_id: String(id), title_ru: String(titleRu) };
    }
    return { country_id: String(index), title_ru: String(item) };
  });
};

const resolveDictionariesSource = (input: unknown): Record<string, unknown> => {
  const root = asPlainRecord(input);
  if (!root) return {};
  const data = asPlainRecord(root.data);
  if (data) {
    const nested = asPlainRecord(data.filters);
    return nested ?? data;
  }
  return root;
};

const pickAlias = (source: Record<string, unknown>, keys: string[]): unknown => {
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
};

/**
 * Normalize the upsert-wizard filter dictionaries into a guaranteed `TravelFilters`
 * (string ids). Accepts wrapped responses and backend alias keys; malformed data
 * degrades to empty lists instead of throwing so the wizard never hard-fails.
 */
export const normalizeUpsertFilterDictionaries = (
  input: UpsertFilterDictionariesInput,
): TravelFilters => {
  const source = resolveDictionariesSource(input);
  return {
    categories: toStringOptions(
      pickAlias(source, ['categories', 'categoriesTravel', 'categories_travel']),
    ),
    transports: toStringOptions(pickAlias(source, ['transports', 'transportsTravel'])),
    complexity: toStringOptions(pickAlias(source, ['complexity', 'complexityTravel'])),
    companions: toStringOptions(pickAlias(source, ['companions', 'companionsTravel'])),
    over_nights_stay: toStringOptions(
      pickAlias(source, ['over_nights_stay', 'overNightsStay', 'overnights']),
    ),
    month: toStringOptions(pickAlias(source, ['month', 'months'])),
    countries: toCountryOptions(source.countries),
  };
};
