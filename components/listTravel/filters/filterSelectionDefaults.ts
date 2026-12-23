import type { FilterState } from '../utils/listTravelTypes';

type FilterSelection = FilterState | Readonly<Record<string, unknown>>;

export function getFilterGroupResetState(selected: unknown, defaults: unknown) {
  const selectedIds = new Set(Array.isArray(selected) ? selected.map(String) : []);
  const defaultIds = new Set(Array.isArray(defaults) ? defaults.map(String) : []);
  const isResettable = selectedIds.size !== defaultIds.size ||
    [...selectedIds].some((id) => !defaultIds.has(id));
  return {
    isResettable,
    count: isResettable ? selectedIds.size || defaultIds.size : 0,
    resetValues: [...defaultIds],
  };
}

const normalizeScalarFilter = (value: unknown) => {
  if (value == null || value === false) return undefined;
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim() || undefined;
  return value;
};

export function getModernFiltersActiveCount(
  selectedFilters: FilterSelection,
  defaultSelectedFilters?: FilterSelection,
) {
  const selected: Record<string, unknown> = { ...selectedFilters };
  const defaults: Record<string, unknown> = { ...defaultSelectedFilters };
  const keys = new Set([...Object.keys(selected), ...Object.keys(defaults)]);
  let count = 0;
  for (const key of keys) {
    if (key === 'radius_origin') continue;
    const value = selected[key];
    const defaultValue = defaults[key];
    if (Array.isArray(value) || Array.isArray(defaultValue)) {
      count += getFilterGroupResetState(value, defaultValue).count;
    } else if (normalizeScalarFilter(value) !== normalizeScalarFilter(defaultValue)) {
      count += 1;
    }
  }
  return count;
}
