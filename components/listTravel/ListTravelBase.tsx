import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import { hashKey } from '@tanstack/react-query'
import { useLocalSearchParams, usePathname, useRouter } from 'expo-router'
import { useRoute } from 'expo-router'
import RenderTravelItem from './RenderTravelItem'
import CatalogPresetsPanel, { catalogPresetsPlaceholder } from './planning/CatalogPresetsPanel'
import CatalogComparisonPanel, { catalogComparisonPlaceholder } from './planning/CatalogComparisonPanel'
import { useCatalogComparison } from './planning/useCatalogComparison'
import { canCompareTravel, resolveCatalogPlanning, type CatalogPreset } from './planning/catalogPlanning'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope, subscribeNoCatalogMatchScope } from '@/utils/catalogMatchScope'
import ListTravelRelaxationNotice from './parts/ListTravelTopContent'
import ListTravelExportControls from './ListTravelExportControls'
import QuickFilterChips from './QuickFilterChips'
import CatalogEntryLinks from './CatalogEntryLinks'
import CatalogControlsRow from './CatalogControlsRow'
import { CardDistanceOriginNamedContext, CatalogRadiusCardOriginContext } from './cardDistanceOriginNamedContext'
import { useBelarusCatalogChrome } from './belarusCatalogChrome'
import ListTravelLayout from './parts/ListTravelLayout'
import { useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useAuth } from '@/context/AuthContext'
import StaleContentBanner from '@/components/ui/StaleContentBanner'
import { resolveListFeedbackSlots } from '@/components/travel/TravelModerationFeedback'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useSettledSiteSearch, useSecondarySearchReady } from './hooks/useSettledSiteSearch'
import { markSsgFirstScreenReady, useHydrationReady } from '@/hooks/useHydrationReady'
import type { Travel } from '@/types/types'
import { omitTravelSortQueryParams } from '@/api/travelQueryShared'
import { BELARUS_ID, SEARCH_DEBOUNCE } from './utils/listTravelConstants'
import { useListTravelFilters } from './hooks/useListTravelFilters'
import { useListTravelData } from './hooks/useListTravelData'
import { resolveFacetGate, useCatalogFacets, useListTravelFilterOptions, useListTravelFacets } from './hooks/useListTravelFilterData'
import { useListTravelDelete } from './hooks/useListTravelDelete'
import { useListTravelExport } from './hooks/useListTravelExport'
import { useListTravelInitialFilter } from './hooks/useListTravelInitialFilter'
import { buildTravelFilterGroups, catalogFacetVisibility } from './utils/filterGroups'
import { getDogSearchSuggestion } from './utils/dogSearchSuggestion'
import {
  attachActiveConditionActions,
  createActiveConditionSelector,
  getVisibleActiveConditionChips,
  buildEmptyStateMessage,
  buildSearchAnalyticsFilters,
  summarizeFilterValues,
} from './ListTravelBase.helpers'
import type { ActiveConditionChip } from './ListTravelBase.helpers'
import { useRecommendationsVisibility } from './hooks/useRecommendationsVisibility'
import { createListTravelBaseStyles } from './ListTravelBase.styles'
import { useListViewStore } from '@/stores/listViewStore'
import { useCatalogSort } from './hooks/useCatalogSort'
import { useTravelCardDistanceOrigin } from './useTravelCardDistanceOrigin'
import type { ListStatusMode } from './ListCatalogToolbar'
import { getModernFiltersActiveCount } from './filters/filterSelectionDefaults'
import {
  applyListDensity,
  buildCardsGridDynamicStyle,
  buildListTravelSearchPendingState,
  hasListTravelLeftCleanCatalog,
  getCatalogCardMediaLoading,
  getSearchCardImageHeight,
  getSearchCardWidth,
  shouldSidebarIncludeSort,
} from './listTravelBaseModel'
import { useListTravelViewportState } from './hooks/useListTravelViewportState'
import { useSearchAlsoFound } from './hooks/useSearchAlsoFound'
import { useTravelCatalogSearchAnalytics } from './useTravelCatalogSearchAnalytics'
import ListTravelOwnUserGate, {
  getListTravelOwnUserGateMode,
} from './parts/ListTravelOwnUserGate'
import type { ListTravelBaseProps } from './ListTravelBase.types'
import AiSearchPanel from '@/components/aiPicks/AiSearchPanel';
import { isAiPicksEnabled } from '@/utils/aiPicksConfig';
import { translate as i18nT } from '@/i18n';
import { useLocaleRevision } from '@/i18n/useLocaleRevision';
import { countryDisplayName } from '@/utils/countryDisplayName';
import { useUntouchedSearchCatalogPage } from './searchCatalogPageContext';
import { DepartureOriginChoiceContext } from './departureOriginChoiceContext';
import { TravelByDepartureOrigin } from './TravelByDepartureOrigin';
import { DISTANCE_SORT_ID, clearRememberedCatalogSort, readRememberedCatalogSort, rememberCatalogSort } from './utils/catalogSort';
import { applyCatalogStateToSearchParams, isCatalogUrlSyncPath, type CatalogUrlState } from './utils/catalogUrlQuery';
import { useDepartureOrigin, useDepartureOriginUrlSync } from '@/hooks/useDepartureOrigin';
import { useDepartureOriginStore } from '@/stores/departureOriginStore';
import { normalizeCatalogRadiusCity } from '@/utils/catalogCityRadius';
import { readDepartureOriginFromParams } from '@/utils/departureOrigin';
import { buildCatalogResultsReturnPath } from '@/utils/catalogResultsReturn';

const inactiveSearchEntry = { value: '', applyImmediately: false };

// The same canonical writer defines the complete route receipt, including
// filter aliases/normalization and the committed search, not just its text.
function catalogUrlStateSignature(state: CatalogUrlState): string {
  const params = new URLSearchParams();
  applyCatalogStateToSearchParams(params, state);
  params.sort();
  return params.toString();
}

const isSearchPathname = (value: string | null | undefined): boolean =>
  /(^|\/)search\/?$/.test(String(value ?? ''));


