import { useCallback } from 'react';
import type React from 'react';

import type { PointFilters as PointFiltersType } from '@/types/userPoints';
import { PointStatus } from '@/types/userPoints';

type Params = {
  filters: PointFiltersType;
  setFilters: React.Dispatch<React.SetStateAction<PointFiltersType>>;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  handlePresetChange: (presetId: string | null) => void;
};

export const usePointsFilterChipActions = ({
  filters,
  setFilters,
  setSearchQuery,
  handlePresetChange,
}: Params) => {
  // Facets are conditional on the other filters, not an authority for deleting
  // selected IDs. Only explicit user actions change a selected category.
  const handleRemoveFilterChip = useCallback((key: string) => {
    if (key === 'preset') {
      handlePresetChange(null);
      return;
    }

    if (key === 'search') {
      // #3132: запрос живёт только в `searchQuery`; пустое значение применяется сразу.
      setSearchQuery('');
      return;
    }

    if (key === 'radius') {
      setFilters((prev) => ({ ...prev, radiusKm: null, page: 1 }));
      return;
    }

    if (key.startsWith('status-')) {
      const status = key.replace('status-', '') as PointStatus;
      const next = (filters.statuses ?? []).filter((s) => s !== status);
      setFilters((prev) => ({ ...prev, statuses: next, page: 1 }));
      return;
    }

    if (key.startsWith('category-')) {
      const category = key.replace('category-', '');
      const next = (filters.categoryIds ?? []).filter((c) => c !== category);
      setFilters((prev) => ({ ...prev, categoryIds: next, page: 1 }));
      return;
    }

    if (key.startsWith('color-')) {
      const color = key.replace('color-', '');
      const next = (filters.colors ?? []).filter((c) => c !== color);
      setFilters((prev) => ({ ...prev, colors: next, page: 1 }));
    }
  }, [filters.categoryIds, filters.colors, filters.statuses, handlePresetChange, setFilters, setSearchQuery]);

  return { handleRemoveFilterChip };
};
