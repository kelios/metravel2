import { isPhoneLayout } from '@/utils/phoneLayout';
import { Platform } from 'react-native';
import { BREAKPOINTS } from '@/components/listTravel/utils/listTravelConstants';

export interface QuickFilterChip {
  id: string;
  label: string;
  active?: boolean;
}

export function getStickySearchViewportState(params: {
  isLargePhone: boolean;
  isPhone: boolean;
  width: number;
}) {
  // width уже из useResponsive (hydration-safe): SSR и первый клиентский рендер дают 0.
  // Прямое чтение window.innerWidth давало расхождение SSR→клиент и React error #418.
  return {
    isMac:
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad/.test(navigator.platform),
    // Must match usesOverlaySidebar threshold in listTravelBaseModel (BREAKPOINTS.DESKTOP = 1440).
    // On compact web widths the sidebar is hidden, so the filter button must be visible.
    isMobile:
      Platform.OS === 'web'
        ? params.width < BREAKPOINTS.DESKTOP
        : isPhoneLayout(params),
  };
}

export function getStickySearchShortcutLabel(isMac: boolean) {
  return isMac ? '⌘K' : 'Ctrl+K';
}

export function getStickySearchUiState(params: {
  hasActiveFilters: boolean;
  isMobile: boolean;
  isSearchPending?: boolean;
  onClearAll?: () => void;
  resultsCount?: number;
  search: string;
}) {
  const showPendingState = !!params.isSearchPending;
  const showResultsCount =
    params.resultsCount !== undefined &&
    (params.resultsCount > 0 || (Platform.OS === 'web' && params.search.trim().length > 0)) &&
    !params.isMobile &&
    !showPendingState;

  return {
    shouldReserveDesktopClearAllSlot: Platform.OS === 'web' && !params.isMobile && !!params.onClearAll,
    shouldReserveDesktopResultsSlot: Platform.OS === 'web' && !params.isMobile,
    showClearAll:
      !!params.onClearAll && (params.hasActiveFilters || params.search.length > 0) && !params.isMobile,
    showPendingState,
    showResultsCount,
  };
}