function ListTravelBase({ catalogIntro, enabled = true, initialViewportWidth, primaryAction }: ListTravelBaseProps = {}) {
    const colors = useThemedColors();
    const hydrationReady = useHydrationReady();
    const route = useRoute();
    const pathname = usePathname();
    const router = useRouter();
    const locale = useLocaleRevision();

    const { user_id, normalizedSearchParam, initialFilter, urlSortParam } = useListTravelInitialFilter();
    const routeOriginParams = useLocalSearchParams<{
      from?: string | string[];
      from_lat?: string | string[];
      from_lng?: string | string[];
      from__lat?: string | string[];
      from__lng?: string | string[];
    }>();
    const routeOrigin = useMemo(
      () => readDepartureOriginFromParams({
        from: routeOriginParams.from,
        from_lat: routeOriginParams.from_lat,
        from_lng: routeOriginParams.from_lng,
        from__lat: routeOriginParams.from__lat,
        from__lng: routeOriginParams.from__lng,
      }),
      [routeOriginParams.from, routeOriginParams.from_lat, routeOriginParams.from_lng, routeOriginParams.from__lat, routeOriginParams.from__lng],
    );
    // До гидратации город берём из адреса запроса, чтобы href карточки совпал
    // с сервером. После неё источник — выбранный город, а не геопозиция.
    const selectedDeparture = useDepartureOrigin();
    // Web already syncs the URL through useDepartureOriginUrlSync. Native
    // deep links explicitly carrying a bound city limit use the same choice.
    useEffect(() => {
      if (Platform.OS === 'web' || !isSearchPathname(pathname) || !initialFilter?.max_distance_km) return;
      const city = normalizeCatalogRadiusCity(initialFilter.radius_origin);
      if (city) useDepartureOriginStore.getState().setOrigin(city);
    }, [pathname, initialFilter]);
    const useSharedWebFilters = Platform.OS === 'web' && (pathname === '/search' || pathname === '/travelsby');
    const { viewportState, width } = useListTravelViewportState(initialViewportWidth, useSharedWebFilters);

    const isMeTravel = (route as any).name === "metravel" || pathname?.includes('/metravel');
    const isTravelBy = (route as any).name === "travelsby";
    const belarusCatalogChrome = useBelarusCatalogChrome(Platform.OS === 'web' && isTravelBy);
    const isExport = (route as any).name === "export" || pathname?.includes('/export');
    // #2903: «Ближе ко мне» — только публичный каталог; точка — та же, от которой
    // карточки пишут «N км»: выбранный город отправления, иначе позиция с уже
    // выданным доступом (#3567). Без точки сервер сортирует сам, клиент её не придумывает.
    const isPublicCatalog = !isMeTravel && !isExport && !user_id;
    const cardDistanceOrigin = useTravelCardDistanceOrigin();
    const distanceOrigin = isPublicCatalog ? cardDistanceOrigin : null;

    // На планшетах в портретной ориентации ведем себя как на мобильном: скрываем сайдбар и даем больше ширины сетке
    const isMobileDevice = viewportState.isMobileDevice;
    const usesOverlaySidebar = viewportState.usesOverlaySidebar;
    const sidebarWidth = viewportState.sidebarWidth;
    const dockPadding = useScrollBottomPadding(DESIGN_TOKENS.spacing.xl);
    const styles = useMemo(
      () => createListTravelBaseStyles(colors, sidebarWidth, dockPadding),
      [colors, dockPadding, sidebarWidth],
    );
    const gapSize = viewportState.gapSize;

    const cardsGridDynamicStyle = useMemo(
      () => buildCardsGridDynamicStyle(styles.cardsGrid, gapSize),
      [gapSize, styles.cardsGrid]
    );

    const contentPadding = viewportState.contentPadding;

    // VIEW-DENSITY: client-side persisted density toggle (comfortable | compact).
    const density = useListViewStore((s) => s.density);
    const setDensity = useListViewStore((s) => s.setDensity);

    const baseSearchCardImageHeight = useMemo(
      () => getSearchCardImageHeight(viewportState.effectiveWidth),
      [viewportState.effectiveWidth]
    );

    const densityLayout = useMemo(
      () =>
        applyListDensity(
          {
            gridColumns: viewportState.gridColumns,
            isCardsSingleColumn: viewportState.isCardsSingleColumn,
            imageHeight: baseSearchCardImageHeight,
          },
          density
        ),
      [baseSearchCardImageHeight, density, viewportState.gridColumns, viewportState.isCardsSingleColumn]
    );

    // Cards layout rule: on mobile widths we render a single column unless the
    // user opts into the compact (multi-column) density.
    const isCardsSingleColumn = densityLayout.isCardsSingleColumn;
    const gridColumns = densityLayout.gridColumns;

    const {
        isRecommendationsVisible,
        setIsRecommendationsVisible: handleRecommendationsVisibilityChange,
    } = useRecommendationsVisibility();

    /* Auth flags: используем AuthContext, который уже учитывает наличие токена */
    const { userId, isSuperuser: isSuper, isAuthenticated, authReady } = useAuth((auth) => ({
      userId: auth.userId,
      isSuperuser: auth.isSuperuser,
      isAuthenticated: auth.isAuthenticated,
      authReady: auth.authReady,
    }));

    const isSiteSearch = !isExport && !isMeTravel && !isTravelBy && !user_id && isSearchPathname(pathname);
    const planningSession = useSyncExternalStore(isSiteSearch ? subscribeCatalogMatchScope : subscribeNoCatalogMatchScope,
      isSiteSearch ? getCatalogMatchScopeKey : getNoCatalogMatchScope, getNoCatalogMatchScope);
    /* Top-bar state */
    const routeSignature = hashKey([normalizedSearchParam, initialFilter]);
    const [searchEntry, setSearchEntry] = useState({
      value: normalizedSearchParam, applyImmediately: false, appliedRoute: routeSignature,
      appliedSearchParam: normalizedSearchParam,
    });
    const ownedUrlWrite = useRef<{ href: string; expectedSignature: string; sourceRoute: string } | null>(null);
    const observedHref = isSiteSearch && Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : null;
    const observedReceipt = ownedUrlWrite.current;
    const incomingSignature = isSiteSearch
      ? catalogUrlStateSignature({ filter: initialFilter ?? {}, search: normalizedSearchParam }) : '';
    const ownUrlEcho = observedHref !== null && observedReceipt !== null &&
      observedReceipt.href === observedHref && observedReceipt.expectedSignature === incomingSignature &&
      observedReceipt.sourceRoute !== routeSignature;
    useEffect(() => {
      if (!isSiteSearch || Platform.OS !== 'web' || typeof window === 'undefined') return;
      const retire = () => { ownedUrlWrite.current = null; };
      window.addEventListener('popstate', retire);
      return () => { window.removeEventListener('popstate', retire); retire(); };
    }, [isSiteSearch]);
    const search = searchEntry.value;
    const setSearch = useCallback((next: string | ((previous: string) => string)) => {
      setSearchEntry((previous) => {
        const value = typeof next === 'function' ? next(previous.value) : next;
        return previous.value === value ? previous : { ...previous, value, applyImmediately: isSiteSearch && !value.trim() };
      });
    }, [isSiteSearch]);
    const legacyDebSearch = useDebouncedValue(
      isSiteSearch ? inactiveSearchEntry : searchEntry,
      isMobileDevice ? SEARCH_DEBOUNCE.MOBILE : SEARCH_DEBOUNCE.DESKTOP,
      (entry) => entry.applyImmediately,
    ).value;
    const siteSearch = useSettledSiteSearch(isSiteSearch ? searchEntry : inactiveSearchEntry);
    const debSearch = isSiteSearch ? siteSearch.query : legacyDebSearch;
    const submitSearch = useCallback((value: string) => {
      if (isSiteSearch) setSearchEntry(previous => ({ ...previous, value, applyImmediately: true }));
      else setSearch(value);
    }, [isSiteSearch, setSearch]);

    // A changed external route is acknowledged together with its actual local
    // search entry. A self-written URL echo must not replace a newer draft.
    useEffect(() => {
      setSearchEntry(previous => {
        if (previous.appliedRoute === routeSignature) return previous;
        const acknowledged = { ...previous, appliedRoute: routeSignature, appliedSearchParam: normalizedSearchParam };
        if (ownUrlEcho || (!isSiteSearch && previous.appliedSearchParam === normalizedSearchParam)) return acknowledged;
        return { ...acknowledged, value: normalizedSearchParam, applyImmediately: isSiteSearch };
      });
    }, [routeSignature, normalizedSearchParam, isSiteSearch, ownUrlEcho]);

    const lastEndReachedAtRef = useRef<number>(0);

    /* UI / dialogs */
    const [showFilters, setShowFilters] = useState(false);
    const flatListRef = useRef<any>(null);

    // Deep links from the home page (e.g. ?categoryTravelAddress=84) arrive with active
    // filters but the option labels are needed to render readable active-filter chips. On
    // overlay layouts the options query is otherwise deferred until the filter sheet opens,
    // which would leave chips unresolved — so fetch eagerly whenever a deep link is active.
    const hasInitialFilter = !!initialFilter;
    const shouldFetchFilterOptions = useMemo(() => {
      // #3576: быстрые чипы публичного каталога видны сразу и берут набор из справочника.
      return enabled && (!usesOverlaySidebar || showFilters || hasInitialFilter || isPublicCatalog);
    }, [enabled, usesOverlaySidebar, showFilters, hasInitialFilter, isPublicCatalog]);

    /* Filters options - оптимизированный запрос с кэшированием */
    const {
      options,
      filterOptionsLoading,
      hasFilterOptionsError,
      refetchFilterOptions,
    } = useListTravelFilterOptions(shouldFetchFilterOptions, isPublicCatalog && (isSiteSearch || isTravelBy));

    const {
        filter,
        queryParams,
        hasNamedCategoryFilters,
        initialFilterApplied,
        resetFilters,
        applyFilter,
        onSelect,
    } = useListTravelFilters({
        options,
        isMeTravel,
        isSuperuser: isSuper && isAuthenticated && authReady,
        isExport,
        isTravelBy,
        userId,
        user_id,
        initialFilter,
        distanceOrigin,
        radiusEnabled: isPublicCatalog && isSearchPathname(pathname),
        selectedRadiusCity: selectedDeparture,
        acknowledgeInitialFilter: ownUrlEcho,
    });
    const routePending = isSiteSearch && !ownUrlEcho &&
      (searchEntry.appliedRoute !== routeSignature || !initialFilterApplied);
    // A receipt belongs to one observed browser URL transition. Retire on
    // external href departure, even push/link navigation without popstate;
    // consume only after the actual text AND filter acknowledge the echo.
    useEffect(() => {
      if (!observedReceipt || ownedUrlWrite.current !== observedReceipt) return;
      if (observedHref !== observedReceipt.href ||
        (ownUrlEcho && searchEntry.appliedRoute === routeSignature && initialFilterApplied)) {
        ownedUrlWrite.current = null;
      }
    }, [observedHref, observedReceipt, ownUrlEcho, searchEntry.appliedRoute, routeSignature, initialFilterApplied]);

    const boundRadiusCardOrigin = useMemo(() => {
      const city = isPublicCatalog && isSearchPathname(pathname) && filter.max_distance_km
        ? normalizeCatalogRadiusCity(filter.radius_origin) : null;
      return city ? { ...city, kind: 'city' as const } : null;
    }, [isPublicCatalog, pathname, filter.max_distance_km, filter.radius_origin]);

    const numberedCatalogPage = useUntouchedSearchCatalogPage(hasListTravelLeftCleanCatalog(filter, isSiteSearch ? debSearch : search));
    const boundedCatalog = Platform.OS === 'web' && (viewportState.isCardsSingleColumn || hydrationReady) &&
      isPublicCatalog && (isTravelBy || isSearchPathname(pathname)); // #5531: на ПК серверный HTML сохраняет подвал.
    const resultsReturnPath = useMemo(
      () => buildCatalogResultsReturnPath({
        pathname,
        numberedCatalogPage,
        state: { filter, search: debSearch },
        origin: hydrationReady ? selectedDeparture : routeOrigin,
      }),
      [debSearch, filter, hydrationReady, numberedCatalogPage, pathname, routeOrigin, selectedDeparture],
    );

    // #3567: город отправления живёт рядом с фильтрами. Сохранённый город не
    // превращает чистый numbered URL в фильтр; явный выбор сам снимает этот режим.
    useDepartureOriginUrlSync(enabled && numberedCatalogPage === undefined && isCatalogUrlSyncPath(pathname));

    // #3569: адрес — зеркало условий каталога: сброс и смена фильтров стирают
    // и переписывают в query всё, что из него читает `useListTravelInitialFilter`.
    useEffect(() => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return;
      if (!isCatalogUrlSyncPath(pathname) || routePending) return;

      const url = new URL(window.location.href);
      const changed = applyCatalogStateToSearchParams(url.searchParams, { filter, search: debSearch });
      if (!changed) return;

      const nextPath = `${url.pathname}${url.search}${url.hash}`;
      if (isSiteSearch) ownedUrlWrite.current = { href: url.href,
        expectedSignature: catalogUrlStateSignature({ filter, search: debSearch }), sourceRoute: routeSignature };
      window.history.replaceState(window.history.state, '', nextPath);
    }, [debSearch, filter, pathname, routePending, isSiteSearch, routeSignature]);

    const listQueryParams = useMemo(() => isPublicCatalog && isSearchPathname(pathname) && debSearch.trim()
      ? { ...queryParams, include_match_reason: 1 } : queryParams, [queryParams, isPublicCatalog, pathname, debSearch]);

    const isWaitingForNamedFilters = hasNamedCategoryFilters && filterOptionsLoading;
    const isQueryEnabled = enabled && !routePending && !isWaitingForNamedFilters &&
      (isMeTravel || isExport ? !!userId : true);

    // Если для страницы требуется конкретный пользователь ("Мои путешествия" или экспорт),
    // то до загрузки userId блокируем основной запрос.
    const isUserIdLoading = (isMeTravel || isExport) && !userId;
    
    const {
        data: travels,
        total,
        relaxation,
        isFetching,
        isError: isCatalogError,
        isLoading: isCatalogQueryLoading,
        status: catalogStatus,
        hasMore,
        loadedPageCount,
        paginationIdentity,
        nextPageFailed,
        isInitialLoading: isCatalogLoading,
        isNextPageLoading,
        isEmpty,
        staleContentMeta,
        refetch,
        handleEndReached,
    } = useListTravelData({
        queryParams: listQueryParams,
        search: debSearch,
        isQueryEnabled,
        relaxCatalog: isPublicCatalog,
        numberedCatalogPage,
        continueFirstCatalogPage: boundedCatalog && viewportState.isCardsSingleColumn,
    });
    const facetParams = useMemo(() => omitTravelSortQueryParams(queryParams), [queryParams]);
    const articleSettled = isQueryEnabled && siteSearch.current &&
      isCatalogQueryLoading === false && isCatalogLoading === false && (catalogStatus === 'success' || catalogStatus === 'error') && isFetching === false;
    const facetReady = useSecondarySearchReady(hashKey([userId, planningSession, debSearch, facetParams]), articleSettled);
    const extrasReady = useSecondarySearchReady(hashKey([userId, planningSession, debSearch]), articleSettled);
    const { facetCounts, facetCountsPending, facetCountsSettled, childrenTotal } = useCatalogFacets({
      presets: options?.quick_filters,
      countReady: !routePending && facetReady && search.trim() === debSearch.trim(),
      ...resolveFacetGate({ needed: shouldFetchFilterOptions, isSiteSearch, routePending, search: debSearch, articleReady: facetReady, tooShort: siteSearch.short }),
      search: debSearch,
      queryParams: facetParams,
    });
    // Preserve loaded results on a failed continuation, with explicit same-page retry.
    const isError = !(isSiteSearch && siteSearch.short) && isCatalogError && !(boundedCatalog && nextPageFailed && travels.length > 0);
    const isInitialLoading = isCatalogLoading || isWaitingForNamedFilters;

    /* Delete flow (state + race-guarded mutation + native confirm) lives in the hook. */
    const {
      deleteId,
      deleteError,
      requestDelete: handleDeletePress,
      confirmDelete,
      cancelDelete,
    } = useListTravelDelete();

    const exportState = useListTravelExport(travels, { ownerName: userId });
    const {
      toggleSelect,
      toggleSelectAll,
      clearSelection,
      moveSelected,
      moveSelectedTo,
      isSelected,
      hasSelection,
      selectionCount,
      baseSettings,
      lastSettings,
      settingsSummary,
      setLastSettings,
    } = exportState;

    // Search cards should read closer to square on desktop, so we give the media more vertical room.
    // Keep mobile/tablet geometry tighter to avoid overgrowing the feed.
    // Use effectiveWidth (content area after sidebar) for correct sizing.
    const effectiveWidth = viewportState.effectiveWidth;
    const searchCardImageHeight = densityLayout.imageHeight;

    const searchCardWidth = useMemo(
      () => getSearchCardWidth({ effectiveWidth, gapSize, gridColumns, contentPadding }),
      [effectiveWidth, gapSize, gridColumns, contentPadding]
    );


    /* Loading helpers */
    const [yearResetRevision, setYearResetRevision] = useState(0);
    const resetCatalogFilters = useCallback(() => {
      resetFilters();
      setYearResetRevision((previous) => previous + 1);
    }, [resetFilters]);
    const handleClearAll = useCallback(() => {
      setSearch('');
      resetCatalogFilters();
    }, [resetCatalogFilters, setSearch]);

    const handleCloseFilters = useCallback(() => setShowFilters(false), []);
    const handleOpenFilters = useCallback(() => setShowFilters(true), []);

    // #2903: переключатель в шапке, память сессии и `search_sort_change`.
    const { handleFilterSelect, handleSortChange, sortOptions, sortValue } = useCatalogSort({
      enabled: isPublicCatalog,
      hydrationReady,
      urlSort: urlSortParam,
      search: normalizedSearchParam,
      entry: initialFilter,
      sortings: options?.sortings,
      sortValue: filter.sort,
      onSelect,
      distanceOrigin,
    });

    const travelStatusMode = useMemo<ListStatusMode>(() => {
      if (filter.draftsOnly === true) return 'drafts';
      if (filter.publishedOnly === true) return 'published';
      return 'all';
    }, [filter.draftsOnly, filter.publishedOnly]);

    const handleTravelStatusModeChange = useCallback(
      (mode: ListStatusMode) => {
        if (!isMeTravel) return;
        if (mode === 'drafts') {
          onSelect('draftsOnly', true);
          return;
        }
        if (mode === 'published') {
          onSelect('publishedOnly', true);
          return;
        }
        onSelect('draftsOnly', undefined);
        onSelect('publishedOnly', undefined);
        onSelect('allAuthorsUnpublishedOnly', undefined);
      },
      [isMeTravel, onSelect],
    );

    const selectActiveConditions = useMemo(createActiveConditionSelector, []);
    const activeConditionDescriptors = useMemo(
      () => selectActiveConditions({ debSearch, filter, options, locale }),
      [selectActiveConditions, debSearch, filter, options, locale],
    );
    const activeConditionChips = useMemo<ActiveConditionChip[]>(
      () => attachActiveConditionActions(activeConditionDescriptors, handleFilterSelect, setSearch),
      [activeConditionDescriptors, handleFilterSelect, setSearch],
    );

    const sidebarContainerStyle = useMemo(
      () => usesOverlaySidebar ? [styles.sidebar, styles.sidebarMobile] : styles.sidebar,
      [usesOverlaySidebar, styles.sidebar, styles.sidebarMobile]
    );

    const rightColumnContainerStyle = useMemo(
      () => [
        styles.rightColumn,
        isMobileDevice && styles.rightColumnMobile,
        belarusCatalogChrome === 'shortDesktop' && styles.rightColumnShortDesktop,
      ],
      [belarusCatalogChrome, isMobileDevice, styles.rightColumn, styles.rightColumnMobile, styles.rightColumnShortDesktop]
    );

    const searchHeaderStyle = useMemo(
      () => [styles.searchHeader, { paddingHorizontal: contentPadding }],
      [contentPadding, styles.searchHeader]
    );

    const cardsContainerStyle = useMemo(
      () => isMobileDevice ? [styles.cardsContainer, styles.cardsContainerMobile] : styles.cardsContainer,
      [isMobileDevice, styles.cardsContainer, styles.cardsContainerMobile]
    );
    
    const { isSearchPending, showEmptyState: settledEmptyState } = buildListTravelSearchPendingState({
      isInitialLoading,
      isUserIdLoading,
      isNextPageLoading,
      search: isSiteSearch && siteSearch.short ? debSearch : search,
      debSearch,
      isFetching,
      isEmpty,
    });

    const showEmptyState = settledEmptyState && !(isSiteSearch && siteSearch.short);
    const activeFiltersCount = useMemo(() => getModernFiltersActiveCount(filter), [filter]);

    const planningOwner = userId ?? null;
    const { planningEnabled, presetsPending, compareEnabled, comparePending } = resolveCatalogPlanning({
      available: enabled && isSiteSearch, sessionSettled: hydrationReady && authReady, filter, hasNamedCategoryFilters,
      sessionReady: planningSession !== null && isAuthenticated === Boolean(planningOwner), resultsUsable: !staleContentMeta && !isError, resultsLoading: isInitialLoading });
    const comparison = useCatalogComparison(`${planningSession}:${JSON.stringify(paginationIdentity)}`, compareEnabled, planningOwner, travels, planningSession);
    const applyCatalogPreset = useCallback((preset: CatalogPreset) => {
      rememberCatalogSort(preset.filters.sort ?? '');
      applyFilter(preset.filters);
      setSearchEntry(previous => ({ ...previous, value: preset.search, applyImmediately: true }));
      setYearResetRevision(previous => previous + 1);
    }, [applyFilter]);

    const dogSuggestion = Platform.OS === 'web' && enabled && isSiteSearch && showEmptyState && !isError &&
      !staleContentMeta && !hasFilterOptionsError
      ? getDogSearchSuggestion(debSearch, filter, options?.quick_filters)
      : null;

    const { confirmedTotal: dogSuggestionResults } = useListTravelFacets({
      enabled: !!dogSuggestion,
      probeOnly: true,
      search: dogSuggestion?.city ?? '',
      queryParams: dogSuggestion
        ? { ...omitTravelSortQueryParams(queryParams), companions: dogSuggestion.companions }
        : {},
    });
    const suggestionCity = dogSuggestion?.city;
    const suggestionCompanions = dogSuggestion?.companions;
    const suggestionActionLabel = dogSuggestionResults && suggestionCity && suggestionCompanions
      ? i18nT('travel:components.listTravel.ListTravelBaseHelpers.tryPlaceWithFilter', {
          city: suggestionCity,
          filter: dogSuggestion?.label,
        })
      : '';

    const baseEmptyStateMessage = useMemo(() => {
      return buildEmptyStateMessage({
        showEmptyState,
        filter,
        options,
        debSearch,
        isMeTravel,
        // #2895: пустой поиск по сайту не тупик — под сообщением популярные маршруты.
        showPopularFallback: isSiteSearch,
        onCreateTravel: () => router.push('/travel/new'),
      });
    // Options change by group. The message also reads the active locale through translate().
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showEmptyState, filter, options?.countries, options?.categories, options?.transports, options?.categoryTravelAddress, debSearch, isMeTravel, isSiteSearch, router, locale]);

    const getEmptyStateMessage = baseEmptyStateMessage?.variant === 'search' &&
      dogSuggestionResults && suggestionCity && suggestionCompanions
      ? {
          ...baseEmptyStateMessage,
          secondaryAction: {
            label: suggestionActionLabel,
            onPress: () => {
              // Commit the suggested query and filter together, without a debounced request for the old text.
              setSearchEntry(previous => ({ ...previous, value: suggestionCity, applyImmediately: true }));
              handleFilterSelect('companions', suggestionCompanions);
            },
          },
        }
      : baseEmptyStateMessage;

    const filterGroups = useMemo(
      () => buildTravelFilterGroups({
        options,
        facetCounts,
        facetCountsPending,
        facetCountsCurrent: facetCountsSettled && search.trim() === debSearch.trim(),
        selectedFilters: filter,
        ...catalogFacetVisibility({ isPublicCatalog, isSiteSearch, isTravelBy }),
        radiusCity: isSiteSearch && isPublicCatalog ? normalizeCatalogRadiusCity(filter.radius_origin ?? selectedDeparture) : null,
        includeSort: shouldSidebarIncludeSort({ usesOverlaySidebar, isExport }),
        includeProximitySort: isPublicCatalog,
        hideCountries: isTravelBy,
        searchableCountries: Platform.OS === 'web' && isSiteSearch,
        countryLabel: (country) => countryDisplayName(country, locale),
      }),
      [options, filter, isTravelBy, facetCounts, facetCountsPending, facetCountsSettled, search, debSearch, usesOverlaySidebar, isExport, isPublicCatalog, isSiteSearch, locale, selectedDeparture]
    );

    const relaxedStage = relaxation && relaxation.stage !== 'strict' && relaxation.stage !== 'none'
      ? relaxation.stage
      : undefined;
    const hasDisplayedItems = travels.length > 0;
    const strictResultCount = relaxedStage && hasDisplayedItems && relaxation ? relaxation.strictCount : total;
    const isWebSiteSearch = Platform.OS === 'web' && isSiteSearch;
    const areSearchResultsPending = isWebSiteSearch && !isError && (isInitialLoading || isSearchPending);
    const visibleResultCount = isWebSiteSearch &&
      (areSearchResultsPending || (!hasDisplayedItems && !showEmptyState))
      ? undefined
      : strictResultCount;
    // The hub always requests Belarus, even when its URL contains another country.
    const catalogCountryName = isTravelBy ? i18nT('navigationStatic:constants.headerNavigation.belarus_df5087c4') : undefined;
    const relaxationNotice = useMemo(() => {
      if (!relaxedStage || !relaxation || !hasDisplayedItems) return null;

      const { removedFilterKeys, strictCount } = relaxation;
      const removeMonth = removedFilterKeys.includes('month') && filter.month?.length
        ? () => handleFilterSelect('month', undefined)
        : undefined;
      const removedMonthLabel = removeMonth && removedFilterKeys.length === 1
        ? summarizeFilterValues('', filter.month, options?.month, { includeTitle: false }) ?? undefined
        : undefined;
      const removedFilterLabels = removedFilterKeys.flatMap((key) => {
        if (key === 'countries' && catalogCountryName) return [catalogCountryName];
        const chipLabels = activeConditionChips.filter((chip) => (chip.filterKey ?? chip.key) === key)
          .map((chip) => chip.label);
        const label = (chipLabels.length ? chipLabels.join(', ') : undefined)
          ?? filterGroups.find((group) => group.key === key)?.title
          ?? (key === 'countries' ? i18nT('travel:components.listTravel.utils.filterGroups.strany_a1b4317d') : undefined);
        return label ? [label] : [];
      });
      return (
        <ListTravelRelaxationNotice
          stage={relaxedStage}
          strictCount={strictCount}
          alternativesCount={total}
          removedFilterLabels={removedFilterLabels.length === removedFilterKeys.length ? removedFilterLabels : []}
          removedMonthLabel={removedMonthLabel}
          onRemoveMonth={removeMonth}
          onClearAll={handleClearAll}
          styles={styles}
        />
      );
    }, [activeConditionChips, catalogCountryName, filter.month, filterGroups, handleClearAll, handleFilterSelect, hasDisplayedItems, options?.month, relaxation, relaxedStage, styles, total]);

    const authorFeedbackSlots = useMemo(
      () => (isMeTravel ? resolveListFeedbackSlots(travels) : undefined),
      [isMeTravel, travels]
    );

    const firstScreenReady =
      !isInitialLoading &&
      (hasDisplayedItems || showEmptyState || isError);

    const searchAnalyticsFilters = useMemo(
      () => (isSiteSearch ? buildSearchAnalyticsFilters(queryParams, filter) : null),
      [isSiteSearch, queryParams, filter],
    );
    const trackSearchResultOpen = useTravelCatalogSearchAnalytics({
      enabled: isSiteSearch && enabled,
      query: debSearch,
      filtersKey: searchAnalyticsFilters?.filtersKey ?? '',
      hasFilters: searchAnalyticsFilters?.hasFilters ?? false,
      settled: firstScreenReady && !isSearchPending,
      isZeroResults: showEmptyState,
      isError,
      resultsCount: total,
      relaxedFilters: Boolean(relaxedStage && hasDisplayedItems),
    });

    const renderTravelListItem = useCallback(
      (travel: Travel, index: number, hasUserScrolled = false) => {
        const mediaLoading = getCatalogCardMediaLoading(index, gridColumns, hasUserScrolled)

        return (
          <RenderTravelItem
            item={travel}
            index={index}
            isMobile={isMobileDevice}
            isSuperuser={isSuper}
            currentUserId={userId != null ? String(userId) : null}
            isMetravel={isMeTravel}
            authorFeedbackSlots={authorFeedbackSlots}
            onDeletePress={handleDeletePress}
            onOpenTravel={isSiteSearch && debSearch.trim() ? trackSearchResultOpen : undefined}
            // Грузим весь начальный первый ряд eager/high-priority (а не только
            // index 0). После первого скролла все ремоунты переходят на lazy/low.
            isFirst={mediaLoading === 'eager'}
            mediaLoading={mediaLoading}
            selectable={isExport || (comparison.mode && canCompareTravel(travel))}
            isSelected={isExport ? isSelected(travel.id) : comparison.ids.includes(travel.id)}
            onToggle={isExport ? () => toggleSelect(travel) : comparison.mode && canCompareTravel(travel) ? () => comparison.toggle(travel) : undefined}
            cardWidth={searchCardWidth}
            imageHeight={searchCardImageHeight}
            viewportWidth={width}
            gridColumns={gridColumns}
            resultsReturnPath={resultsReturnPath}
            showAuthoredLocale={isSiteSearch}
          />
        )
      },
      [
        authorFeedbackSlots,
        comparison,
        resultsReturnPath,
        debSearch,
        handleDeletePress,
        isSiteSearch,
        trackSearchResultOpen,
        isExport,
        isSelected,
        isMeTravel,
        isMobileDevice,
        isSuper,
        gridColumns,
        searchCardWidth,
        searchCardImageHeight,
        toggleSelect,
        userId,
        width,
      ]
    );

    // #1406: SSG-шелл каталога снимается по готовности ДАННЫХ, а не кода
    // приложения (`app-hydrated` приходит на ~1 с раньше первых карточек, и
    // пользователь смотрел на голый SearchPageSkeleton). Терминальное состояние
    // первого экрана — реальные карточки, честное «пусто» или ошибка; только в
    // этот момент маршрут сообщает removal-скрипту о готовности. Контракт
    // markSsgFirstScreenReady требует от маршрута, ждущего данных, именно
    // такой предикат. Атрибут, выставленный однажды, при смене фильтров не
    // снимается: шелл одноразовый, а повторное «не готово» относится уже не к
    // первому экрану.
    const firstScreenCleanupRef = useRef<(() => void) | null>(null);
    useEffect(() => {
        if (!firstScreenReady || firstScreenCleanupRef.current) return;
        firstScreenCleanupRef.current = markSsgFirstScreenReady();
    }, [firstScreenReady]);
    useEffect(() => () => { firstScreenCleanupRef.current?.(); }, []);

    useEffect(() => {
        lastEndReachedAtRef.current = 0;
    }, [debSearch, queryParams, relaxedStage]);

    const handleListEndReached = useCallback(() => {
        if (!hasDisplayedItems) return;

        const now = Date.now();
        // Простая защита от слишком частых вызовов onEndReached на web/мобильных
        if (now - lastEndReachedAtRef.current < 800) {
            return;
        }
        lastEndReachedAtRef.current = now;

        handleEndReached();
    }, [handleEndReached, hasDisplayedItems]);

    // #2459: строка смыслового подбора только на /search (не «мои», не экспорт) и под флагом.
    const showAiSearchPanel = isAiPicksEnabled() && isSiteSearch;
    const compactSiteSearch = isSiteSearch && viewportState.isCardsSingleColumn;
    const visibleConditionChips = useMemo(() => getVisibleActiveConditionChips(activeConditionChips, {
      isSiteSearch, isWeb: Platform.OS === 'web', compact: compactSiteSearch, showEmptyState, isError,
    }), [activeConditionChips, compactSiteSearch, isSiteSearch, showEmptyState, isError]);
    // #2775: строка «Ещё по запросу» (квесты и места) — над карточками, фиксированной высоты.
    const searchAlsoFoundHeader = useSearchAlsoFound({
      query: debSearch,
      enabled: isSiteSearch,
      requestsEnabled: extrasReady && !routePending,
      compact: compactSiteSearch,
      authReady,
      userId: userId ?? null,
    });

    // Панель живёт в заголовке FlashList (`listIntroContent`), а не в `topContent`:
    // колонка результатов — единственный скролл, и блок снаружи неё съедал бы высоту
    // каталога и обрезал карточки подбора (code-review-gate #2459).
    // #3576: быстрые фильтры — над карточками в той же шапке списка, на mobile и desktop.
    const quickFilterPresets = options?.quick_filters;
    const quickFilterChips = useMemo(
      () => (isPublicCatalog ? (
        <QuickFilterChips
          presets={quickFilterPresets} childrenTotal={childrenTotal}
          filter={filter} onSelect={handleFilterSelect}
          pending={filterOptionsLoading}
          inline={isSiteSearch}
          trailing={compactSiteSearch && isWebSiteSearch ? <CatalogEntryLinks current="routes" variant="inline" /> : null}
        />
      ) : null),
      [childrenTotal, compactSiteSearch, filter, filterOptionsLoading, handleFilterSelect, isPublicCatalog, isSiteSearch, isWebSiteSearch, quickFilterPresets],
    );
    const handleDepartureOriginChange = useCallback((action: 'choose' | 'clear') => {
      // A limit belongs to the city the user picked, never a later city or GPS fallback.
      onSelect('max_distance_km', undefined);
      const rememberedSort = readRememberedCatalogSort();
      if (action === 'choose') {
        // #3918: show the new city's effect unless the user already picked an order.
        // Automatic distance must not replace the explicit session preference.
        if (!sortValue && rememberedSort !== '') onSelect('sort', DISTANCE_SORT_ID);
        return;
      }
      // Removing the city must not silently switch distance ordering to Minsk.
      if (rememberedSort === DISTANCE_SORT_ID) clearRememberedCatalogSort();
      if (sortValue === DISTANCE_SORT_ID) {
        const previousSort = normalizedSearchParam || rememberedSort === DISTANCE_SORT_ID ? '' : rememberedSort;
        onSelect('sort', previousSort ?? '');
      }
    }, [normalizedSearchParam, onSelect, sortValue]);
    const departureOriginChoice = isPublicCatalog ? handleDepartureOriginChange : null;
    // #4110: active Belarus search keeps the hub, but under the result.
    const belarusHubFollowsSearch = isTravelBy && search.trim().length > 0
    const headerCatalogIntro = belarusHubFollowsSearch ? null : catalogIntro
    const listAfterContent = belarusHubFollowsSearch ? catalogIntro : null
    const listIntroContent = useMemo(
      () => {
        // #4112: город, пришедший с карты, виден и снимается тем же контролом,
        // что на /search. Без города строки нет.
        const travelByOrigin = isTravelBy && selectedDeparture
          ? <TravelByDepartureOrigin visible />
          : null
        // #3918: на /search город отсчёта, быстрые фильтры и ссылки на соседние
        // каталоги — один ряд; на остальных поверхностях шапка прежняя.
        const content = isSiteSearch || showAiSearchPanel || searchAlsoFoundHeader || quickFilterChips
          ? (<>
            {isSiteSearch ? (
              <CatalogControlsRow
                origin={headerCatalogIntro}
                filters={quickFilterChips}
                // Ссылки только на web: на native их нет, а пустой элемент ряда
                // переносился бы на свою строку и добавлял `rowGap`.
                links={isWebSiteSearch && !compactSiteSearch ? <CatalogEntryLinks current="routes" variant="inline" /> : null}
              />
            ) : (<>
              {headerCatalogIntro}
              {quickFilterChips}
            </>)}
            {showAiSearchPanel ? <AiSearchPanel /> : null}
            {searchAlsoFoundHeader}
            {compareEnabled ? <CatalogComparisonPanel comparison={comparison} transports={options?.transports} /> : comparePending ? catalogComparisonPlaceholder : null}
          </>)
          : headerCatalogIntro;
        if (!content && !travelByOrigin) return content
        // Пустая шапка остаётся пустой: `RightColumn` не рисует под неё отступ.
        return (
          <DepartureOriginChoiceContext.Provider value={departureOriginChoice}>
            {travelByOrigin}
            {content}
          </DepartureOriginChoiceContext.Provider>
        );
      },
      [compareEnabled, comparePending, comparison, options?.transports, compactSiteSearch, departureOriginChoice, headerCatalogIntro, isSiteSearch, isTravelBy, isWebSiteSearch, quickFilterChips, searchAlsoFoundHeader, selectedDeparture, showAiSearchPanel],
    );

    const topContent = useMemo(() => {
      if (!staleContentMeta && !isExport) return null;
      return (
        <>
          <StaleContentBanner meta={staleContentMeta} />
          {isExport ? (
            <ListTravelExportControls
              isMobile={isMobileDevice}
              travels={travels}
              selected={exportState.selected}
              ownerName={userId}
              toggleSelectAll={toggleSelectAll}
              clearSelection={clearSelection}
              moveSelected={moveSelected}
              moveSelectedTo={moveSelectedTo}
              hasSelection={hasSelection}
              selectionCount={selectionCount}
              baseSettings={baseSettings}
              lastSettings={lastSettings}
              settingsSummary={settingsSummary}
              setLastSettings={setLastSettings}
            />
          ) : null}
        </>
      );
    }, [
      baseSettings,
      clearSelection,
      staleContentMeta,
      travels,
      exportState.selected,
      hasSelection,
      isExport,
      isMobileDevice,
      lastSettings,
      moveSelected,
      moveSelectedTo,
      selectionCount,
      settingsSummary,
      setLastSettings,
      toggleSelectAll,
      userId,
    ]);

    // Страницы "Мои путешествия" и экспорт привязаны к userId. Гостю показываем
    // login-wall (как на /favorites), а не пустой счётчик "0 путешествий".
    const ownUserGateMode = getListTravelOwnUserGateMode({
      authReady,
      hydrationReady,
      isAuthenticated,
      requiresOwnUser: isMeTravel || isExport,
    });
    if (ownUserGateMode) {
      return (
        <ListTravelOwnUserGate
          mode={ownUserGateMode}
          isExport={isExport}
          rootStyle={styles.root}
        />
      );
    }

  return (
    // #3919: на /search город отсчёта назван в ряду управления — карточкам
    // хватает «➤ N км».
    <CatalogRadiusCardOriginContext.Provider value={boundRadiusCardOrigin}>
    <CardDistanceOriginNamedContext.Provider value={isSiteSearch && !boundRadiusCardOrigin}>
    <ListTravelLayout
      rootStyle={[styles.root, usesOverlaySidebar ? styles.rootMobile : { gap: viewportState.sidebarGap }]}
      deleteId={deleteId}
      deleteError={deleteError}
      onConfirmDelete={confirmDelete}
      onCloseDelete={cancelDelete}
      sidebar={{
        initialViewportWidth: viewportState.width,
        useSharedWebFilters,
        isMobile: usesOverlaySidebar,
        settledEmptyFacetKeys: Platform.OS === 'web' && isTravelBy && facetCountsSettled &&
          showEmptyState && total === 0 && !isError && debSearch.trim()
          ? Object.keys(facetCounts)
          : undefined,
        filterGroups,
        presetContent: planningEnabled ? <CatalogPresetsPanel key={planningSession} owner={planningOwner} sessionKey={planningSession}
          filter={filter} search={search} onApply={applyCatalogPreset} /> : presetsPending ? catalogPresetsPlaceholder : undefined,
        filter,
        onSelect: handleFilterSelect,
        total: visibleResultCount,
        isSuper,
        isMeTravel,
        setSearch,
        resetFilters: resetCatalogFilters,
        yearResetRevision,
        isVisible: !usesOverlaySidebar || showFilters,
        isLoading: filterOptionsLoading || facetCountsPending,
        isError: hasFilterOptionsError,
        // Гейт счётчика результатов на сбой основного списка (offline/abort
        // /api/travels/**), отдельно от isError выше (сбой опций фильтров) —
        // тот же isError, что уходит в rightColumn ниже.
        hasResultsError: isError,
        hasResultsLoading: areSearchResultsPending,
        onRetry: () => { void refetchFilterOptions(); },
        onClose: usesOverlaySidebar ? handleCloseFilters : undefined,
        containerStyle: sidebarContainerStyle,
      }}
      rightColumn={{
        contributionBannerVariant: isTravelBy ? 'author-catalog' : 'search',
        belarusCatalogChrome,
        listIntroContent,
        listAfterContent,
        search,
        setSearch,
        onSearchSubmit: isSiteSearch ? submitSearch : undefined,
        shortSearchDraft: isSiteSearch && siteSearch.short,
        onClearAll: handleClearAll,
        activeConditionChips: visibleConditionChips,
        topContent,
        relaxationNotice,
        preserveIntroScroll: isTravelBy && Boolean(headerCatalogIntro),
        monthlyHighlightsCountryId: isTravelBy ? BELARUS_ID : undefined,
        monthlyRecommendationsOnly: Platform.OS === 'web' && isTravelBy && !isAuthenticated,
        isRecommendationsVisible,
        handleRecommendationsVisibilityChange,
        activeFiltersCount,
        total: visibleResultCount,
        searchCountInToolbar: isSiteSearch,
        contentPadding,
        showInitialLoading: isInitialLoading,
        isSearchPending: isSearchPending || areSearchResultsPending,
        isError,
        showEmptyState,
        getEmptyStateMessage,
        travels,
        gridColumns,
        isMobileViewport: viewportState.isCardsSingleColumn,
        isCompactToolbar: usesOverlaySidebar,
        isMobile: isCardsSingleColumn,
        showNextPageLoading: isNextPageLoading,
        boundedCatalog,
        hasMore,
        loadedPageCount,
        paginationIdentity,
        nextPageFailed,
        onLoadMore: handleEndReached,
        refetch,
        onEndReached: handleListEndReached,
        onEndReachedThreshold: 0.5,
        onFiltersPress: usesOverlaySidebar ? handleOpenFilters : undefined,
        containerStyle: rightColumnContainerStyle,
        searchHeaderStyle,
        cardsContainerStyle,
        cardsGridStyle: cardsGridDynamicStyle,
        cardSpacing: gapSize,
        footerLoaderStyle: styles.footerLoader,
        renderItem: renderTravelListItem,
        listRef: flatListRef as any,
        isExport,
        sortOptions,
        sortValue,
        onSortChange: handleSortChange,
        density,
        onDensityChange: setDensity,
        showDensityToggle: true,
        statusMode: travelStatusMode,
        onStatusModeChange: isMeTravel ? handleTravelStatusModeChange : undefined,
        showStatusModeToggle: isMeTravel,
        testID: 'travels-list',
        primaryAction,
      }}
    />
    </CardDistanceOriginNamedContext.Provider>
    </CatalogRadiusCardOriginContext.Provider>
  );
}

export default memo(ListTravelBase);
