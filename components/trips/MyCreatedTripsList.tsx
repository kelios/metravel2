import { searchInputAccessibilityProps } from '@/utils/webProps'
import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { beginTripPlannerEntry } from '@/utils/tripPlannerAnalytics';
import { useAuthStore } from '@/stores/authStore';
import Feather from '@expo/vector-icons/Feather';

import type { PlannedTrip, TripPlanStatus, TripTransport } from '@/api/plannedTrips';
import TripPlanCard from '@/components/trips/planning/TripPlanCard';
import EmptyState from '@/components/ui/EmptyState';
import TripPlanCardSkeleton from '@/components/trips/planning/TripPlanCardSkeleton';
import {
  PLAN_STATUS_LABEL,
  TRANSPORT_LABEL,
} from '@/components/trips/planning/tripPlanFormatting';
import { useDeletePlannedTrip, useMyPlannedTrips } from '@/hooks/usePlannedTripsApi';
import { useResponsive } from '@/hooks/useResponsive';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout';
import { MY_CREATED_TRIPS_LAYOUT, MY_TRIP_LOCATION_FILTER_LAYOUT, getMyTripLocationFilterState } from '@/components/trips/myCreatedTripsLayout';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { confirmAction } from '@/utils/confirmAction';
import { showToastMessage } from '@/utils/toast';
import { translate as i18nT } from '@/i18n'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { createCollator, getFormatLocale } from '@/i18n/format'
import { useLocalCalendarDate } from '@/hooks/useLocalCalendarDate';
import { parseTripDateTime } from '@/utils/tripDateTime';
import { useAuthedQuerySettled } from '@/hooks/useAuthedQuerySettled';


type MyTripFilters = {
  status: TripPlanStatus | null;
  transport: TripTransport | null;
  region: string | null;
  period: 'past' | null;
};

const EMPTY_FILTERS: MyTripFilters = {
  status: null,
  transport: null,
  region: null,
  period: null,
};

const STATUS_ORDER: TripPlanStatus[] = ['planning', 'active', 'completed'];
const TRANSPORT_ORDER: TripTransport[] = ['car', 'public', 'bike', 'foot', 'mixed'];

type Props = {
  role?: 'organized' | 'participating';
};

/** A date is past only after the final calendar day, and never changes status. */
export function isPastUnfinishedTrip(trip: Pick<PlannedTrip, 'status' | 'startDate' | 'endDate'>, today: Date): boolean {
  if (trip.status === 'completed') return false;
  const start = parseTripDateTime(trip.startDate);
  const end = trip.endDate ? parseTripDateTime(trip.endDate) : start;
  if (!start || !end || end.date < start.date) return false;
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return end.date < day;
}

