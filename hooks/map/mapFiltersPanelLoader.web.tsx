import { lazy } from 'react';

// The panel already imports this exact context. Both lazy consumers used to
// await the same Promise.all; one entry preserves the same shared settlement.
function importFilterModules() {
  return Promise.resolve(import('@/components/MapPage/FiltersPanel'));
}

let modules: ReturnType<typeof importFilterModules> | undefined;

export const FiltersProviderComponent = lazy(() =>
  (modules ??= importFilterModules()).then((module) => ({ default: module.FiltersProvider }))
);
export const FiltersPanelComponent = lazy(() =>
  (modules ??= importFilterModules())
);
