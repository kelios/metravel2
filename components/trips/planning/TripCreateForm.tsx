// components/trips/planning/TripCreateForm.tsx
// Форма создания запланированной поездки (Sprint 13 / блок D): заголовок, описание,
// дата/время старта, транспорт, видимость, число мест и стартовая точка маршрута.
import React, { useId, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import Button from '@/components/ui/Button';
import MiniCalendar from '@/components/calendar/MiniCalendar';
import ConsentCheckbox from '@/components/legal/ConsentCheckbox';
import { useActionConsent } from '@/hooks/useActionConsent';
import { CONSENT_TYPES } from '@/utils/actionConsent';
import type {
  CreateTripInput,
  PlannedTrip,
  RoutePoint,
  TripTransport,
  TripVisibility,
} from '@/api/plannedTrips';
import { useCreateTrip } from '@/hooks/usePlannedTripsApi';
import { TripRouteDraftNotice, useTripRouteDraftSave } from '@/components/trips/planning/TripRouteDraftNotice';
import MapIcon from '@/components/MapPage/MapIcon';
import SegmentedControl from '@/components/MapPage/SegmentedControl';
import { useResponsive } from '@/hooks/useResponsive';
import {
  TRANSPORT_ICON_NAME,
  TRANSPORT_LABEL,
  VISIBILITY_HINT,
  VISIBILITY_LABEL,
  formatTripDisplayDate,
} from '@/components/trips/planning/tripPlanFormatting';
import { isTripEndBeforeStart, parseTripDateTime } from '@/utils/tripDateTime';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { getDefaultTripStartDate, type TripPlanPrefill } from '@/utils/tripPlanLinks';
import { moveMapChoiceFocus } from '@/components/MapPage/mapChoiceKeyboard';
import { webAccessibilityProps, webViewKeyboardProps } from '@/utils/webProps';
import { globalFocusStyles } from '@/styles/globalFocus';
import { translate as i18nT } from '@/i18n'


interface Props {
  plannerEntryId?: string;
  /** `routeSaved` — точки черновика маршрута сохранены (либо черновика не было). */
  onCreated?: (trip: PlannedTrip, routeSaved: boolean) => void;
  initialValues?: TripPlanPrefill;
  /** Точки, которые встанут в маршрут сразу после создания поездки (#3298 — план ассистента, #3416 — материал). */
  routeDraft?: readonly RoutePoint[];
}

const TRANSPORT_OPTIONS: TripTransport[] = ['car', 'bike', 'foot', 'public', 'mixed'];
// БЭК хранит только is_public: 'followers' молча деградировал в «Личная» —
// не предлагаем, пока бэк не поддержит уровень видимости.
const VISIBILITY_OPTIONS: TripVisibility[] = ['public', 'private'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isValidSeats = (value: string | undefined) => {
  const raw = value?.trim() ?? '';
  return /^\d+$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 50;
};
const TIME_RE = /^\d{2}:\d{2}$/;
const isValidStartTime = (value: string | undefined) => {
  const raw = value?.trim() ?? '';
  // Validate clock fields through the shared trip parser independently of date/DST.
  return !raw || (TIME_RE.test(raw) && parseTripDateTime(`2000-01-01T${raw}:00Z`) !== null);
};
export const formatTripCreateDisplayDate = formatTripDisplayDate;

interface FormValues {
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  startTime: string;
  transport: TripTransport;
  visibility: TripVisibility;
  seatsTotal: string;
  startPointName: string;
  startLat: string;
  startLng: string;
  createTelegramGroup: boolean;
}

type YupModule = typeof import('@/utils/yupVendor');
let yupPromise: Promise<YupModule> | null = null;

const createSchema = async () => {
  yupPromise ??= Promise.resolve(import('@/utils/yupVendor'));
  const yup = await yupPromise;
  return yup.object({
  title: yup
    .string()
    .trim()
    .required(i18nT('tripsStatic:tripCreate.validation.titleRequired'))
    .min(3, i18nT('tripsStatic:tripCreate.validation.titleMin')),
  description: yup.string().trim(),
  startDate: yup
    .string()
    .trim()
    .required(i18nT('tripsStatic:tripCreate.validation.startDateRequired'))
    .matches(DATE_RE, i18nT('tripsStatic:tripCreate.validation.startDateFormat'))
    .test('valid-date', i18nT('tripsStatic:tripCreate.validation.startDateInvalid'), (value) =>
      parseTripDateTime(value) != null,
    ),
  endDate: yup
    .string()
    .trim()
    .test('end-format', i18nT('tripsStatic:tripCreate.validation.endDateFormat'), (value) =>
      !value ? true : DATE_RE.test(value),
    )
    .test('end-valid', i18nT('tripsStatic:tripCreate.validation.endDateInvalid'), (value) =>
      !value ? true : parseTripDateTime(value) != null,
    )
    // Сравнение живёт в `utils/tripDateTime.ts`: разбирать дату второй раз
    // здесь запрещает regression control #1313.
    .test(
      'end-after-start',
      i18nT('tripsStatic:tripCreate.validation.endBeforeStart'),
      function endAfterStart(value) {
        if (!value) return true;
        return !isTripEndBeforeStart(this.parent?.startDate, value);
      },
    ),
  startTime: yup
    .string()
    .trim()
    .test('valid-time', i18nT('tripsStatic:tripCreate.validation.startTimeFormat'), isValidStartTime),
  transport: yup.string().oneOf(TRANSPORT_OPTIONS).required(),
  visibility: yup.string().oneOf(VISIBILITY_OPTIONS).required(),
  seatsTotal: yup
    .string()
    .trim()
    .required(i18nT('tripsStatic:tripCreate.validation.seatsRequired'))
    .test('valid-seats', i18nT('tripsStatic:tripCreate.validation.seatsRange'), isValidSeats),
  startPointName: yup.string().trim(),
  createTelegramGroup: yup.boolean().default(false),
  startLat: yup
    .string()
    .trim()
    .test('valid-lat', i18nT('tripsStatic:tripCreate.validation.latitudeRange'), (value) => {
      if (!value) return true;
      const n = Number(value);
      return Number.isFinite(n) && n >= -90 && n <= 90;
    }),
  startLng: yup
    .string()
    .trim()
    .test('valid-lng', i18nT('tripsStatic:tripCreate.validation.longitudeRange'), (value) => {
      if (!value) return true;
      const n = Number(value);
      return Number.isFinite(n) && n >= -180 && n <= 180;
    }),
  });
};

const isYupValidationError = (
  error: unknown,
): error is { name: 'ValidationError'; inner: Array<{ path?: string; message: string }> } =>
  Boolean(
    error &&
      typeof error === 'object' &&
      (error as { name?: string }).name === 'ValidationError' &&
      Array.isArray((error as { inner?: unknown }).inner),
  );

const FIELD_ERROR_ORDER: (keyof FormValues)[] = [
  'title',
  'startDate',
  'endDate',
  'startTime',
  'seatsTotal',
  'startLat',
  'startLng',
];

const buildStartPoint = (values: FormValues): RoutePoint | null => {
  const name = values.startPointName.trim();
  if (!name) return null;
  const lat = values.startLat.trim();
  const lng = values.startLng.trim();
  const coordinates: [number, number] | null =
    lat && lng ? [Number(lng), Number(lat)] : null;
  return {
    id: 'start',
    type: 'place',
    name,
    coordinates,
    placeId: null,
    description: null,
  };
};

function TripCreateForm({ onCreated, initialValues, routeDraft, plannerEntryId }: Props) {
  const labelId = useId();
  const [suggestedDate, setSuggestedDate] = useState(initialValues?.startDate == null || initialValues?.startDateSuggested === true);
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // Режим берётся из вьюпорта, а не из `Platform.OS`: mobile web, Android и
  // iPhone обязаны получить один и тот же ряд (mobile parity, `docs/RULES.md`).
  // До гидратации web остаётся на широкой раскладке — иначе SSR-разметка и
  // первый клиентский кадр расходятся.
  const { isHydrated, isMobile } = useResponsive();
  const compactTransport = isHydrated && isMobile;
  // Без мемоизации: `TRANSPORT_LABEL` — геттеры поверх активной локали, и
  // замороженный массив пережил бы смену языка.
  const transportOptions = TRANSPORT_OPTIONS.map((option) => ({
    key: option,
    label: TRANSPORT_LABEL[option],
    icon: TRANSPORT_ICON_NAME[option],
  }));
  const webDateInputStyle = useMemo<React.CSSProperties>(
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
  const create = useCreateTrip(plannerEntryId);
  const routeSave = useTripRouteDraftSave(routeDraft, onCreated);
  const consent = useActionConsent(CONSENT_TYPES.TRIP_ORGANIZER);

  const [values, setValues] = useState<FormValues>({
    title: initialValues?.title ?? '',
    description: initialValues?.description ?? '',
    startDate: initialValues?.startDate ?? getDefaultTripStartDate(),
    endDate: initialValues?.endDate ?? '',
    startTime: '',
    transport: 'car',
    visibility: 'public',
    seatsTotal: '4',
    startPointName: '',
    startLat: '',
    startLng: '',
    createTelegramGroup: false,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [endDatePickerVisible, setEndDatePickerVisible] = useState(false);
  const startDateDisplay = useMemo(
    () => formatTripCreateDisplayDate(values.startDate),
    [values.startDate],
  );
  // Пустой конец — это «одна дата», а не «дата неизвестна», поэтому у него своя
  // подпись, а не приглашение выбрать день из `formatTripCreateDisplayDate`.
  const endDateDisplay = useMemo(
    () =>
      values.endDate.trim()
        ? formatTripCreateDisplayDate(values.endDate)
        : i18nT('tripsStatic:tripCreate.endDateEmpty'),
    [values.endDate],
  );
  const firstFieldError = useMemo(() => {
    for (const key of FIELD_ERROR_ORDER) {
      if (errors[key]) return errors[key];
    }
    return null;
  }, [errors]);

  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    if (key === 'startDate') setSuggestedDate(false);
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const openStartDatePicker = () => setDatePickerVisible(true);
  const closeStartDatePicker = () => setDatePickerVisible(false);
  const handleStartDateSelect = (date: string) => {
    setField('startDate', date);
    setDatePickerVisible(false);
  };

  const openEndDatePicker = () => setEndDatePickerVisible(true);
  const closeEndDatePicker = () => setEndDatePickerVisible(false);
  const handleEndDateSelect = (date: string) => {
    setField('endDate', date);
    setEndDatePickerVisible(false);
  };

  const handleSubmit = async () => {
    setSubmitError(null);
    setErrors({});
    if (!consentChecked) {
      setSubmitError(i18nT('trips:components.trips.planning.TripCreateForm.podtverdite_soglasie_organizatora_chtoby_soz_fc79dbb1'));
      return;
    }
    void consent.grant();
    try {
      const schema = await createSchema();
      const valid = await schema.validate(values, { abortEarly: false });
      const input: CreateTripInput = {
        title: valid.title.trim(),
        description: (valid.description ?? '').trim(),
        startDate: valid.startDate.trim(),
        endDate: valid.endDate?.trim() ? valid.endDate.trim() : null,
        startTime: valid.startTime?.trim() ? valid.startTime.trim() : null,
        transport: valid.transport as TripTransport,
        visibility: valid.visibility as TripVisibility,
        seatsTotal: Number(valid.seatsTotal),
        startPoint: buildStartPoint(values),
        createTelegramGroup: false,
      };
      create.mutate(input, {
        onSuccess: (trip) => routeSave.finish(trip),
        onError: () =>
          setSubmitError(i18nT('trips:components.trips.planning.TripCreateForm.ne_udalos_sozdat_poezdku_poprobuyte_esche_ra_f2723719')),
      });
    } catch (err) {
      if (isYupValidationError(err)) {
        const next: Partial<Record<keyof FormValues, string>> = {};
        for (const inner of err.inner) {
          if (inner.path && !next[inner.path as keyof FormValues]) {
            next[inner.path as keyof FormValues] = inner.message;
          }
        }
        setErrors(next);
      } else {
        setSubmitError(i18nT('trips:components.trips.planning.TripCreateForm.ne_udalos_sozdat_poezdku_poprobuyte_esche_ra_f2723719'));
      }
    }
  };

  return (
    <View style={styles.wrap} testID="trip-create-form">
      <Text nativeID={labelId + "-title"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.nazvanie_1cff860a')}</Text>
      <TextInput
        accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.nazvanie_1cff860a')}
        accessibilityLabelledBy={labelId + "-title"}
        value={values.title}
        onChangeText={(t) => setField('title', t)}
        placeholder={i18nT('trips:components.trips.planning.TripCreateForm.naprimer_ozera_braslavschiny_na_vyhodnye_b602de55')}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        testID="trip-create-title"
      />
      {errors.title ? <Text style={styles.error}>{errors.title}</Text> : null}

      <Text nativeID={labelId + "-description"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.opisanie_po_zhelaniyu_ca092e13')}</Text>
      <TextInput
        accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.opisanie_po_zhelaniyu_ca092e13')}
        accessibilityLabelledBy={labelId + "-description"}
        value={values.description}
        onChangeText={(t) => setField('description', t)}
        placeholder={i18nT('trips:components.trips.planning.TripCreateForm.ideya_poezdki_ssylki_chto_hotite_uvidet_ozhi_d96cfbbf')}
        placeholderTextColor={colors.textMuted}
        multiline
        style={styles.textArea}
        testID="trip-create-description"
      />

      <View style={styles.row}>
        <View style={styles.col}>
          <Text nativeID={labelId + "-startDate"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.data_starta_051d8790')}</Text>
          {Platform.OS === 'web' ? (
            <input
              type="date"
              value={values.startDate}
              onChange={(event) => setField('startDate', event.target.value)}
              aria-labelledby={labelId + "-startDate"}
              aria-describedby={suggestedDate ? labelId + "-suggested-date" : undefined}
              data-testid="trip-create-start-date"
              style={webDateInputStyle}
            />
          ) : (
            <>
              <Pressable
                onPress={openStartDatePicker}
                accessibilityRole="button"
                accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.vybrat_datu_starta_b5b7ab99')}
                accessibilityHint={i18nT('trips:components.trips.planning.TripCreateForm.otkroet_kalendar_vybora_daty_0583ffc3')}
                style={[styles.datePickerTrigger, globalFocusStyles.focusable]}
                testID="trip-create-start-date"
              >
                <Feather name="calendar" size={16} color={colors.primary} />
                <Text
                  style={[
                    styles.datePickerText,
                    !values.startDate && styles.datePickerPlaceholder,
                  ]}
                  numberOfLines={1}
                  testID="trip-create-start-date-value"
                >
                  {startDateDisplay}
                </Text>
              </Pressable>
              <Modal
                visible={datePickerVisible}
                transparent
                animationType="fade"
                onRequestClose={closeStartDatePicker}
                statusBarTranslucent
              >
                <Pressable
                  style={styles.datePickerOverlay}
                  onPress={closeStartDatePicker}
                  accessible={false}
                  testID="trip-create-date-picker-backdrop"
                >
                  <Pressable
                    style={styles.datePickerSheet}
                    onPress={() => undefined}
                    accessible={false}
                    testID="trip-create-date-picker"
                  >
                    <View style={styles.datePickerHeader}>
                      <View style={styles.datePickerTitleRow}>
                        <Feather name="calendar" size={18} color={colors.primary} />
                        <Text style={styles.datePickerTitle}>{i18nT('trips:components.trips.planning.TripCreateForm.data_starta_051d8790')}</Text>
                      </View>
                      <Text style={styles.datePickerHint}>
                        {i18nT('trips:components.trips.planning.TripCreateForm.vyberite_den_v_kalendare_otmena_ne_izmenit_t_3eba0aae')}</Text>
                    </View>
                    <View style={styles.datePickerCalendar}>
                      <MiniCalendar
                        entries={[]}
                        selectedDate={values.startDate || null}
                        focusDate={values.startDate || getDefaultTripStartDate()}
                        onDayPress={handleStartDateSelect}
                        accentColor={colors.primary}
                        accentSoftColor={colors.primaryLight}
                      />
                    </View>
                    <Button
                      label={i18nT('common:action.cancel')}
                      onPress={closeStartDatePicker}
                      variant="secondary"
                      fullWidth
                      testID="trip-create-start-date-cancel"
                    />
                  </Pressable>
                </Pressable>
              </Modal>
            </>
          )}
          {suggestedDate ? (
            <Text nativeID={labelId + "-suggested-date"} style={styles.hint} testID="trip-create-suggested-date">
              {i18nT('tripsStatic:tripCreate.suggestedStartDate')}
            </Text>
          ) : null}
          {errors.startDate ? (
            <Text style={styles.error}>{errors.startDate}</Text>
          ) : null}
        </View>
        <View style={styles.col}>
          <Text nativeID={labelId + "-startTime"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.vremya_po_zhelaniyu_681acf37')}</Text>
          <TextInput
            accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.vremya_po_zhelaniyu_681acf37')}
            accessibilityLabelledBy={labelId + "-startTime"}
            value={values.startTime}
            onChangeText={(t) => {
              setField('startTime', t);
              if (errors.startTime && isValidStartTime(t)) setErrors(current => ({ ...current, startTime: undefined }));
            }}
            onBlur={() => setErrors(current => ({
              ...current, startTime: isValidStartTime(values.startTime) ? undefined : i18nT('tripsStatic:tripCreate.validation.startTimeFormat'),
            }))}
            accessibilityHint={Platform.OS === 'web' ? undefined : errors.startTime}
            {...(Platform.OS === 'web' ? webAccessibilityProps({
              'aria-invalid': Boolean(errors.startTime),
              'aria-describedby': errors.startTime ? labelId + '-time-error' : undefined,
            }) : {})}
            placeholder={i18nT('trips:components.trips.planning.TripCreateForm.naprimer_08_00_536b52a7')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
            testID="trip-create-start-time"
          />
          {errors.startTime ? (
            <Text style={styles.error} nativeID={labelId + '-time-error'} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="trip-create-time-error">{errors.startTime}</Text>
          ) : null}
        </View>
      </View>

      {/*
        #1838: конец поездки — отдельная строка под стартом, а не третья колонка
        того же ряда: на мобильной ширине три поля в ряд не помещаются, а конец
        необязателен и не должен ужимать дату старта.
      */}
      <View style={styles.col}>
        <Text nativeID={labelId + "-endDate"} style={styles.label}>{i18nT('tripsStatic:tripCreate.endDateLabel')}</Text>
        {Platform.OS === 'web' ? (
          /*
            Кнопка очистки нужна и на web: встроенный контрол `<input type=date>`
            даёт стереть значение не во всех браузерах (в мобильном Safari — нет),
            и без неё однажды заданный конец стал бы неудаляемым. Заодно это тот
            же аффорданс, что на native — один mobile UX на всех поверхностях.
          */
          <View style={styles.endDateRow}>
            <input
              type="date"
              value={values.endDate}
              min={values.startDate || undefined}
              onChange={(event) => setField('endDate', event.target.value)}
              aria-labelledby={labelId + "-endDate"}
              data-testid="trip-create-end-date"
              style={webDateInputStyle}
            />
            {values.endDate ? (
              <Pressable
                onPress={() => setField('endDate', '')}
                accessibilityRole="button"
                accessibilityLabel={i18nT('tripsStatic:tripCreate.endDateClear')}
                style={[styles.endDateClear, globalFocusStyles.focusable]}
                testID="trip-create-end-date-clear"
              >
                <Feather name="x" size={16} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <>
            <View style={styles.endDateRow}>
              <Pressable
                onPress={openEndDatePicker}
                accessibilityRole="button"
                accessibilityLabel={i18nT('tripsStatic:tripCreate.endDatePick')}
                accessibilityHint={i18nT('trips:components.trips.planning.TripCreateForm.otkroet_kalendar_vybora_daty_0583ffc3')}
                style={[styles.datePickerTrigger, styles.endDateTrigger, globalFocusStyles.focusable]}
                testID="trip-create-end-date"
              >
                <Feather name="calendar" size={16} color={colors.primary} />
                <Text
                  style={[
                    styles.datePickerText,
                    !values.endDate && styles.datePickerPlaceholder,
                  ]}
                  numberOfLines={1}
                  testID="trip-create-end-date-value"
                >
                  {endDateDisplay}
                </Text>
              </Pressable>
              {values.endDate ? (
                <Pressable
                  onPress={() => setField('endDate', '')}
                  accessibilityRole="button"
                  accessibilityLabel={i18nT('tripsStatic:tripCreate.endDateClear')}
                  style={[styles.endDateClear, globalFocusStyles.focusable]}
                  testID="trip-create-end-date-clear"
                >
                  <Feather name="x" size={16} color={colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>
            <Modal
              visible={endDatePickerVisible}
              transparent
              animationType="fade"
              onRequestClose={closeEndDatePicker}
              statusBarTranslucent
            >
              <Pressable
                style={styles.datePickerOverlay}
                onPress={closeEndDatePicker}
                accessible={false}
                testID="trip-create-end-date-picker-backdrop"
              >
                <Pressable
                  style={styles.datePickerSheet}
                  onPress={() => undefined}
                  accessible={false}
                  testID="trip-create-end-date-picker"
                >
                  <View style={styles.datePickerHeader}>
                    <View style={styles.datePickerTitleRow}>
                      <Feather name="calendar" size={18} color={colors.primary} />
                      <Text style={styles.datePickerTitle}>
                        {i18nT('tripsStatic:tripCreate.endDateLabel')}
                      </Text>
                    </View>
                    <Text style={styles.datePickerHint}>
                      {i18nT('trips:components.trips.planning.TripCreateForm.vyberite_den_v_kalendare_otmena_ne_izmenit_t_3eba0aae')}</Text>
                  </View>
                  <View style={styles.datePickerCalendar}>
                    <MiniCalendar
                      entries={[]}
                      selectedDate={values.endDate || null}
                      focusDate={values.endDate || values.startDate || getDefaultTripStartDate()}
                      onDayPress={handleEndDateSelect}
                      accentColor={colors.primary}
                      accentSoftColor={colors.primaryLight}
                    />
                  </View>
                  <Button
                    label={i18nT('common:action.cancel')}
                    onPress={closeEndDatePicker}
                    variant="secondary"
                    fullWidth
                    testID="trip-create-end-date-cancel"
                  />
                </Pressable>
              </Pressable>
            </Modal>
          </>
        )}
        {errors.endDate ? <Text style={styles.error}>{errors.endDate}</Text> : null}
      </View>

      {/*
        #1414 (TestFlight 1.0.5 (8)): пять чипов с подписями раскладывались на
        телефоне в четыре ряда. На мобильной ширине выбор транспорта рисует тот
        же `SegmentedControl compact dense`, что и конструктор маршрута
        (`RouteBuilder.tsx:1041`) — четвёртой самодельной раскладки в проекте
        быть не должно. Иконки без подписей допустимы только потому, что
        выбранный транспорт назван текстом рядом с заголовком поля, а каждый
        сегмент несёт accessibilityLabel с человеческим названием (и `title` —
        тултип на web).

        Почему подписи в сегментах не включаются даже на desktop: сегменты
        `flex: 1` равноширокие и подстраиваются под самую длинную подпись
        («Общественный транспорт» ≈ 137dp при fontSize 12), поэтому пять
        подписанных сегментов требуют ≈820dp — больше, чем 640dp контейнера
        формы (`app/(tabs)/trips/plan/create.tsx` → `inner.maxWidth`), и
        обрезались бы `overflow: hidden`. Поэтому на широком экране остаются
        прежние чипы с подписями, а компактный ряд — ровно на мобильной ширине.
      */}
      <View style={styles.labelRow}>
        <Text style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.transport_3e664411')}</Text>
        {compactTransport ? (
          <Text style={styles.labelValue} numberOfLines={1}>
            {TRANSPORT_LABEL[values.transport]}
          </Text>
        ) : null}
      </View>
      {compactTransport ? (
        <View testID="trip-create-transport">
          <SegmentedControl
            options={transportOptions}
            value={values.transport}
            onChange={(key) => setField('transport', key as TripTransport)}
            accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.transport_3e664411')}
            compact
            dense
            noOuterMargins
            minTouchHeight={44}
            iconOnly
            webKeyboardNavigation
          />
        </View>
      ) : (
        <View
          style={styles.chips}
          accessibilityRole="radiogroup"
          accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.transport_3e664411')}
          {...webViewKeyboardProps({ onKeyDown: (event) => moveMapChoiceFocus(event, 'radio') })}
        >
          {TRANSPORT_OPTIONS.map((option) => {
            const active = values.transport === option;
            return (
              <Pressable
                key={option}
                onPress={() => setField('transport', option)}
                accessibilityRole="radio"
                accessibilityLabel={TRANSPORT_LABEL[option]}
                accessibilityState={{ checked: active }}
                {...(Platform.OS === 'web' ? webAccessibilityProps({ 'aria-checked': active, tabIndex: active ? 0 : -1 }) : null)}
                style={[styles.chip, active && styles.chipActive, globalFocusStyles.focusable]}
                testID={`trip-create-transport-${option}`}
              >
                <MapIcon
                  name={TRANSPORT_ICON_NAME[option]}
                  size={14}
                  color={active ? colors.primary : colors.textSecondary}
                />
                <Text
                  numberOfLines={1}
                  textBreakStrategy="simple"
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {TRANSPORT_LABEL[option]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.vidimost_7bd64d56')}</Text>
      <View
        style={styles.chips}
        accessibilityRole="radiogroup"
        accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.vidimost_7bd64d56')}
        {...webViewKeyboardProps({ onKeyDown: (event) => moveMapChoiceFocus(event, 'radio') })}
      >
        {VISIBILITY_OPTIONS.map((option) => {
          const active = values.visibility === option;
          return (
            <Pressable
              key={option}
              onPress={() => setField('visibility', option)}
              accessibilityRole="radio"
              accessibilityLabel={VISIBILITY_LABEL[option]}
              accessibilityState={{ checked: active }}
              {...(Platform.OS === 'web' ? webAccessibilityProps({ 'aria-checked': active, tabIndex: active ? 0 : -1 }) : null)}
              style={[styles.chip, active && styles.chipActive, globalFocusStyles.focusable]}
              testID={`trip-create-visibility-${option}`}
            >
              <Text
                numberOfLines={1}
                textBreakStrategy="simple"
                style={[styles.chipText, active && styles.chipTextActive]}
              >
                {VISIBILITY_LABEL[option]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>{VISIBILITY_HINT[values.visibility]}</Text>

      <Text nativeID={labelId + "-seatsTotal"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.chislo_mest_d9075ef5')}</Text>
      <TextInput
        accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.chislo_mest_d9075ef5')}
        accessibilityLabelledBy={labelId + "-seatsTotal"}
        value={values.seatsTotal}
        onChangeText={(t) => {
          setField('seatsTotal', t);
          if (errors.seatsTotal && isValidSeats(t)) setErrors(current => ({ ...current, seatsTotal: undefined }));
        }}
        onBlur={() => {
          const message = !values.seatsTotal.trim() ? i18nT('tripsStatic:tripCreate.validation.seatsRequired')
            : !isValidSeats(values.seatsTotal) ? i18nT('tripsStatic:tripCreate.validation.seatsRange') : undefined;
          setErrors(current => ({ ...current, seatsTotal: message }));
        }}
        accessibilityHint={Platform.OS === 'web' ? undefined : errors.seatsTotal}
        {...(Platform.OS === 'web' ? webAccessibilityProps({
          'aria-invalid': Boolean(errors.seatsTotal),
          'aria-describedby': errors.seatsTotal ? labelId + '-seats-error' : undefined,
        }) : {})}
        placeholder="4"
        placeholderTextColor={colors.textMuted}
        keyboardType="number-pad"
        style={styles.input}
        testID="trip-create-seats"
      />
      {errors.seatsTotal ? (
        <Text style={styles.error} nativeID={labelId + '-seats-error'} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="trip-create-seats-error">{errors.seatsTotal}</Text>
      ) : null}

      <Text nativeID={labelId + "-startPointName"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.tochka_starta_po_zhelaniyu_f2b51d15')}</Text>
      <TextInput
        accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.tochka_starta_po_zhelaniyu_f2b51d15')}
        accessibilityLabelledBy={labelId + "-startPointName"}
        value={values.startPointName}
        onChangeText={(t) => setField('startPointName', t)}
        placeholder={i18nT('trips:components.trips.planning.TripCreateForm.naprimer_minsk_ploschad_pobedy_2b2fb722')}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        testID="trip-create-start-point-name"
      />
      <View style={styles.row}>
        <View style={styles.col}>
          <Text nativeID={labelId + "-startLat"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.shirota_1d753d15')}</Text>
          <TextInput
            accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.shirota_1d753d15')}
            accessibilityLabelledBy={labelId + "-startLat"}
            value={values.startLat}
            onChangeText={(t) => setField('startLat', t)}
            placeholder="53.90"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
            testID="trip-create-start-lat"
          />
          {errors.startLat ? (
            <Text style={styles.error}>{errors.startLat}</Text>
          ) : null}
        </View>
        <View style={styles.col}>
          <Text nativeID={labelId + "-startLng"} style={styles.label}>{i18nT('trips:components.trips.planning.TripCreateForm.dolgota_e82f7abe')}</Text>
          <TextInput
            accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.dolgota_e82f7abe')}
            accessibilityLabelledBy={labelId + "-startLng"}
            value={values.startLng}
            onChangeText={(t) => setField('startLng', t)}
            placeholder="27.56"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
            testID="trip-create-start-lng"
          />
          {errors.startLng ? (
            <Text style={styles.error}>{errors.startLng}</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.disabledNotice} testID="trip-create-telegram-unavailable">
        <Feather name="send" size={16} color={colors.textMuted} />
        <Text style={styles.hint}>
          {i18nT('trips:components.trips.planning.TripCreateForm.telegram_gruppa_dlya_uchastnikov_poyavitsya__f43fac89')}</Text>
      </View>

      <ConsentCheckbox
        checked={consentChecked}
        onToggle={setConsentChecked}
        testID="trip-create-consent"
        accessibilityLabel={i18nT('trips:components.trips.planning.TripCreateForm.soglasie_organizatora_s_pravilami_i_otkazom__aedac6a7')}
      >
        {i18nT('trips:components.trips.planning.TripCreateForm.ya_organizator_poezdki_beru_na_sebya_otvetst_74b68913')}{' '}
        <Link href={'/community-rules' as never} style={styles.link}>
          {i18nT('trips:components.trips.planning.TripCreateForm.pravila_soobschestva_6d9ab0e4')}</Link>{' '}
        {i18nT('trips:components.trips.planning.TripCreateForm.i_7de6b56d')}{' '}
        <Link href={'/disclaimer' as never} style={styles.link}>
          {i18nT('trips:components.trips.planning.TripCreateForm.otkaz_ot_otvetstvennosti_12a25d18')}</Link>
        .
      </ConsentCheckbox>

      {submitError ? (
        <Text style={styles.error} testID="trip-create-error">
          {submitError}
        </Text>
      ) : null}

      {!submitError && firstFieldError ? (
        <Text style={styles.errorSummary} testID="trip-create-first-error">
          {firstFieldError}
        </Text>
      ) : null}

      <TripRouteDraftNotice save={routeSave} />

      <Text style={styles.hint} accessibilityLiveRegion="polite" testID="trip-create-submit-audience">
        {VISIBILITY_LABEL[values.visibility]}{': '}{VISIBILITY_HINT[values.visibility]}
      </Text>

      <Button
        label={i18nT('trips:components.trips.planning.TripCreateForm.zaplanirovat_poezdku_5e8537a1')}
        onPress={handleSubmit}
        loading={create.isPending || (routeSave.pending && !routeSave.createdTrip)}
        disabled={create.isPending || routeSave.pending || routeSave.createdTrip !== null || !consentChecked}
        fullWidth
        testID="trip-create-submit"
      />
    </View>
  );
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    wrap: { gap: 10 },
    label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 4 },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 8,
    },
    // Название выбранного транспорта рядом с заголовком поля: единственный
    // текст, который называет текущий выбор, когда сегменты icon-only.
    // `flexShrink` обязателен — иначе длинная BE/PL/UK строка меряется по
    // интринзик-ширине и обрезается в row-контейнере (NATIVE-TEXT-ROW-001).
    labelValue: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.primaryText,
      textAlign: 'right',
    },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.text,
      backgroundColor: colors.surface,
      fontSize: 14,
      ...Platform.select({ web: { outlineWidth: 0 as any } }),
    },
    textArea: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.text,
      backgroundColor: colors.surface,
      fontSize: 14,
      minHeight: 96,
      textAlignVertical: 'top',
      ...Platform.select({ web: { outlineWidth: 0 as any } }),
    },
    row: { flexDirection: 'row', gap: 10 },
    col: { flex: 1, gap: 6 },
    endDateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    endDateTrigger: { flex: 1 },
    endDateClear: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    datePickerTrigger: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      minHeight: Platform.OS === 'android' ? 48 : 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    datePickerText: {
      flex: 1,
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
    },
    datePickerPlaceholder: { color: colors.textMuted },
    datePickerOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: colors.overlay,
      padding: 16,
    },
    datePickerSheet: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: 16,
      gap: 12,
    },
    datePickerHeader: { gap: 6 },
    datePickerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    datePickerTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
    datePickerHint: { fontSize: 12, color: colors.textMuted, lineHeight: 16 },
    datePickerCalendar: { marginHorizontal: -16 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    chipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.surfaceMuted,
    },
    // #672: базовый вес '600'. На Android normal-weight (400) текст в чипе
    // измеряется Yoga на ~20% уже, чем реально рендерится → чип обхватывает
    // заниженную ширину и лейбл обрезается («На велосипе…»). Вес 600 меряется
    // корректно (потому active-чип всегда был полным). Active/inactive
    // различаются цветом/бордером/фоном, не весом.
    chipText: { fontSize: 13, color: colors.textSecondary, fontWeight: '600' },
    chipTextActive: { color: colors.primaryText, fontWeight: '600' },
    hint: { fontSize: 12, color: colors.textMuted, lineHeight: 16 },
    disabledNotice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      backgroundColor: colors.surfaceMuted,
    },
    error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
    errorSummary: {
      color: colors.danger,
      fontSize: 13,
      fontWeight: '600',
      lineHeight: 18,
    },
    link: { color: colors.primaryText, fontWeight: '600' },
  });

export default React.memo(TripCreateForm);