function MyCreatedTripsList({ role = 'organized' }: Props) {
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { isDesktop } = useResponsive();
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<MyTripFilters>(EMPTY_FILTERS);
  const today = useLocalCalendarDate();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const plannedTripsQuery = useMyPlannedTrips();
  const { data, isError, refetch } = plannedTripsQuery;
  // #2114: до готовности авторизации запрос выключен — это загрузка, а не «поездок нет».
  const isLoading = !useAuthedQuerySettled(plannedTripsQuery);
  const {
    mutate: deleteTrip,
    isPending: isDeletingTrip,
    variables: deletingTripId,
  } = useDeletePlannedTrip();
  const matchingTrips = useMemo(
    () => (data ?? []).filter((trip) => (role === 'organized' ? trip.isOwner : !trip.isOwner)),
    [data, role],
  );
  const regions = useMemo(
    () =>
      Array.from(
        new Set(matchingTrips.map((trip) => trip.region.trim()).filter(Boolean)),
      ).sort(createCollator().compare),
    [matchingTrips],
  );
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase(getFormatLocale());
  const locationFilterState = getMyTripLocationFilterState(isLoading, regions.length);
  const visibleTrips = useMemo(
    () =>
      matchingTrips.filter((trip) => {
        if (filters.status && trip.status !== filters.status) return false;
        if (filters.period === 'past' && !isPastUnfinishedTrip(trip, today)) return false;
        if (filters.transport && trip.transport !== filters.transport) return false;
        if (filters.region && trip.region !== filters.region) return false;
        if (!normalizedSearch) return true;

        return [trip.title, trip.description, trip.region]
          .join(' ')
          .toLocaleLowerCase(getFormatLocale())
          .includes(normalizedSearch);
      }),
    [matchingTrips, filters, normalizedSearch, today],
  );
  const activeFiltersCount = Object.values(filters).filter(Boolean).length;
  const hasActiveControls = activeFiltersCount > 0 || normalizedSearch.length > 0;
  const openTrip = useCallback(
    (trip: PlannedTrip) => {
      router.push(`/trips/plan/${trip.id}`);
    },
    [router],
  );
  const editTrip = useCallback(
    (trip: PlannedTrip) => {
      router.push(`/trips/plan/${trip.id}?edit=1`);
    },
    [router],
  );
  const handleDeleteTrip = useCallback(
    async (trip: PlannedTrip) => {
      const confirmed = await confirmAction({
        title: i18nT('trips:components.trips.MyCreatedTripsList.udalit_poezdku_79cfdd61'),
        message: i18nT('trips:components.trips.MyCreatedTripsList.udalit_poezdku_value1_deystvie_nelzya_otmeni_0f47f75c', { value1: trip.title }),
        confirmText: i18nT('common:action.delete'),
        cancelText: i18nT('common:action.cancel'),
      });
      if (!confirmed) return;

      deleteTrip(trip.id, {
        onSuccess: () => {
          void showToastMessage({
            type: 'success',
            text1: i18nT('trips:components.trips.MyCreatedTripsList.poezdka_udalena_c7af41b5'),
            text2: i18nT('trips:components.trips.MyCreatedTripsList.spisok_sozdannyh_poezdok_obnovlen_3dafa714'),
          });
        },
        onError: (error) => {
          void showToastMessage({
            type: 'error',
            text1: i18nT('trips:components.trips.MyCreatedTripsList.ne_udalos_udalit_poezdku_a16f2c61'),
            text2: error instanceof Error ? error.message : i18nT('trips:components.trips.MyCreatedTripsList.poprobuyte_esche_raz_pozzhe_0d60ab7c'),
            visibilityTime: 4000,
          });
        },
      });
    },
    [deleteTrip],
  );
  const updateFilter = useCallback(
    <Key extends keyof MyTripFilters>(key: Key, value: MyTripFilters[Key]) => {
      setFilters((current) => ({
        ...current,
        [key]: current[key] === value ? null : value,
      }));
    },
    [],
  );
  const resetControls = useCallback(() => {
    setSearchQuery('');
    setFilters(EMPTY_FILTERS);
  }, []);


  if (isError && !isLoading) {
    return (
      <View testID="my-created-trips-error">
        <EmptyState
          density="compact"
          icon="alert-circle"
          title={i18nT('trips:components.trips.MyCreatedTripsList.ne_udalos_zagruzit_poezdki_27f9c8b0')}
          description={i18nT('trips:components.trips.MyCreatedTripsList.proverte_soedinenie_i_poprobuyte_esche_raz_eea10b13')}
          variant="error"
          action={{ label: i18nT('trips:components.trips.MyCreatedTripsList.povtorit_13fe14ba'), onPress: () => void refetch() }}
        />
      </View>
    );
  }

  if (!isLoading && matchingTrips.length === 0) {
    return (
      <View testID="my-created-trips-empty" {...SCREEN_CONTENT_FIRST_PROPS}>
        <EmptyState
          density="compact"
          icon={role === 'organized' ? 'map' : 'users'}
          title={role === 'organized' ? i18nT('trips:components.trips.MyCreatedTripsList.vy_esche_ne_organizovali_poezdok_f5309bb6') : i18nT('trips:components.trips.MyCreatedTripsList.vy_poka_ne_uchastvuete_v_poezdkah_ee7c708b')}
          description={
            role === 'organized'
              ? i18nT('trips:components.trips.MyCreatedTripsList.sozdayte_marshrut_priglasite_poputchikov_i_u_cc9abb7f')
              : i18nT('trips:components.trips.MyCreatedTripsList.naydite_poezdku_ili_dozhdites_priglasheniya__68ab12f1')
          }
          variant="empty"
          action={{
            label: role === 'organized' ? i18nT('trips:components.trips.MyCreatedTripsList.organizovat_poezdku_1dccaa27') : i18nT('trips:components.trips.MyCreatedTripsList.nayti_poezdku_4bd445a5'),
            onPress: () => router.push(role === 'organized' ? beginTripPlannerEntry('/trips/plan/create', useAuthStore.getState().isAuthenticated, 'navigation', useAuthStore.getState().authReady) as never : '/trips'),
          }}
          secondaryAction={
            role === 'organized'
              ? { label: i18nT('trips:components.trips.MyCreatedTripsList.nayti_poezdku_4bd445a5'), onPress: () => router.push('/trips') }
              : undefined
          }
        />
      </View>
    );
  }

  const search = (
    <View style={styles.searchBox} testID="my-created-trips-search">
      <Feather name="search" size={18} color={colors.textMuted} />
      <TextInput
        {...searchInputAccessibilityProps()}
        editable={!isLoading}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={role === 'organized' ? i18nT('trips:components.trips.MyCreatedTripsList.poisk_po_moim_poezdkam_22d7088e') : i18nT('trips:components.trips.MyCreatedTripsList.poisk_sredi_poezdok_b0279567')}
        placeholderTextColor={colors.textMuted}
        style={styles.searchInput}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={i18nT('trips:components.trips.MyCreatedTripsList.poisk_po_moim_poezdkam_22d7088e')}
        testID="my-created-trips-search-input"
      />
      {normalizedSearch ? (
        <Pressable
          onPress={() => setSearchQuery('')}
          accessibilityRole="button"
          accessibilityLabel={i18nT('trips:components.trips.MyCreatedTripsList.ochistit_poisk_3b7ef9e3')}
          style={styles.iconControl}
          testID="my-created-trips-search-clear"
        >
          <Feather name="x" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );

  // #2253: панель и кнопка «Фильтры» всегда в разметке — какая из них видна,
  // решает реестр `MY_CREATED_TRIPS_LAYOUT` (React по живому `isDesktop`, первый
  // кадр статического HTML — critical CSS), поэтому гидратация ничего не двигает.
  // На телефоне открытая панель перекрывает узкое `display: none` своим стилем.
  const filterPanel = (
    <View
      style={[
        styles.filterPanel,
        breakpointStyle(MY_CREATED_TRIPS_LAYOUT, 'filterPanel', isDesktop),
        mobileFiltersOpen && styles.filterPanelOpen,
      ]}
      {...breakpointLayoutProps(MY_CREATED_TRIPS_LAYOUT, 'filterPanel')}
      testID="my-created-trips-filters"
    >
      <FilterGroup
        title={i18nT('trips:components.trips.MyCreatedTripsList.status_d25983af')}
        options={STATUS_ORDER.map((status) => ({
          value: status,
          label: PLAN_STATUS_LABEL[status],
        }))}
        selected={filters.status}
        onSelect={(value) => updateFilter('status', value as TripPlanStatus)}
        colors={colors}
        styles={styles}
      />
      <FilterGroup
        title={i18nT('trips:components.trips.MyCreatedTripsList.period')}
        options={[{ value: 'past', label: i18nT('trips:components.trips.MyCreatedTripsList.pastUnfinished') }]}
        selected={filters.period}
        onSelect={() => updateFilter('period', 'past')}
        colors={colors}
        styles={styles}
      />
      <FilterGroup
        title={i18nT('trips:components.trips.MyCreatedTripsList.transport_8b5762aa')}
        options={TRANSPORT_ORDER.map((transport) => ({
          value: transport,
          label: TRANSPORT_LABEL[transport],
        }))}
        selected={filters.transport}
        onSelect={(value) => updateFilter('transport', value as TripTransport)}
        colors={colors}
        styles={styles}
      />
      {locationFilterState !== 'empty' ? (
        <View style={styles.locationSlot} testID="my-created-trips-location-slot">
          {locationFilterState === 'loading' ? (
            <View style={styles.filterGroup} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text style={[styles.filterTitle, styles.locationPlaceholderTitle]}>{i18nT('trips:components.trips.MyCreatedTripsList.mesto_be05be32')}</Text>
              <SkeletonLoader width="100%" height={MY_TRIP_LOCATION_FILTER_LAYOUT.optionHeight} borderRadius={10} />
            </View>
          ) : (
            <FilterGroup
              title={i18nT('trips:components.trips.MyCreatedTripsList.mesto_be05be32')}
              options={regions.map((region) => ({ value: region, label: region }))}
              selected={filters.region}
              onSelect={(value) => updateFilter('region', value)}
              colors={colors}
              styles={styles}
              boundedOptions
            />
          )}
        </View>
      ) : null}
      {hasActiveControls ? (
        <Pressable
          onPress={resetControls}
          accessibilityRole="button"
          style={styles.resetButton}
          testID="my-created-trips-reset"
        >
          <Feather name="rotate-ccw" size={16} color={colors.primaryDark} />
          <Text style={styles.resetText}>{i18nT('trips:components.trips.MyCreatedTripsList.sbrosit_5f0c9428')}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const gridItemStyle = [styles.gridItem, breakpointStyle(MY_CREATED_TRIPS_LAYOUT, 'gridItem', isDesktop)];
  const gridItemProps = breakpointLayoutProps(MY_CREATED_TRIPS_LAYOUT, 'gridItem');

  return (
    <View style={styles.catalog} testID="my-created-trips-list">
      <View
        style={[styles.catalogBody, breakpointStyle(MY_CREATED_TRIPS_LAYOUT, 'body', isDesktop)]}
        {...breakpointLayoutProps(MY_CREATED_TRIPS_LAYOUT, 'body')}
      >
        <View
          style={[styles.sidebar, breakpointStyle(MY_CREATED_TRIPS_LAYOUT, 'sidebar', isDesktop)]}
          {...breakpointLayoutProps(MY_CREATED_TRIPS_LAYOUT, 'sidebar')}
        >
          <View style={styles.controlsRow}>
            <View style={styles.controlsSearch}>{search}</View>
            <Pressable
              disabled={isLoading}
              onPress={() => setMobileFiltersOpen((current) => !current)}
              accessibilityRole="button"
              accessibilityLabel={i18nT('trips:components.trips.MyCreatedTripsList.filtry_poezdok_644757e4')}
              accessibilityState={{ expanded: mobileFiltersOpen }}
              style={[
                styles.filterToggle,
                mobileFiltersOpen && styles.filterToggleActive,
                breakpointStyle(MY_CREATED_TRIPS_LAYOUT, 'filterToggle', isDesktop),
              ]}
              {...breakpointLayoutProps(MY_CREATED_TRIPS_LAYOUT, 'filterToggle')}
              testID="my-created-trips-filter-toggle"
            >
              <Feather name="filter" size={20} color={colors.text} />
              {activeFiltersCount > 0 ? (
                <View style={styles.filterCount}>
                  <Text style={styles.filterCountText}>{activeFiltersCount}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          {filterPanel}
        </View>

        <View style={styles.results}>
          {isLoading ? (
            <View style={styles.grid} testID="my-created-trips-loading">
              {[0, 1].map((index) => (
                <View key={index} style={gridItemStyle} {...gridItemProps}>
                  <TripPlanCardSkeleton />
                </View>
              ))}
            </View>
          ) : visibleTrips.length === 0 ? (
            <View style={styles.filteredEmpty} testID="my-created-trips-filtered-empty" {...SCREEN_CONTENT_FIRST_PROPS}>
              <Text style={styles.empty}>{i18nT('trips:components.trips.MyCreatedTripsList.po_zadannym_usloviyam_poezdok_ne_naydeno_3fa7da64')}</Text>
              <Pressable
                onPress={resetControls}
                accessibilityRole="button"
                style={styles.resetButton}
              >
                <Feather name="rotate-ccw" size={16} color={colors.primaryDark} />
                <Text style={styles.resetText}>{i18nT('trips:components.trips.MyCreatedTripsList.sbrosit_poisk_i_filtry_47e5797b')}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.grid} {...SCREEN_CONTENT_FIRST_PROPS}>
              {visibleTrips.map((trip) => (
                <View key={trip.id} style={gridItemStyle} {...gridItemProps}>
                  <TripPlanCard
                    trip={trip}
                    onOpenPress={openTrip}
                    onEditPress={role === 'organized' ? editTrip : undefined}
                    onDeletePress={role === 'organized' ? handleDeleteTrip : undefined}
                    isDeleting={isDeletingTrip && String(deletingTripId) === String(trip.id)}
                  />
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

type FilterGroupProps = {
  title: string;
  options: Array<{ value: string; label: string }>;
  selected: string | null;
  onSelect: (value: string) => void;
  colors: ThemedColors;
  styles: ReturnType<typeof createStyles>;
  boundedOptions?: boolean;
};

function FilterGroup({ title, options, selected, onSelect, colors, styles, boundedOptions = false }: FilterGroupProps) {
  const optionButtons = (
    <View style={styles.filterOptions}>
        {options.map((option) => {
          const isSelected = selected === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onSelect(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              style={[styles.filterOption, isSelected && styles.filterOptionSelected]}
              testID={`my-created-trips-filter-${option.value}`}
            >
              <Text
                style={[styles.filterOptionText, isSelected && styles.filterOptionTextSelected]}
                numberOfLines={1}
              >
                {option.label}
              </Text>
              {isSelected ? <Feather name="check" size={16} color={colors.primaryDark} /> : null}
            </Pressable>
          );
        })}
    </View>
  );
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterTitle}>{title}</Text>
      {boundedOptions ? <ScrollView style={styles.locationOptions} nestedScrollEnabled>{optionButtons}</ScrollView> : optionButtons}
    </View>
  );
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    catalog: { width: '100%', gap: 12 },
    // Направление, выравнивание и зазор тела, ширина панели и ячейки — в
    // `MY_CREATED_TRIPS_LAYOUT` (#2253); здесь только общее для обоих видов.
    catalogBody: {},
    sidebar: { flexShrink: 0, gap: 12 },
    results: { flex: 1, minWidth: 0 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    gridItem: { minWidth: 0 },
    controlsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    controlsSearch: { flex: 1, minWidth: 0 },
    filterPanelOpen: { display: 'flex' },
    searchBox: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
      paddingHorizontal: 12,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontSize: 15,
      color: colors.text,
      paddingVertical: 10,
    },
    iconControl: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterToggle: {
      width: 44,
      height: 44,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    filterToggleActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    filterCount: {
      position: 'absolute',
      top: -5,
      right: -5,
      minWidth: 19,
      height: 19,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      paddingHorizontal: 4,
    },
    filterCountText: { fontSize: 11, fontWeight: '800', color: colors.textOnPrimary },
    filterPanel: {
      gap: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      backgroundColor: colors.surface,
      padding: 14,
    },
    filterGroup: { gap: MY_TRIP_LOCATION_FILTER_LAYOUT.gap },
    filterTitle: { fontSize: 14, lineHeight: MY_TRIP_LOCATION_FILTER_LAYOUT.titleLineHeight, fontWeight: '800', color: colors.text },
    locationSlot: { height: MY_TRIP_LOCATION_FILTER_LAYOUT.height },
    locationOptions: { height: MY_TRIP_LOCATION_FILTER_LAYOUT.optionHeight, flexGrow: 0 },
    locationPlaceholderTitle: { color: 'transparent' },
    filterOptions: { gap: 5 },
    filterOption: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      borderRadius: 10,
      paddingHorizontal: 10,
      backgroundColor: colors.background,
    },
    filterOptionSelected: { backgroundColor: colors.primarySoft },
    filterOptionText: { flex: 1, minWidth: 0, fontSize: 14, color: colors.textSecondary },
    filterOptionTextSelected: { color: colors.primaryDark, fontWeight: '700' },
    resetButton: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: 10,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    resetText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
    filteredEmpty: { gap: 10, alignItems: 'flex-start' },
    state: { width: '100%' },
    empty: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
    error: { fontSize: 14, lineHeight: 20, color: colors.danger, fontWeight: '600' },
  });

export default React.memo(MyCreatedTripsList);
