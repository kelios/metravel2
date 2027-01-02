// components/trips/planning/RoutePointsSection.tsx
// Шаг 2 панели маршрута: список точек (в двух раскладках) и форма добавления
// точки под ним. Вынесено из RouteBuilder.tsx (#1825) дословно — разметка,
// testID, порядок веток и тексты те же. Над списком — предложение порядка
// точек (#1899).
import React from 'react';
import Feather from '@expo/vector-icons/Feather';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type ViewInstance } from 'react-native';

import { type RoutePoint, type RoutePointType } from '@/api/plannedTrips';
import AddressSearch from '@/components/MapPage/AddressSearch';
import RouteStepBlock, { type RouteStepBlockStyles } from '@/components/MapPage/RouteStepBlock';
import RoutePointAddForm, {
  type SiteRouteOption,
  type SiteSearchStatus,
} from '@/components/trips/planning/RoutePointAddForm';
import { RouteDayGroups } from '@/components/trips/planning/RouteDayGroupHeader';
import { KeyboardFieldGroup } from '@/components/ui/KeyboardFormScrollView';
import { routeDayKey, type RouteDayCollapseView } from '@/components/trips/planning/routeDayCollapse';
import { groupRoutePointsByDay, shouldGroupRouteByDay, hikeDayDate, type RouteDayGroup } from '@/components/trips/planning/routePointDays';
import { formatTripDayMonth } from '@/utils/tripDateTime';
import { usePlannerPageScrollTo } from '@/components/trips/planning/PlannerPageScrollView';
import { jumpPlannerDayAnchor } from '@/components/trips/planning/scrollPlannerNodeIntoView';
import { MIN_ROUTE_POINTS, POINT_TYPES } from '@/components/trips/planning/routeBuilderPoint';
import RouteOrderSuggestion from '@/components/trips/planning/RouteOrderSuggestion';
import DayRouteOrderSuggestion from '@/components/trips/planning/DayRouteOrderSuggestion';
import type { RouteOrderSuggestionTarget } from '@/components/trips/planning/useRouteOrderSuggestion';
import Button from '@/components/ui/Button';
import type { ThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n';
import type { createStyles } from './RouteBuilder.styles';
import type { createRoutePanelStyles } from './routePanelStyles';

const useAnchorCommitEffect = Platform.OS === 'web' && typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

type RouteBuilderStyles = ReturnType<typeof createStyles>;
type RoutePanelStyles = ReturnType<typeof createRoutePanelStyles>;

interface Props {
  styles: RouteBuilderStyles;
  panelStyles: RoutePanelStyles;
  stepStyles: RouteStepBlockStyles;
  colors: ThemedColors;
  isMapFirst: boolean;
  route: RoutePoint[];
  /** Транспорт поездки и общий вход перестановки для предложения порядка точек. */
  orderSuggestion: RouteOrderSuggestionTarget;
  /** Старт поездки: из него считается календарная дата заголовка дня. */
  startDate: string | null | undefined;
  /** #2058: свёртка дней при > 15 точках; `null` — список как раньше. */
  dayCollapse: RouteDayCollapseView | null;
  editingIndex: number | null;
  /**
   * Форма правки точки. В мобильной раскладке она уезжает в карточку своей
   * точки, в десктопной остаётся у контейнера и сюда приходит как `null`.
   */
  editorSlot: React.ReactNode;
  renderPoint: (
    point: RoutePoint,
    index: number,
    editorSlot?: React.ReactNode,
  ) => React.ReactNode;
  isAddPointOpen: boolean;
  newType: RoutePointType;
  newName: string;
  newLat: string;
  newLng: string;
  newDescription: string;
  newPointError: string | null;
  siteQuery: string;
  siteOptions: SiteRouteOption[];
  siteSearchStatus: SiteSearchStatus;
  onTypeChange: (type: RoutePointType) => void;
  onNameChange: (value: string) => void;
  onLatChange: (value: string) => void;
  onLngChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onAddressSelect: (address: string, coords: { lat: number; lng: number }) => void;
  onSiteQueryChange: (value: string) => void;
  onAddSitePoint: (option: SiteRouteOption) => void;
  onAdd: () => void;
  onOpenAddPoint: () => void;
  onCancelAddPoint: () => void;
}

export default function RoutePointsSection({
  styles,
  panelStyles,
  stepStyles,
  colors,
  isMapFirst,
  route,
  orderSuggestion,
  startDate,
  dayCollapse,
  editingIndex,
  editorSlot,
  renderPoint,
  isAddPointOpen,
  newType,
  newName,
  newLat,
  newLng,
  newDescription,
  newPointError,
  siteQuery,
  siteOptions,
  siteSearchStatus,
  onTypeChange,
  onNameChange,
  onLatChange,
  onLngChange,
  onDescriptionChange,
  onAddressSelect,
  onSiteQueryChange,
  onAddSitePoint,
  onAdd,
  onOpenAddPoint,
  onCancelAddPoint,
}: Props) {
  // #4449: явный поиск смещается к последней точке маршрута с координатами.
  // Домен поездки хранит `[lng, lat]`, поиск ждёт `{ lat, lng }`.
  const searchFocus = React.useMemo(() => {
    const last = [...route].reverse().find((point) => point.coordinates)?.coordinates
    return last ? { lat: last[1], lng: last[0] } : null
  }, [route])
  const groups = React.useMemo(() => shouldGroupRouteByDay(route) ? groupRoutePointsByDay(route) : [], [route]);
  const anchors = React.useRef(new Map<string, ViewInstance>());
  const listRef = React.useRef<ScrollViewInstance>(null);
  const innerRef = React.useRef<ViewInstance>(null);
  const scrollPageTo = usePlannerPageScrollTo();
  const [dayPickerOpen, setDayPickerOpen] = React.useState(false);
  const [selectedDay, setSelectedDay] = React.useState<string | null>(null);
  const lastJump = React.useRef<object | null>(null);
  const [jump, setJump] = React.useState<{ key: string; route: RoutePoint[] } | null>(null);
  const registerDayAnchor = React.useCallback((key: string, node: ViewInstance | null) => {
    if (node) anchors.current.set(key, node); else anchors.current.delete(key);
  }, []);
  const dayLabel = (group: RouteDayGroup) => {
    if (group.dayNumber == null) return i18nT('tripsStatic:plan.routeDay.unassigned');
    const date = hikeDayDate(startDate, group.dayNumber);
    const title = i18nT('tripsStatic:plan.routeDay.heading', { day: group.dayNumber });
    return date ? `${title} · ${formatTripDayMonth(date)}` : title;
  };
  const pickDay = (group: RouteDayGroup) => {
    const key = routeDayKey(group.dayNumber);
    setSelectedDay(key);
    setDayPickerOpen(false);
    setJump({ key, route });
  };
  useAnchorCommitEffect(() => {
    if (!jump || jump.route !== route || lastJump.current === jump) return;
    let current = true;
    const frame = requestAnimationFrame(() => {
      const node = anchors.current.get(jump.key);
      if (!current || !node) return;
      lastJump.current = jump;
      if (Platform.OS === 'web') jumpPlannerDayAnchor(node, { kind: 'web' });
      else if (isMapFirst) jumpPlannerDayAnchor(node, { kind: 'page', scroll: target => scrollPageTo?.(target as ViewInstance, () => current) });
      else jumpPlannerDayAnchor(node, { kind: 'list', inner: innerRef.current, current: () => current,
        scroll: y => listRef.current?.scrollTo({ y, animated: true }) });
    });
    return () => { current = false; cancelAnimationFrame(frame); };
  }, [jump, route, isMapFirst, scrollPageTo]);
  const [stopSearch, setStopSearch] = React.useState<{ route: RoutePoint[]; value: string } | null>(null);
  const stopQuery = stopSearch?.route === route ? stopSearch.value : '';
  const setStopQuery = (value: string) => setStopSearch({ route, value });
  const normalizedQuery = stopQuery.trim().toLocaleLowerCase();
  const stopMatches = React.useMemo(() => normalizedQuery ? groups.flatMap(group => group.indices.flatMap(index => {
    const point = route[index];
    return point?.name?.toLocaleLowerCase().includes(normalizedQuery) ? [{ group, point, index }] : [];
  })) : [], [route, groups, normalizedQuery]);
  const pickStop = (group: RouteDayGroup) => {
    // Reveal only the matching group, keeping all other manually opened groups
    // and the independent map focus unchanged.
    if (dayCollapse && !dayCollapse.isExpanded(routeDayKey(group.dayNumber))) dayCollapse.onToggle(group);
    pickDay(group);
    setStopQuery('');
  };
  const selectedGroup = groups.find(group => routeDayKey(group.dayNumber) === selectedDay);
  const renderRoutePointList = (withEditorSlot: boolean) => (
    <RouteDayGroups
      route={route}
      startDate={startDate}
      styles={styles}
      colors={colors}
      renderPoint={renderPoint}
      collapse={dayCollapse}
      registerDayAnchor={registerDayAnchor}
      pointSlot={(index) =>
        withEditorSlot && editingIndex === index ? editorSlot : undefined
      }
    />
  );

  const addPointSection = editingIndex != null ? null : !isAddPointOpen ? (
    <Button
      label={i18nT('trips:components.trips.planning.RouteBuilder.dobavit_tochku_60ab5746')}
      onPress={onOpenAddPoint}
      variant="secondary"
      size="sm"
      icon={<Feather name="plus" size={16} color={colors.text} />}
      testID="route-builder-add-action"
    />
  ) : (
    <RoutePointAddForm
      styles={styles}
      addressSlot={
        <AddressSearch
          onAddressSelect={onAddressSelect}
          placeholder={i18nT('trips:components.trips.planning.RouteBuilder.nayti_mesto_po_nazvaniyu_ili_adresu_fa7745e0')}
          enableCoordinateInput
          dense
          focus={searchFocus}
        />
      }
      colors={colors}
      pointTypes={POINT_TYPES}
      type={newType}
      name={newName}
      lat={newLat}
      lng={newLng}
      description={newDescription}
      error={newPointError}
      siteQuery={siteQuery}
      siteOptions={siteOptions}
      siteSearchStatus={siteSearchStatus}
      onTypeChange={onTypeChange}
      onNameChange={onNameChange}
      onLatChange={onLatChange}
      onLngChange={onLngChange}
      onDescriptionChange={onDescriptionChange}
      onSiteQueryChange={onSiteQueryChange}
      onAddSitePoint={onAddSitePoint}
      onAdd={onAdd}
      onCancel={onCancelAddPoint}
    />
  );

  return (
    <RouteStepBlock
      step={2}
      title={i18nT('map:components.MapPage.FiltersPanelRouteSection.tochki_marshruta_0250dc3a')}
      styles={stepStyles}
      aside={
        route.length >= MIN_ROUTE_POINTS ? (
          <View style={panelStyles.stepCheckBadge}>
            <Feather name="check" size={12} color={colors.success} />
            <Text style={panelStyles.stepCheckText}>
              {i18nT('map:components.MapPage.FiltersPanelRouteSection.gotovo_aab95a18')}
            </Text>
          </View>
        ) : (
          <Text style={panelStyles.stepHint}>
            {i18nT('map:components.MapPage.FiltersPanelRouteSection.vyberite_tochki_fb6530e6')}
          </Text>
        )
      }
      testID="route-builder-step-points"
    >
      <RouteOrderSuggestion
        styles={styles}
        colors={colors}
        route={route}
        target={orderSuggestion}
      />
      <DayRouteOrderSuggestion styles={styles} colors={colors} route={route} target={orderSuggestion}/>
      {groups.length > 1 ? (
        <View style={jumpStyles.wrap}>
          <Button variant="outline" size="sm" label={selectedGroup
            ? i18nT('tripsStatic:plan.routeDay.jumpSelected', { day: dayLabel(selectedGroup) })
            : i18nT('tripsStatic:plan.routeDay.jump')}
            onPress={() => setDayPickerOpen(open => !open)} testID="route-builder-day-picker" />
          {dayPickerOpen ? <View style={jumpStyles.options} testID="route-builder-day-options">
            {groups.map(group => {
              const key = routeDayKey(group.dayNumber);
              return <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: selectedDay === key }}
                style={[jumpStyles.option, { borderColor: selectedDay === key ? colors.primaryDark : colors.border }]}
                onPress={() => pickDay(group)} testID={`route-builder-jump-${key}`}>
                <Text style={{ color: colors.text }}>{dayLabel(group)}</Text>
              </Pressable>;
            })}
          </View> : null}
        </View>
      ) : null}
      {groups.length > 0 && route.length > 1 ? (
        <KeyboardFieldGroup align="start" style={jumpStyles.wrap}>
          <TextInput value={stopQuery} onChangeText={setStopQuery} maxLength={255}
            accessibilityLabel={i18nT('tripsStatic:plan.routeDay.findStop')}
            placeholder={i18nT('tripsStatic:plan.routeDay.findStop')}
            placeholderTextColor={colors.textMuted} style={[jumpStyles.stopInput, { borderColor: colors.border, color: colors.text }]}
            testID="route-builder-find-stop" />
          {normalizedQuery ? <>
            <Button size="sm" variant="outline" label={i18nT('tripsStatic:plan.routeDay.clearStopSearch')}
              onPress={() => setStopQuery('')} testID="route-builder-clear-stop" />
            {stopMatches.length ? <View style={jumpStyles.wrap} testID="route-builder-stop-results">
              {stopMatches.map(({ group, point, index }) => (
                <Pressable key={`${point.id}-${index}`} accessibilityRole="button" onPress={() => pickStop(group)}
                  style={[jumpStyles.option, { borderColor: colors.border }]}
                  accessibilityLabel={i18nT('tripsStatic:plan.routeDay.stopResult', { name: point.name, day: dayLabel(group), position: index + 1 })}
                  testID={`route-builder-stop-result-${index}`}>
                  <Text style={{ color: colors.text }}>{i18nT('tripsStatic:plan.routeDay.stopResult', { name: point.name, day: dayLabel(group), position: index + 1 })}</Text>
                </Pressable>
              ))}
            </View> : <Text style={{ color: colors.textMuted }} accessibilityLiveRegion="polite" testID="route-builder-no-stop-results">{i18nT('tripsStatic:plan.routeDay.noStops')}</Text>}
          </> : null}
        </KeyboardFieldGroup>
      ) : null}
      {route.length ? (
        isMapFirst ? (
          <View style={styles.pointList}>{renderRoutePointList(true)}</View>
        ) : (
          <ScrollView
            ref={listRef}
            {...(Platform.OS === 'web' ? {} : { innerViewRef: innerRef })}
            style={styles.pointListScroll}
            contentContainerStyle={styles.pointList}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            accessibilityLabel={i18nT('map:components.MapPage.FiltersPanelRouteSection.tochki_marshruta_0250dc3a')}
            testID="route-builder-point-list-scroll"
            {...(Platform.OS === 'web' ? { tabIndex: 0 as const } : {})}
          >
            {renderRoutePointList(false)}
          </ScrollView>
        )
      ) : (
        <Text style={styles.hint}>{i18nT('trips:components.trips.planning.RouteBuilder.dobavte_pervuyu_tochku_marshruta_nizhe_d7cb9f9e')}</Text>
      )}
      {/* Добавление живёт вплотную к списку: раньше кнопка лежала в самом низу
          панели, за импортом и экспортом, и на телефоне до неё надо было
          прокрутить ~2000px. */}
      {addPointSection}
    </RouteStepBlock>
  );
}

const jumpStyles = StyleSheet.create({
  wrap: { gap: 6 },
  stopInput: { minHeight: Platform.OS === 'android' ? 48 : 44, paddingHorizontal: 10, borderWidth: 1, borderRadius: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { minHeight: Platform.OS === 'android' ? 48 : 44, justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderRadius: 8 },
});
