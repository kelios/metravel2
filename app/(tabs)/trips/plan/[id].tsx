import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import { useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import MapIcon from '@/components/MapPage/MapIcon';
import SegmentedControl from '@/components/MapPage/SegmentedControl';

import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import ImageCardMedia from '@/components/ui/ImageCardMedia';
import MiniCalendar from '@/components/calendar/MiniCalendar';
import RouteBuilder, { type RouteBuilderDisplayState } from '@/components/trips/planning/RouteBuilder';
// #2058: native-скролл к карте по `[⌖]` дня; web скроллит сам узел.
import PlannerPageScrollView from '@/components/trips/planning/PlannerPageScrollView';
// #1543: экран открывается на вкладке `route`, поэтому деревья вкладок
// «люди»/«экспорт»/«ещё» и панель редактирования владельца на первом кадре не
// рендерятся — на web они уезжают за async-границу (native-половина сплита
// подключает их синхронно).
import {
  PhotoUploadWithPreview,
  TripGamesKit,
  TripGearChecklist,
  TripPlanDescriptionEditor,
  TripPlanPeoplePanel,
  TripRatingPanel,
  TripReportForm,
  TripRouteExportMenu,
} from '@/components/trips/planning/tripPlanDeferredSections';
import { shouldRenderTripRouteExportMenu } from '@/components/trips/planning/tripRouteExport';
import TripPlanScreenHeader from '@/components/trips/planning/TripPlanScreenHeader';
import { buildTripDraftText } from '@/components/trips/planning/tripDraftText';
import { useIsScreenHeaderMobile } from '@/components/layout/ScreenHeaderContext';
import TripPlanCollapsibleText, {
  tripPlanTextCharsPerWidth,
} from '@/components/trips/planning/TripPlanCollapsibleText';
import TripPlanLinksBlock from '@/components/trips/planning/TripPlanLinksBlock';
import {
  hasUsableRouteGeometry,
  routablePreviewPoints,
} from '@/components/trips/planning/tripRoutePreview';
import TripsPageSeo from '@/components/trips/TripsPageSeo';
import {
  PLAN_STATUS_LABEL,
  TRANSPORT_ICON_NAME,
  TRANSPORT_LABEL,
  VISIBILITY_ICON_NAME,
  VISIBILITY_LABEL,
  formatTripDisplayDate,
  formatTripDateTime,
  isRouteApproximate,
  planStatusColor,
  routeSummaryLine,
  routingStateClaimsNotEnoughPoints,
} from '@/components/trips/planning/tripPlanFormatting';
import { getTripFallbackCover } from '@/components/trips/planning/tripFallbackCover';
import { isTripEndBeforeStart } from '@/utils/tripDateTime';
import { useDeletePlannedTrip, usePlannedTrip, useUpdatePlannedTrip } from '@/hooks/usePlannedTripsApi';
import { useResponsive } from '@/hooks/useResponsive';
import { useThemedColors } from '@/hooks/useTheme';
import { globalFocusStyles } from '@/styles/globalFocus';
import type { PlannedTrip, TripTransport, TripVisibility } from '@/api/plannedTrips';
import { ApiError } from '@/api/clientErrors';
import { translate as i18nT } from '@/i18n'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { readWebUrlQuery, replaceWebUrlQuery } from '@/utils/webUrlQuery';
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps'
import { getTabA11yProps, getTabListA11yProps } from '@/utils/a11yTabRoles';
import { useTranslation } from '@/i18n/LocaleProvider';
import {
  createStyles,
  PLANNER_CONTENT_HORIZONTAL_PADDING,
  PLANNER_DESCRIPTION_FONT_SIZE,
  PLANNER_INNER_MAX_WIDTH,
} from '@/components/trips/planning/plannedTripScreen.styles';
import { shellRouteMetadata } from '@/utils/seoRoutes/routeMetadata';
import { getTripsRouteSeo } from '@/components/trips/TripsPageSeo';

const DESCRIPTION_LINE_LIMIT_DESKTOP = 8;
const DESCRIPTION_LINE_LIMIT_MOBILE_COMPACT = 2;

const TRANSPORT_OPTIONS: TripTransport[] = ['car', 'bike', 'foot', 'public', 'mixed'];
// БЭК хранит только is_public (PlannedTripUpdateSerializer): 'followers' молча
// деградировал в «Личная» — не предлагаем, пока бэк не поддержит уровень.
const VISIBILITY_OPTIONS: TripVisibility[] = ['public', 'private'];

type PlannerTabKey = 'route' | 'people' | 'export' | 'more';

interface PlannerTab {
  key: PlannerTabKey;
  label: string;
  icon: string;
}

const PLANNER_TABS: PlannerTab[] = [
  { key: 'route', get label() { return i18nT('tripsStatic:app.tabs.trips.plan.id.marshrut_52518f7d') }, icon: 'map' },
  { key: 'people', get label() { return i18nT('tripsStatic:app.tabs.trips.plan.id.lyudi_ecd00897') }, icon: 'users' },
  { key: 'export', get label() { return i18nT('tripsStatic:app.tabs.trips.plan.id.eksport_89eec9f8') }, icon: 'download' },
  // #2101: «Ещё» — не меню, а панель отчёта, оценки и сборов; называем по содержимому.
  // Подпись зависит от статуса поездки: tabLabel().
  { key: 'more', get label() { return i18nT('tripsStatic:planner.tabs.prepare') }, icon: 'clipboard' },
];

const tabLabel = (tab: PlannerTab, tripStatus: PlannedTrip['status'] | undefined): string =>
  tab.key === 'more' && tripStatus === 'completed' ? i18nT('tripsStatic:planner.tabs.report') : tab.label;

// Форма берёт дату и время как есть: нормализация живёт на границе API
// (`utils/tripDateTime.ts`, #1313), поэтому `startDate` здесь уже локальный
// `YYYY-MM-DD`, а `startTime` — локальные часы или null.
const initialEditValues = (trip: PlannedTrip) => ({
  title: trip.title,
  description: trip.description,
  coverUrl: trip.coverUrl ?? '',
  startDate: trip.startDate,
  endDate: trip.endDate ?? '',
  startTime: trip.startTime ?? '',
  transport: trip.transport,
  visibility: trip.visibility,
  seatsTotal: String(trip.seatsTotal || 1),
});

export default function PlannedTripScreen() {
  const colors = useThemedColors();
  // Режим берётся из вьюпорта, а не из `Platform.OS`; до гидратации web остаётся
  // на широкой раскладке, иначе SSR-разметка и первый клиентский кадр расходятся.
  const { isHydrated, isMobile, isDesktop, width } = useResponsive();
  const compactTransport = isHydrated && isMobile;
  // Без мемоизации: `TRANSPORT_LABEL` — геттеры поверх активной локали, и
  // замороженный массив пережил бы смену языка.
  const transportSegments = TRANSPORT_OPTIONS.map((option) => ({
    key: option,
    label: TRANSPORT_LABEL[option],
    icon: TRANSPORT_ICON_NAME[option],
  }));
  const scrollBottomReserve = useScrollBottomPadding(24);
  const styles = useMemo(
    () => createStyles(colors, isMobile, scrollBottomReserve),
    [colors, isMobile, scrollBottomReserve],
  );
  const webDateInputStyle = useMemo<CSSProperties>(
    () => ({
      width: '100%',
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: colors.border,
      borderRadius: 12,
      padding: '10px 12px',
      color: colors.text,
      backgroundColor: colors.surface,
      fontSize: 14,
      lineHeight: '20px',
      outline: 'none',
      boxSizing: 'border-box',
    }),
    [colors],
  );
  const showRouteExportMenu = shouldRenderTripRouteExportMenu(Platform.OS);
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; edit?: string; section?: string | string[] }>();
  const tripId = Number(params.id);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // #2101: ошибка действий из «⋯» (печать, «Поделиться»); удаление — своя строка.
  const [actionError, setActionError] = useState<string | null>(null);
  // Правка и удаление на телефоне живут в строке экрана; до гидратации — desktop.
  const headerMobile = useIsScreenHeaderMobile();
  const [isEditing, setIsEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<ReturnType<typeof initialEditValues> | null>(null);
  const [editDatePickerVisible, setEditDatePickerVisible] = useState(false);
  const [editEndDatePickerVisible, setEditEndDatePickerVisible] = useState(false);
  const [coverUploadPending, setCoverUploadPending] = useState(false);
  const [activeTab, setActiveTab] = useState<PlannerTabKey>('route');
  const sectionParam = typeof params.section === 'string' ? params.section : undefined;
  const isCurrentWebPlanner = useCallback(() =>
    Platform.OS === 'web' && typeof window !== 'undefined'
    && Number.isSafeInteger(tripId)
    && window.location.pathname.replace(/\/$/, '') === `/trips/plan/${tripId}`, [tripId]);
  useEffect(() => {
    const readTab = (value: string | undefined) => PLANNER_TABS.find(tab => tab.key === value)?.key ?? 'route';
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      setActiveTab(readTab(sectionParam));
      return;
    }
    const sync = () => {
      if (!isCurrentWebPlanner()) return;
      const values = readWebUrlQuery()?.getAll('section') ?? [];
      const value = values.length === 1 ? values[0] : undefined;
      const next = readTab(value);
      setActiveTab(next);
      if (values.length > 0 && next === 'route') replaceWebUrlQuery({ section: null });
    };
    sync();
    const frame = window.requestAnimationFrame(sync);
    const onPopState = sync;
    window.addEventListener('popstate', onPopState);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('popstate', onPopState);
    };
  }, [tripId, sectionParam, isCurrentWebPlanner]);
  const selectTab = useCallback((tab: PlannerTabKey) => {
    setActiveTab(tab);
    if (isCurrentWebPlanner()) replaceWebUrlQuery({ section: tab === 'route' ? null : tab });
  }, [isCurrentWebPlanner]);
  const [liveRouteDisplay, setLiveRouteDisplay] = useState<(
    RouteBuilderDisplayState & { tripId: number }
  ) | null>(null);
  const persistedTransportRef = useRef<TripTransport | null>(null);
  const { t } = useTranslation();
  const { data: trip, isLoading, isError, error } = usePlannedTrip(
    Number.isFinite(tripId) ? tripId : null,
  );
  const deleteTrip = useDeletePlannedTrip();
  const updateTrip = useUpdatePlannedTrip();
  const fallbackCover = trip
    ? getTripFallbackCover({
        id: trip.id,
        startDate: trip.startDate,
        title: trip.title,
        transport: trip.transport,
        region: trip.region,
      })
    : null;
  // #1691: на телефоне вкладка «Маршрут» открывалась после 617px шапки —
  // обложка, описание и предупреждение о приблизительной линии уводили карту и
  // список точек за пределы первого экрана. На этой вкладке шапка сжимается до
  // опознавательной строки: обложка и описание возвращаются на любой другой
  // вкладке и в режиме правки поездки.
  const compactHeader = isMobile && activeTab === 'route' && !isEditing;
  // #2060: на desktop ограничения строк не было вовсе — длинное описание
  // (6 274 знака на проде) отодвигало вкладки на 2 116 px. Свёрнутое состояние
  // мобильной компактной шапки (#1844) не трогаем.
  const descriptionLineLimit = compactHeader
    ? DESCRIPTION_LINE_LIMIT_MOBILE_COMPACT
    : isMobile
      ? undefined
      : DESCRIPTION_LINE_LIMIT_DESKTOP;
  // Описание живёт в колонке `inner` (maxWidth 860) внутри `content` с боковыми
  // отступами: ширина текста — меньшее из двух, а не вьюпорт.
  const descriptionTextWidth = Math.min(
    width - 2 * PLANNER_CONTENT_HORIZONTAL_PADDING,
    PLANNER_INNER_MAX_WIDTH,
  );
  const descriptionCharsPerLine = !isMobile && descriptionTextWidth > 0
    ? tripPlanTextCharsPerWidth(descriptionTextWidth, PLANNER_DESCRIPTION_FONT_SIZE)
    : undefined;
  const coverUrl = typeof trip?.coverUrl === 'string' ? trip.coverUrl.trim() : '';
  const usesFallbackCover = Boolean(trip && coverUrl.length === 0);
  const displayCoverUrl = usesFallbackCover ? (fallbackCover?.uri ?? '') : coverUrl;

  const rawStateContradictsPointCount = Boolean(
    trip &&
      routablePreviewPoints(trip.route).length >= 2 &&
      routingStateClaimsNotEnoughPoints(trip.routingState),
  );
  const rawHealthyRouteMissingGeometry = Boolean(
    trip?.routingState &&
      !isRouteApproximate(trip.routingState) &&
      !hasUsableRouteGeometry(trip.routeGeometry),
  );
  const currentRouteDisplay = trip && liveRouteDisplay?.tripId === trip.id
    ? liveRouteDisplay
    : null;
  const headerRouteSummary = currentRouteDisplay
    ? currentRouteDisplay.summary
    : rawHealthyRouteMissingGeometry || rawStateContradictsPointCount
      ? null
      : trip?.routeSummary ?? null;
  const headerRoutingState = currentRouteDisplay
    ? currentRouteDisplay.routingState
    : rawHealthyRouteMissingGeometry || rawStateContradictsPointCount
      ? null
      : trip?.routingState ?? null;
  const headerDisplaySuppressed = currentRouteDisplay
    ? currentRouteDisplay.routablePointCount >= 2 &&
      headerRouteSummary == null &&
      headerRoutingState == null
    : rawHealthyRouteMissingGeometry || rawStateContradictsPointCount;
  const summaryLine = headerDisplaySuppressed ? '' : routeSummaryLine(headerRouteSummary);
  const routeApproximate = isRouteApproximate(headerRoutingState);
  const liveRouteTripId = trip?.id ?? null;

  const handleRouteDisplayStateChange = useCallback(
    (state: RouteBuilderDisplayState | null) => {
      if (state == null) {
        setLiveRouteDisplay(null);
        return;
      }
      if (liveRouteTripId != null) {
        setLiveRouteDisplay({ ...state, tripId: liveRouteTripId });
      }
    },
    [liveRouteTripId],
  );

  useEffect(() => {
    // Не сбрасывать значения при фоновых рефетчах открытой формы —
    // иначе refetchOnWindowFocus стирает несохранённый ввод.
    if (trip && !isEditing) setEditValues(initialEditValues(trip));
  }, [trip, isEditing]);

  useEffect(() => {
    if (!trip) return;
    const previousTransport = persistedTransportRef.current;
    persistedTransportRef.current = trip.transport;
    if (!isEditing || previousTransport == null || previousTransport === trip.transport) return;

    // RouteBuilder commits transport independently. Keep an already-open
    // metadata form aligned unless the user deliberately changed this field.
    setEditValues((current) => (
      current?.transport === previousTransport
        ? { ...current, transport: trip.transport }
        : current
    ));
  }, [isEditing, trip]);

  const editDeeplinkConsumedRef = useRef(false);
  useEffect(() => {
    // Deeplink ?edit=1 открывает панель один раз: без ref каждый рефетч trip
    // заново включал isEditing — панель «не закрывалась» после сохранения.
    if (trip && params.edit === '1' && !editDeeplinkConsumedRef.current) {
      editDeeplinkConsumedRef.current = true;
      setEditError(null);
      setIsEditing(true);
    }
  }, [params.edit, trip]);

  const handleDelete = () => {
    if (!trip) return;
    setDeleteError(null);
    deleteTrip.mutate(trip.id, {
      onSuccess: () => {
        setDeleteConfirmVisible(false);
        router.replace('/trips/my');
      },
      onError: () => {
        setDeleteError(i18nT('trips:app.tabs.trips.plan.id.ne_udalos_udalit_poezdku_poprobuyte_esche_ra_e7ed9e56'));
      },
    });
  };

  const handleStartEdit = () => {
    if (trip) setEditValues(initialEditValues(trip));
    setEditError(null);
    setCoverUploadPending(false);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    if (trip) setEditValues(initialEditValues(trip));
    setEditError(null);
    setEditDatePickerVisible(false);
    setEditEndDatePickerVisible(false);
    setCoverUploadPending(false);
    setIsEditing(false);
  };

  const handleEditStartDateSelect = (startDate: string) => {
    setEditValues((prev) => (prev ? { ...prev, startDate } : prev));
    setEditDatePickerVisible(false);
  };

  const handleEditEndDateSelect = (endDate: string) => {
    setEditValues((prev) => (prev ? { ...prev, endDate } : prev));
    setEditEndDatePickerVisible(false);
  };

  const handleSaveDetails = () => {
    if (!trip || !editValues || coverUploadPending) return;
    const title = editValues.title.trim();
    const startDate = editValues.startDate.trim();
    const seatsTotal = Number(editValues.seatsTotal);

    if (title.length < 3) {
      setEditError(i18nT('trips:app.tabs.trips.plan.id.nazvanie_dolzhno_byt_ne_koroche_3_simvolov_7818255f'));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      setEditError(i18nT('trips:app.tabs.trips.plan.id.data_dolzhna_byt_v_formate_gggg_mm_dd_e9eabe4e'));
      return;
    }
    const endDate = editValues.endDate.trim();
    if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      setEditError(i18nT('tripsStatic:tripCreate.validation.endDateFormat'));
      return;
    }
    if (endDate && isTripEndBeforeStart(startDate, endDate)) {
      setEditError(i18nT('tripsStatic:tripCreate.validation.endBeforeStart'));
      return;
    }
    if (editValues.startTime.trim() && !/^\d{2}:\d{2}$/.test(editValues.startTime.trim())) {
      setEditError(i18nT('trips:app.tabs.trips.plan.id.vremya_dolzhno_byt_v_formate_chch_mm_145c0e0b'));
      return;
    }
    if (!Number.isInteger(seatsTotal) || seatsTotal < 1 || seatsTotal > 50) {
      setEditError(i18nT('trips:app.tabs.trips.plan.id.ukazhite_ot_1_do_50_mest_b503c700'));
      return;
    }

    setEditError(null);
    updateTrip.mutate(
      {
        tripId: trip.id,
        title,
        description: editValues.description.trim(),
        startDate,
        endDate: endDate || null,
        startTime: editValues.startTime.trim() || null,
        transport: editValues.transport,
        visibility: editValues.visibility,
        seatsTotal,
        coverUrl: editValues.coverUrl.trim() || null,
      },
      {
        onSuccess: (updatedTrip) => {
          setEditValues(initialEditValues(updatedTrip));
          setEditDatePickerVisible(false);
          setEditEndDatePickerVisible(false);
          setIsEditing(false);
        },
        onError: () => {
          setEditError(i18nT('trips:app.tabs.trips.plan.id.ne_udalos_sohranit_izmeneniya_poprobuyte_esc_2fe4ab76'));
        },
      },
    );
  };

  return (
    <>
      <TripsPageSeo
        canonicalPath={Number.isFinite(tripId) ? `/trips/plan/${tripId}` : '/trips/my'}
        fallbackTitle="plan"
        label={trip?.title}
      />
      {trip ? (
        <TripPlanScreenHeader
          trip={trip}
          onEdit={handleStartEdit}
          onDelete={() => setDeleteConfirmVisible(true)}
          onShowExport={() => selectTab('export')}
          onActionError={setActionError}
        />
      ) : null}
      <PlannerPageScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          {isLoading ? (
            <ActivityIndicator style={styles.loader} />
          ) : isError || !trip ? (
            <Text style={styles.error}>
              {error instanceof ApiError && error.status === 429
                ? t('errorsStatic:api.misc.tooManyAttempts')
                : error instanceof ApiError && error.status === 404
                  ? t('trips:components.trips.PublicTripDetail.poezdka_ne_naydena_9fc200e6')
                  : t('trips:app.tabs.trips.plan.id.ne_udalos_zagruzit_poezdku_b321e113')}
            </Text>
          ) : (
            <>
            {/* ── Compact header: identity + route status at a glance ── */}
            {compactHeader ? null : (
            <View style={styles.cover} testID="trip-plan-cover">
              <ImageCardMedia
                src={displayCoverUrl}
                alt={trip.title}
                height={isMobile ? 132 : 188}
                fit="cover"
                blurBackground={false}
                borderRadius={12}
                optimizeWeb={!usesFallbackCover}
                placeholderSrc={usesFallbackCover ? fallbackCover?.uri : undefined}
                recyclingKey={usesFallbackCover ? fallbackCover?.key : displayCoverUrl}
                showImmediately={usesFallbackCover}
                showLoadingIndicator={!usesFallbackCover}
              />
            </View>
            )}

            <View style={styles.header}>
              <View style={styles.badgeRow}>
                <View
                  style={[styles.badge, { backgroundColor: planStatusColor(trip.status, colors) }]}
                >
                  <Text style={styles.badgeText}>{PLAN_STATUS_LABEL[trip.status]}</Text>
                </View>
                <View style={styles.metaChip}>
                  <MapIcon
                    name={TRANSPORT_ICON_NAME[trip.transport]}
                    size={14}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.metaChipText}>{TRANSPORT_LABEL[trip.transport]}</Text>
                </View>
                <View style={styles.metaChip}>
                  <Feather
                    name={VISIBILITY_ICON_NAME[trip.visibility] as never}
                    size={12}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.metaChipText}>{VISIBILITY_LABEL[trip.visibility]}</Text>
                </View>
              </View>

              {/* Телефон: заголовок один раз — в строке экрана (useScreenHeader). */}
              {headerMobile ? null : (
                <Text style={styles.title} {...SCREEN_HEADER_DESKTOP_PROPS}>{trip.title}</Text>
              )}
              <Text style={styles.meta}>
                {formatTripDateTime(trip.startDate, trip.startTime, trip.endDate)} · {trip.organizer.name}
              </Text>

              {summaryLine ? (
                <View
                  style={[styles.summaryPill, routeApproximate && styles.summaryPillWarning]}
                  testID="trip-plan-summary"
                >
                  <Feather
                    name={routeApproximate ? 'alert-triangle' : 'navigation'}
                    size={14}
                    color={routeApproximate ? colors.warningDark : colors.primaryDark}
                  />
                  <Text
                    style={[styles.summaryPillText, routeApproximate && styles.summaryPillTextWarning]}
                    // #2056: «… · Переезды K км · N остановок» на 390 в одну строку
                    // не помещается — вторая строка вместо обрезанного числа остановок.
                    numberOfLines={2}
                  >
                    {summaryLine}
                  </Text>
                </View>
              ) : null}

              {trip.description ? (
                <>
                  {/* #1844: под компактной шапкой описание обрезается до двух
                      строк, поэтому обёртка добавляет к нему кнопку «Показать
                      полностью» — иначе логистика внутри текста доступна только
                      обходным переключением вкладки. #2060: desktop — 8 строк. */}
                  <TripPlanCollapsibleText
                    text={trip.description}
                    style={styles.description}
                    linkStyle={styles.descriptionLink}
                    numberOfLines={descriptionLineLimit}
                    charsPerLine={descriptionCharsPerLine}
                    testID="trip-plan-description"
                  />
                  {/* Блок ссылок остаётся и под компактной шапкой: он сам
                      компактный и без ссылок отдаёт null, а ссылка ниже второй
                      строки описания иначе была бы недостижима (#1494). */}
                  <TripPlanLinksBlock text={trip.description} />
                </>
              ) : null}

              {/* #2101: на телефоне правка — иконка в строке экрана, удаление — пункт
                  «⋯»; полноширинных кнопок в теле нет. Desktop: кнопки с подписями. */}
              {trip.isOwner && !headerMobile ? (
                <View style={styles.ownerActions} {...SCREEN_HEADER_DESKTOP_PROPS}>
                  <ButtonGroup>
                    <Button
                      label={i18nT('trips:app.tabs.trips.plan.id.redaktirovat_poezdku_535ddda6')}
                      variant="secondary"
                      onPress={handleStartEdit}
                      icon={<Feather name="edit-2" size={16} color={colors.primaryDark} />}
                      testID="trip-plan-edit"
                    />
                    <Button
                      label={i18nT('trips:app.tabs.trips.plan.id.udalit_poezdku_32f59a60')}
                      variant="danger"
                      onPress={() => setDeleteConfirmVisible(true)}
                      loading={deleteTrip.isPending}
                      disabled={deleteTrip.isPending}
                      icon={<Feather name="trash-2" size={16} color={colors.textOnPrimary} />}
                      testID="trip-plan-delete"
                    />
                  </ButtonGroup>
                </View>
              ) : null}
              {deleteError ? (
                <Text style={styles.deleteError} testID="trip-plan-delete-error">
                  {deleteError}
                </Text>
              ) : null}
              {actionError ? (
                <Text style={styles.deleteError} testID="trip-plan-action-error">
                  {actionError}
                </Text>
              ) : null}
            </View>

            {/* Owner-only metadata editor. It also opens from the ?edit=1 deeplink. */}
            {trip.isOwner && isEditing && editValues ? (
              <View style={styles.editPanel} testID="trip-plan-edit-panel">
                <Text style={styles.editHeading}>{i18nT('trips:app.tabs.trips.plan.id.redaktirovat_poezdku_535ddda6')}</Text>

                <Text style={styles.label}>{i18nT('trips:app.tabs.trips.plan.id.nazvanie_f2800d8b')}</Text>
                <TextInput
                  value={editValues.title}
                  onChangeText={(title) => setEditValues((prev) => prev ? { ...prev, title } : prev)}
                  placeholder={i18nT('trips:app.tabs.trips.plan.id.nazvanie_poezdki_859baf33')}
                  placeholderTextColor={colors.textMuted}
                  editable={!updateTrip.isPending}
                  style={styles.input}
                  testID="trip-plan-edit-title"
                />

                <Suspense fallback={<ActivityIndicator style={styles.loader} testID="trip-plan-edit-description-loading" />}>
                  <TripPlanDescriptionEditor
                    value={editValues.description}
                    onChangeText={(description) => setEditValues((prev) => prev ? { ...prev, description } : prev)}
                    label={i18nT('trips:app.tabs.trips.plan.id.opisanie_c32c01de')}
                    placeholder={i18nT('trips:app.tabs.trips.plan.id.opisanie_poezdki_ssylki_detali_dlya_uchastni_e1269600')}
                    editable={!updateTrip.isPending}
                    // #2911: черновик по сохранённому маршруту, датам и транспорту поездки.
                    aiDraftPlanText={buildTripDraftText({ ...trip, title: editValues.title })}
                  />
                </Suspense>

                <Text style={styles.label}>{i18nT('trips:app.tabs.trips.plan.id.oblozhka_6b408e05')}</Text>
                <View style={styles.coverUpload} testID="trip-plan-edit-cover">
                  <Suspense fallback={<ActivityIndicator style={styles.loader} testID="trip-plan-edit-cover-loading" />}>
                    <PhotoUploadWithPreview
                      collection="plannedTripCover"
                      idTravel={String(trip.id)}
                      oldImage={editValues.coverUrl || null}
                      onUpload={(coverUrl) =>
                        setEditValues((prev) => (prev ? { ...prev, coverUrl } : prev))
                      }
                      onRequestRemove={() =>
                        setEditValues((prev) => (prev ? { ...prev, coverUrl: '' } : prev))
                      }
                      onUploadStateChange={setCoverUploadPending}
                      placeholder={i18nT('trips:app.tabs.trips.plan.id.peretaschite_foto_oblozhki_2f8bb316')}
                      maxSizeMB={10}
                      disabled={updateTrip.isPending}
                    />
                  </Suspense>
                  <Text style={styles.coverUploadHint}>
                    {i18nT('trips:app.tabs.trips.plan.id.foto_budet_prikrepleno_k_poezdke_posle_zagru_1d3589b9')}</Text>
                </View>

                <View style={styles.formRow}>
                  <View style={styles.formCol}>
                    <Text style={styles.label}>{i18nT('trips:app.tabs.trips.plan.id.data_efe4aaba')}</Text>
                    {Platform.OS === 'web' ? (
                      <input
                        type="date"
                        value={editValues.startDate}
                        onChange={(event) => setEditValues((prev) => prev ? { ...prev, startDate: event.currentTarget.value } : prev)}
                        aria-label={i18nT('trips:app.tabs.trips.plan.id.data_poezdki_d9833760')}
                        data-testid="trip-plan-edit-start-date"
                        disabled={updateTrip.isPending}
                        style={webDateInputStyle}
                      />
                    ) : (
                      <>
                        <Pressable
                          onPress={() => setEditDatePickerVisible(true)}
                          disabled={updateTrip.isPending}
                          accessibilityRole="button"
                          accessibilityLabel={i18nT('trips:app.tabs.trips.plan.id.vybrat_datu_poezdki_3861ee98')}
                          accessibilityHint={i18nT('trips:app.tabs.trips.plan.id.otkroet_kalendar_vybora_daty_b8c5a057')}
                          style={[styles.datePickerTrigger, globalFocusStyles.focusable]}
                          testID="trip-plan-edit-start-date"
                        >
                          <Feather name="calendar" size={16} color={colors.primary} />
                          <Text
                            style={styles.datePickerText}
                            numberOfLines={1}
                            testID="trip-plan-edit-start-date-value"
                          >
                            {formatTripDisplayDate(editValues.startDate)}
                          </Text>
                        </Pressable>
                        <Modal
                          visible={editDatePickerVisible}
                          transparent
                          animationType="fade"
                          onRequestClose={() => setEditDatePickerVisible(false)}
                          statusBarTranslucent
                        >
                          <Pressable
                            style={styles.datePickerOverlay}
                            onPress={() => setEditDatePickerVisible(false)}
                            accessible={false}
                            testID="trip-plan-edit-date-picker-backdrop"
                          >
                            <Pressable
                              style={styles.datePickerSheet}
                              onPress={() => undefined}
                              accessible={false}
                              testID="trip-plan-edit-date-picker"
                            >
                              <View style={styles.datePickerHeader}>
                                <View style={styles.datePickerTitleRow}>
                                  <Feather name="calendar" size={18} color={colors.primary} />
                                  <Text style={styles.datePickerTitle}>{i18nT('trips:app.tabs.trips.plan.id.data_poezdki_d9833760')}</Text>
                                </View>
                                <Text style={styles.datePickerHint}>
                                  {i18nT('trips:app.tabs.trips.plan.id.vyberite_den_v_kalendare_otmena_ne_izmenit_t_6991c409')}</Text>
                              </View>
                              <View style={styles.datePickerCalendar}>
                                <MiniCalendar
                                  entries={[]}
                                  selectedDate={editValues.startDate || null}
                                  focusDate={editValues.startDate || undefined}
                                  onDayPress={handleEditStartDateSelect}
                                  accentColor={colors.primary}
                                  accentSoftColor={colors.primaryLight}
                                />
                              </View>
                              <Button
                                label={i18nT('common:action.cancel')}
                                onPress={() => setEditDatePickerVisible(false)}
                                variant="secondary"
                                fullWidth
                                testID="trip-plan-edit-start-date-cancel"
                              />
                            </Pressable>
                          </Pressable>
                        </Modal>
                      </>
                    )}
                  </View>
                  <View style={styles.formCol}>
                    <Text style={styles.label}>{i18nT('trips:app.tabs.trips.plan.id.vremya_a8a7d6ef')}</Text>
                    <TextInput
                      value={editValues.startTime}
                      onChangeText={(startTime) => setEditValues((prev) => prev ? { ...prev, startTime } : prev)}
                      placeholder="08:00"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      editable={!updateTrip.isPending}
                      style={styles.input}
                      testID="trip-plan-edit-start-time"
                    />
                  </View>
                </View>

                {/* #1838: конец поездки — отдельная строка под датой и временем;
                    третьей колонкой он не помещается на мобильной ширине. */}
                <View style={styles.formCol}>
                  <Text style={styles.label}>
                    {i18nT('tripsStatic:tripCreate.endDateLabel')}
                  </Text>
                  {Platform.OS === 'web' ? (
                    /* Очистка не отдаётся встроенному контролу: в мобильном
                       Safari он не даёт стереть дату, и заданный конец стал бы
                       неудаляемым. Тот же аффорданс, что на native. */
                    <View style={styles.endDateRow}>
                      <input
                        type="date"
                        value={editValues.endDate}
                        min={editValues.startDate || undefined}
                        onChange={(event) => setEditValues((prev) => prev ? { ...prev, endDate: event.currentTarget.value } : prev)}
                        aria-label={i18nT('tripsStatic:tripCreate.endDateLabel')}
                        data-testid="trip-plan-edit-end-date"
                        disabled={updateTrip.isPending}
                        style={webDateInputStyle}
                      />
                      {editValues.endDate ? (
                        <Pressable
                          onPress={() => setEditValues((prev) => prev ? { ...prev, endDate: '' } : prev)}
                          disabled={updateTrip.isPending}
                          accessibilityRole="button"
                          accessibilityLabel={i18nT('tripsStatic:tripCreate.endDateClear')}
                          style={[styles.endDateClear, globalFocusStyles.focusable]}
                          testID="trip-plan-edit-end-date-clear"
                        >
                          <Feather name="x" size={16} color={colors.textSecondary} />
                        </Pressable>
                      ) : null}
                    </View>
                  ) : (
                    <>
                      <View style={styles.endDateRow}>
                        <Pressable
                          onPress={() => setEditEndDatePickerVisible(true)}
                          disabled={updateTrip.isPending}
                          accessibilityRole="button"
                          accessibilityLabel={i18nT('tripsStatic:tripCreate.endDatePick')}
                          accessibilityHint={i18nT('trips:app.tabs.trips.plan.id.otkroet_kalendar_vybora_daty_b8c5a057')}
                          style={[styles.datePickerTrigger, styles.endDateTrigger, globalFocusStyles.focusable]}
                          testID="trip-plan-edit-end-date"
                        >
                          <Feather name="calendar" size={16} color={colors.primary} />
                          <Text
                            style={[
                              styles.datePickerText,
                              !editValues.endDate && styles.datePickerPlaceholder,
                            ]}
                            numberOfLines={1}
                            testID="trip-plan-edit-end-date-value"
                          >
                            {editValues.endDate
                              ? formatTripDisplayDate(editValues.endDate)
                              : i18nT('tripsStatic:tripCreate.endDateEmpty')}
                          </Text>
                        </Pressable>
                        {editValues.endDate ? (
                          <Pressable
                            onPress={() => setEditValues((prev) => prev ? { ...prev, endDate: '' } : prev)}
                            disabled={updateTrip.isPending}
                            accessibilityRole="button"
                            accessibilityLabel={i18nT('tripsStatic:tripCreate.endDateClear')}
                            style={[styles.endDateClear, globalFocusStyles.focusable]}
                            testID="trip-plan-edit-end-date-clear"
                          >
                            <Feather name="x" size={16} color={colors.textSecondary} />
                          </Pressable>
                        ) : null}
                      </View>
                      <Modal
                        visible={editEndDatePickerVisible}
                        transparent
                        animationType="fade"
                        onRequestClose={() => setEditEndDatePickerVisible(false)}
                        statusBarTranslucent
                      >
                        <Pressable
                          style={styles.datePickerOverlay}
                          onPress={() => setEditEndDatePickerVisible(false)}
                          accessible={false}
                          testID="trip-plan-edit-end-date-picker-backdrop"
                        >
                          <Pressable
                            style={styles.datePickerSheet}
                            onPress={() => undefined}
                            accessible={false}
                            testID="trip-plan-edit-end-date-picker"
                          >
                            <View style={styles.datePickerHeader}>
                              <View style={styles.datePickerTitleRow}>
                                <Feather name="calendar" size={18} color={colors.primary} />
                                <Text style={styles.datePickerTitle}>
                                  {i18nT('tripsStatic:tripCreate.endDateLabel')}
                                </Text>
                              </View>
                              <Text style={styles.datePickerHint}>
                                {i18nT('trips:app.tabs.trips.plan.id.vyberite_den_v_kalendare_otmena_ne_izmenit_t_6991c409')}</Text>
                            </View>
                            <View style={styles.datePickerCalendar}>
                              <MiniCalendar
                                entries={[]}
                                selectedDate={editValues.endDate || null}
                                focusDate={editValues.endDate || editValues.startDate || undefined}
                                onDayPress={handleEditEndDateSelect}
                                accentColor={colors.primary}
                                accentSoftColor={colors.primaryLight}
                              />
                            </View>
                            <Button
                              label={i18nT('common:action.cancel')}
                              onPress={() => setEditEndDatePickerVisible(false)}
                              variant="secondary"
                              fullWidth
                              testID="trip-plan-edit-end-date-cancel"
                            />
                          </Pressable>
                        </Pressable>
                      </Modal>
                    </>
                  )}
                </View>

                {/* Пять подписанных чипов вставали на телефоне в четыре ряда
                    (отзыв TestFlight 1.0.5 (8): «сделала бы компактнее, с
                    мобильной версии только иконки каким транспортом»). На узкой
                    ширине — тот же icon-only ряд, что и в форме создания
                    поездки: одинаковый выбор не должен выглядеть по-разному на
                    двух экранах. Название выбранного варианта уходит в строку
                    заголовка, у каждого сегмента остаётся человеческое
                    accessibilityLabel. */}
                <View style={styles.labelRow}>
                  <Text style={styles.label}>{i18nT('trips:app.tabs.trips.plan.id.transport_dd5df49c')}</Text>
                  {compactTransport ? (
                    <Text style={styles.labelValue} numberOfLines={1}>
                      {TRANSPORT_LABEL[editValues.transport]}
                    </Text>
                  ) : null}
                </View>
                {compactTransport ? (
                  <View testID="trip-plan-edit-transport">
                    <SegmentedControl
                      options={transportSegments}
                      value={editValues.transport}
                      onChange={(key) => setEditValues((prev) => prev ? { ...prev, transport: key as TripTransport } : prev)}
                      accessibilityLabel={i18nT('trips:app.tabs.trips.plan.id.transport_dd5df49c')}
                      compact
                      dense
                      noOuterMargins
                      minTouchHeight={44}
                      iconOnly
                    />
                  </View>
                ) : (
                  <View style={styles.optionRow}>
                    {TRANSPORT_OPTIONS.map((option) => {
                      const active = editValues.transport === option;
                      return (
                        <Button
                          key={option}
                          label={TRANSPORT_LABEL[option]}
                          variant={active ? 'primary' : 'secondary'}
                          size="sm"
                          disabled={updateTrip.isPending}
                          onPress={() => setEditValues((prev) => prev ? { ...prev, transport: option } : prev)}
                          icon={
                            <MapIcon
                              name={TRANSPORT_ICON_NAME[option]}
                              size={16}
                              color={active ? colors.textOnPrimary : colors.primaryDark}
                            />
                          }
                          testID={`trip-plan-edit-transport-${option}`}
                        />
                      );
                    })}
                  </View>
                )}

                <Text style={styles.label}>{i18nT('trips:app.tabs.trips.plan.id.vidimost_bf1dd24d')}</Text>
                <View style={styles.optionRow}>
                  {VISIBILITY_OPTIONS.map((option) => (
                    <Button
                      key={option}
                      label={VISIBILITY_LABEL[option]}
                      variant={editValues.visibility === option ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={updateTrip.isPending}
                      onPress={() => setEditValues((prev) => prev ? { ...prev, visibility: option } : prev)}
                      testID={`trip-plan-edit-visibility-${option}`}
                    />
                  ))}
                </View>

                <Text style={styles.label}>{i18nT('trips:app.tabs.trips.plan.id.mest_a8c84414')}</Text>
                <TextInput
                  value={editValues.seatsTotal}
                  onChangeText={(seatsTotal) => setEditValues((prev) => prev ? { ...prev, seatsTotal: seatsTotal.replace(/[^0-9]/g, '') } : prev)}
                  placeholder="4"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  editable={!updateTrip.isPending}
                  style={styles.input}
                  testID="trip-plan-edit-seats"
                />

                {editError ? (
                  <Text style={styles.editError} testID="trip-plan-edit-error">
                    {editError}
                  </Text>
                ) : null}

                <ButtonGroup style={styles.editActions}>
                  <Button
                    label={i18nT('common:action.close')}
                    onPress={handleCancelEdit}
                    variant="ghost"
                    disabled={updateTrip.isPending || coverUploadPending}
                    testID="trip-plan-edit-cancel"
                  />
                  <Button
                    label={i18nT('trips:app.tabs.trips.plan.id.sohranit_izmeneniya_ca17c0aa')}
                    onPress={handleSaveDetails}
                    loading={updateTrip.isPending}
                    disabled={updateTrip.isPending || coverUploadPending}
                    testID="trip-plan-edit-save"
                  />
                </ButtonGroup>
              </View>
            ) : null}

            {/* ── Workspace tabs: turn the long stack into a planning workspace ── */}
            <View style={styles.tabBar} testID="trip-plan-tabs" {...getTabListA11yProps()}>
              {PLANNER_TABS.map((tabItem) => {
                const active = tabItem.key === activeTab;
                return (
                  <Pressable
                    key={tabItem.key}
                    {...getTabA11yProps(active)}
                    accessibilityLabel={tabLabel(tabItem, trip.status)}
                    onPress={() => selectTab(tabItem.key)}
                    style={[styles.tab, active && styles.tabActive]}
                    testID={`trip-plan-tab-${tabItem.key}`}
                  >
                    <Feather
                      name={tabItem.icon as never}
                      size={16}
                      color={active ? colors.primaryDark : colors.textSecondary}
                    />
                    <Text
                      style={[styles.tabText, active && styles.tabTextActive]}
                      numberOfLines={1}
                    >
                      {tabLabel(tabItem, trip.status)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {activeTab === 'route' ? (
              <View
                style={[styles.panel, isDesktop && styles.panelRouteWide]}
                testID="trip-plan-panel-route"
                {...SCREEN_CONTENT_FIRST_PROPS}
              >
                {/* #1495/#1691: на телефоне карта — главный элемент вкладки: она
                    идёт первым блоком, панель маршрута лежит обычным контентом
                    под ней. Раскладку выбирает экран, а не RouteBuilder: так
                    desktop и тесты остаются на стеке. */}
                <RouteBuilder
                  trip={trip}
                  layout={isMobile ? 'mapFirst' : 'stack'}
                  onDisplayStateChange={handleRouteDisplayStateChange}
                />
              </View>
            ) : null}

            {activeTab === 'people' ? (
              <View style={styles.panel} testID="trip-plan-panel-people">
                <Suspense fallback={<ActivityIndicator style={styles.loader} testID="trip-plan-panel-people-loading" />}>
                  <TripPlanPeoplePanel trip={trip} />
                </Suspense>
              </View>
            ) : null}

            {activeTab === 'export' ? (
              <View style={styles.panel} testID="trip-plan-panel-export">
                {showRouteExportMenu ? (
                  <View testID="trip-plan-route-export-section">
                    <Suspense fallback={<ActivityIndicator style={styles.loader} testID="trip-plan-panel-export-loading" />}>
                      <TripRouteExportMenu trip={trip} />
                    </Suspense>
                  </View>
                ) : (
                  <Text style={styles.panelHint} testID="trip-plan-export-unavailable">
                    {i18nT('trips:app.tabs.trips.plan.id.eksport_marshruta_dostupen_v_veb_versii_i_mo_23033c52')}</Text>
                )}
              </View>
            ) : null}

            {activeTab === 'more' ? (
              <View style={styles.panel} testID="trip-plan-panel-more">
                <Suspense fallback={<ActivityIndicator style={styles.loader} testID="trip-plan-panel-more-loading" />}>
                  <TripReportForm trip={trip} />
                  {trip.status === 'completed' ? <TripRatingPanel trip={trip} /> : null}
                  <TripGearChecklist trip={trip} />
                  <TripGamesKit trip={trip} />
                </Suspense>
              </View>
            ) : null}

            <ConfirmDialog
              visible={deleteConfirmVisible}
              onClose={() => setDeleteConfirmVisible(false)}
              onConfirm={handleDelete}
              title={i18nT('trips:app.tabs.trips.plan.id.udalit_poezdku_0d7713a2')}
              message={i18nT('trips:app.tabs.trips.plan.id.poezdka_ischeznet_iz_kataloga_i_vashih_sozda_6e60ee80')}
              confirmText={i18nT('common:action.delete')}
              cancelText={i18nT('trips:app.tabs.trips.plan.id.ostavit_1f797003')}
              confirmTestID="trip-plan-delete-confirm"
              cancelTestID="trip-plan-delete-cancel"
            />
            </>
          )}
        </View>
      </PlannerPageScrollView>
    </>
  );
}

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  return shellRouteMetadata({ title: getTripsRouteSeo('plan').title });
}
