import { useCallback, useMemo } from 'react';
import type { PointFilters } from '@/types/userPoints';
import { buildActiveFilterChips, computeHasActiveFilters } from './pointsFiltersMeta';
import { sortPointsByPresetProximity, type PointsPreset } from './pointsListLogic';

type Params = {
  filteredPoints: Record<string, unknown>[];
  presetCandidatePoints: Record<string, unknown>[];
  showingRecommendations: boolean;
  recommendedPointIds: number[];
  activePreset: PointsPreset | null;
  resolveCategoryIdsByNames: (names: string[]) => string[];
  activePresetId: string | null;
  filters: PointFilters;
  searchQuery: string;
  categoryIdToName: Map<string, string>;
  statusLabels: Record<string, string>;
  openRecommendations: (points: Record<string, unknown>[]) => Promise<void>;
};

export const usePointsViewModel = ({
  filteredPoints,
  presetCandidatePoints,
  showingRecommendations,
  recommendedPointIds,
  activePreset,
  resolveCategoryIdsByNames,
  activePresetId,
  filters,
  searchQuery,
  categoryIdToName,
  statusLabels,
  openRecommendations,
}: Params) => {
  const normalizedFilters = useMemo(
    () => ({ ...filters, radiusKm: filters.radiusKm ?? undefined }),
    [filters]
  );

  const visibleFilteredPoints = useMemo(() => {
    if (showingRecommendations && recommendedPointIds.length > 0) {
      const recommended = new Set(recommendedPointIds);
      return filteredPoints.filter((p) => recommended.has(Number(p.id)));
    }

    return sortPointsByPresetProximity(filteredPoints, activePreset, resolveCategoryIdsByNames, presetCandidatePoints);
  }, [activePreset, filteredPoints, presetCandidatePoints, recommendedPointIds, resolveCategoryIdsByNames, showingRecommendations]);

  const hasActiveFilters = useMemo(
    () => computeHasActiveFilters({ activePresetId, filters: normalizedFilters, searchQuery }),
    [activePresetId, normalizedFilters, searchQuery]
  );

  const activeFilterChips = useMemo(
    () =>
      buildActiveFilterChips({
        activePreset,
        categoryIdToName,
        filters: normalizedFilters,
        searchQuery,
        statusLabels,
      }),
    [activePreset, categoryIdToName, normalizedFilters, searchQuery, statusLabels]
  );

  const handleOpenRecommendations = useCallback(
    async () => openRecommendations(filteredPoints),
    [filteredPoints, openRecommendations]
  );

  return {
    visibleFilteredPoints,
    hasActiveFilters,
    activeFilterChips,
    handleOpenRecommendations,
  };
};
