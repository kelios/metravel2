import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useContext } from 'react';
import { useRouter, type Href } from 'expo-router';
import { QueryClientContext } from '@tanstack/react-query';
import { fetchTravel } from '@/api/travelsApi';
import { ApiError } from '@/api/client';
import { TravelFormData, Travel, MarkerData, type TravelPublicationFormat } from '@/types/types';
import { useFormState } from '@/hooks/useFormState';
import {
  getEmptyFormData,
  transformTravelToFormData,
  syncCountriesFromMarkers,
  normalizeTravelId,
  checkTravelEditAccess,
} from '@/utils/travelFormUtils';
import { normalizeDraftPlaceholders } from '@/utils/travelFormNormalization';
import { showToastMessage } from '@/utils/toast';
import { useMarkerImageUpload } from '@/hooks/useMarkerImageUpload';
import { useTravelFormPersistence } from '@/hooks/useTravelFormPersistence';
import { type RichTextSnapshot } from '@/utils/travelTextLossGuard';
import { translate as i18nT } from '@/i18n'
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { TravelArticleInitialPrefill } from '@/utils/travelArticleCreateIntent';


type TravelInitialPrefill = TravelArticleInitialPrefill & {
  point?: MarkerData;
  placeRequestId?: string;
};

interface UseTravelFormDataOptions {
  travelId: string | null;
  isNew: boolean;
  userId: string | null;
  isSuperAdmin: boolean;
  isAuthenticated: boolean;
  authReady: boolean;
  onAuthRequired?: (context: { redirect: string }) => void | Promise<void>;
  initialPrefill?: TravelInitialPrefill | null;
  prefillPending?: boolean;
  /** Формат новой записи (#2666: `/travel/new?mode=note`); у существующей его задаёт сервер. */
  initialPublicationFormat?: TravelPublicationFormat;
  /** Canonical editor entry, stable when the created ID is reflected in the URL. */
  creationContextKey?: string;
}

export function useTravelFormData(options: UseTravelFormDataOptions) {
  const { travelId, isNew, userId, isSuperAdmin, isAuthenticated, authReady, onAuthRequired,
    initialPrefill, prefillPending = false, initialPublicationFormat = 'full', creationContextKey } = options;
  const router = useRouter();
  const networkStatus = useNetworkStatus();
  const isOnline = networkStatus.isConnected && networkStatus.isInternetReachable !== false;
  const queryClient = useContext(QueryClientContext);
  const stableTravelId = useMemo(() => {
    if (isNew) return null;
    return travelId ? normalizeTravelId(travelId) : null;
  }, [isNew, travelId]);

  const initialFormData = useMemo(() => {
    const empty = getEmptyFormData(stableTravelId != null ? String(stableTravelId) : null);
    return isNew ? { ...empty, publication_format: initialPublicationFormat } : empty;
  }, [initialPublicationFormat, isNew, stableTravelId]);

  const formDataRef = useRef<TravelFormData>(initialFormData);
  const saveAbortControllerRef = useRef<AbortController | null>(null);
  const serverTextBaselineRef = useRef<RichTextSnapshot | null>(null);

  const [markers, setMarkers] = useState<MarkerData[]>([]);
  const [travelDataOld, setTravelDataOld] = useState<Travel | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [hasAccess, setHasAccess] = useState(false);
  // Форма наполнена данными этой поездки: у новой — сразу, у существующей — только
  // после успешного formState.reset(finalData) из loadTravelData. Пока false, автосейв
  // запрещён (иначе пустая форма затёрла бы статью — инцидент 2026-07-21, travel 641).
  const requestedPrefillRef = useRef(isNew && Boolean(initialPrefill || prefillPending));
  const [isPrefillInitialized, setIsPrefillInitialized] = useState(!requestedPrefillRef.current);
  const [isFormHydrated, setIsFormHydrated] = useState(isNew && !requestedPrefillRef.current);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [isManualSaveInFlight, setIsManualSaveInFlight] = useState(false);
  const [hasUserInteracted, setHasUserInteracted] = useState(false);
  const manualSaveInFlightRef = useRef(false);
  const manualSavePromiseRef = useRef<Promise<TravelFormData | void> | null>(null);
  const suppressAutosaveErrorToastRef = useRef(false);
  const mountedRef = useRef(true);
  const initialLoadKeyRef = useRef<string | null>(null);
  const pendingBaselineRef = useRef<TravelFormData | null>(null);
  // Каждый вызов loadTravelData увеличивает epoch. Если loadKey меняется (например,
  // userId приходит после authReady и запускается повторная загрузка), более старый
  // fetchTravel не должен затирать state/hasAccess, выставленные более новой загрузкой.
  const loadRequestIdRef = useRef(0);
  // The committed new editor owns the creation response. A manually assigned
  // form ID cannot establish ownership, and an earlier A → B → A callback cannot
  // confirm an ID for the new activation.
  const context = useMemo(() => ({ userId, creationContextKey, initialPublicationFormat }),
    [userId, creationContextKey, initialPublicationFormat]);
  const verified = authReady && isAuthenticated;
  const entry = useMemo(() => ({ context, isNew, stableTravelId, verified }),
    [context, isNew, stableTravelId, verified]);
  const activeEntry = useRef<typeof entry | null>(null);
  const created = useRef<{ context: typeof context; id: number } | null>(null);
  const onCreated = useCallback((id: number) => {
    if (!entry.verified || !entry.isNew || !entry.context.userId || activeEntry.current !== entry) return;
    created.current = { context: entry.context, id };
  }, [entry]);
  const isOwnCreation = useCallback((owner: string, id: number) => {
    const active = activeEntry.current;
    const proof = created.current;
    return !!active && active.verified && !!proof && !active.isNew && active.context === proof.context &&
      proof.context.userId === owner && proof.id === id && active.stableTravelId === id &&
      normalizeTravelId(formDataRef.current.id) === id;
  }, []);
  // ✅ FIX: Выносим updateBaseline в ref чтобы избежать stale closure
  const updateBaselineRef = useRef<((data: TravelFormData) => void) | null>(null);

  const formState = useFormState<TravelFormData>(initialFormData, {
    validateOnChange: true,
    validationDebounce: 300,
  });

  useEffect(() => {
    if (!isNew || isPrefillInitialized || !authReady || prefillPending) return;
    // A mounted native editor may receive another URL while retaining edits.
    // URL context is initialization, never a mutation of an active form.
    if (!hasUserInteracted && normalizeTravelId(formDataRef.current.id) == null) {
      const seeded = {
        ...initialFormData,
        name: initialPrefill?.name ?? '',
        countries: [...(initialPrefill?.countries ?? [])],
        ...(initialPrefill?.point ? { coordsMeTravel: [initialPrefill.point] } : {}),
        ...(initialPrefill?.placeRequestId ? { place_request_id: initialPrefill.placeRequestId } : {}),
      };
      if (initialPrefill?.point) setMarkers([initialPrefill.point]);
      formDataRef.current = seeded;
      pendingBaselineRef.current = seeded;
      formState.reset(seeded);
    }
    setIsFormHydrated(true);
    setIsPrefillInitialized(true);
  }, [authReady, formState, hasUserInteracted, initialFormData, initialPrefill,
    isNew, isPrefillInitialized, prefillPending]);

  useLayoutEffect(() => {
    formDataRef.current = formState.data;
  }, [formState.data]);

  useLayoutEffect(() => {
    activeEntry.current = entry;
    const proof = created.current;
    if (entry.isNew || proof?.context !== entry.context || proof.id !== entry.stableTravelId) {
      created.current = null;
    }
    return () => { activeEntry.current = null; };
  }, [entry]);

  useEffect(() => {
    const pending = pendingBaselineRef.current;
    if (!pending) return;
    if (formState.data !== pending) return;
    updateBaselineRef.current?.(pending);
    pendingBaselineRef.current = null;
  }, [formState.data]);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    void showToastMessage({
      type,
      text1: message,
      position: 'top',
    });
  }, []);

  const { rehydrateMarkerIdsFromServer, uploadPendingMarkerImages } = useMarkerImageUpload({
    formDataRef,
    updateFormMarkers: useCallback((updatedMarkers: MarkerData[], _nextFormData: TravelFormData) => {
      setMarkers(updatedMarkers);
      formState.updateField('coordsMeTravel', updatedMarkers);
    }, [formState]),
    updateBaseline: useCallback((data: TravelFormData) => {
      updateBaselineRef.current?.(data);
    }, []),
  });

  const { autosave, handleManualSave } = useTravelFormPersistence({
    formState,
    initialFormData,
    stableTravelId,
    onCreated,
    queryClient,
    userId,
    isAuthenticated,
    hasAccess,
    isFormHydrated,
    isOnline,
    isManualSaveInFlight,
    setIsManualSaveInFlight,
    setMarkers,
    showToast,
    formDataRef,
    saveAbortControllerRef,
    mountedRef,
    manualSaveInFlightRef,
    manualSavePromiseRef,
    suppressAutosaveErrorToastRef,
    pendingBaselineRef,
    serverTextBaselineRef,
    updateBaselineRef,
    rehydrateMarkerIdsFromServer,
    uploadPendingMarkerImages,
  });

  const loadTravelData = useCallback(
    async (id: string) => {
      // A reload supersedes the create response immediately, even before a
      // pending picker or a denied GET resolves.
      created.current = null;
      const requestId = ++loadRequestIdRef.current;
      try {
        setLoadError(null);
        const travelData = await fetchTravel(Number(id));

        // Поздний ответ после ухода со страницы не должен дёргать state/reset формы.
        if (!mountedRef.current) return;
        // Более новая загрузка (например, после прихода userId) уже выставила state —
        // устаревший ответ не должен его перетирать (в т.ч. сбрасывать hasAccess).
        if (requestId !== loadRequestIdRef.current) return;

        if (!isNew && travelData) {
          const canEdit = checkTravelEditAccess(travelData, userId, isSuperAdmin);

          if (!canEdit) {
            void showToastMessage({
              type: 'error',
              text1: i18nT('shared:hooks.useTravelFormData.net_dostupa_dcf4ac7e'),
              text2: i18nT('shared:hooks.useTravelFormData.vy_mozhete_redaktirovat_tolko_svoi_puteshest_87802f54'),
            });
            // ✅ FIX: Явно устанавливаем hasAccess в false при отсутствии доступа
            setHasAccess(false);
            return;
          }

          setHasAccess(true);
        } else if (isNew) {
          setHasAccess(true);
        }

        const transformed = normalizeDraftPlaceholders(transformTravelToFormData(travelData));
        const markersFromData = Array.isArray(transformed.coordsMeTravel)
          ? (transformed.coordsMeTravel as MarkerData[])
          : [];
        const syncedCountries = syncCountriesFromMarkers(markersFromData, transformed.countries || []);

        const finalData = {
          ...transformed,
          countries: syncedCountries,
        };

        setTravelDataOld(travelData);
        // A step can fill a field as soon as it mounts (e.g. the visit date).
        formDataRef.current = finalData;
        formState.reset(finalData);
        setMarkers(markersFromData);
        // Данные поездки в форме — с этого момента автосейв безопасен.
        setIsFormHydrated(true);

        // Серверный baseline rich-text полей для guard'а «анти-потеря текста».
        serverTextBaselineRef.current = {
          description: finalData.description ?? '',
          plus: finalData.plus ?? '',
          minus: finalData.minus ?? '',
          recommendation: finalData.recommendation ?? '',
        };

        // ✅ FIX: Используем ref для updateBaseline чтобы избежать stale closure и race condition
        updateBaselineRef.current?.(finalData);
      } catch (error) {
        // Устаревшая/вытесненная загрузка не должна навигировать или менять state.
        if (!mountedRef.current || requestId !== loadRequestIdRef.current) return;
        const apiError = error instanceof ApiError ? error : null;
        const status = apiError?.status ?? -1;
        const message =
          apiError?.message ||
          (error instanceof Error ? error.message : i18nT('shared:hooks.useTravelFormData.ne_udalos_zagruzit_puteshestvie_dedc5237'));

        console.error('Ошибка загрузки путешествия:', error);

        if (status === 401) {
          try {
            await onAuthRequired?.({ redirect: `/travel/${encodeURIComponent(String(id))}` });
          } catch {
            // ignore
          }
          void showToastMessage({
            type: 'error',
            text1: i18nT('shared:hooks.useTravelFormData.trebuetsya_vhod_a9409079'),
            text2: i18nT('shared:hooks.useTravelFormData.voydite_v_akkaunt_chtoby_redaktirovat_putesh_ac54a316'),
          });
          setHasAccess(false);
          setLoadError({ status, message });
          const redirect = `/travel/${encodeURIComponent(String(id))}`;
          router.replace(`/login?redirect=${encodeURIComponent(redirect)}&intent=edit-travel` as Href);
          return;
        }

        if (status === 403) {
          void showToastMessage({
            type: 'error',
            text1: i18nT('shared:hooks.useTravelFormData.net_dostupa_dcf4ac7e'),
            text2: i18nT('shared:hooks.useTravelFormData.vy_mozhete_redaktirovat_tolko_svoi_puteshest_87802f54'),
          });
          setHasAccess(false);
          setLoadError({ status, message });
          return;
        }

        if (status === 404) {
          void showToastMessage({
            type: 'error',
            text1: i18nT('shared:hooks.useTravelFormData.puteshestvie_ne_naydeno_b702d0aa'),
            text2: i18nT('shared:hooks.useTravelFormData.vozmozhno_ono_bylo_udaleno_ili_nedostupno_3184f15f'),
          });
          setHasAccess(false);
          setLoadError({ status, message });
          return;
        }

        void showToastMessage({
          type: 'error',
          text1: i18nT('shared:hooks.useTravelFormData.oshibka_zagruzki_659172a9'),
          text2: status === 0 ? message : i18nT('shared:hooks.useTravelFormData.ne_udalos_zagruzit_puteshestvie_dedc5237'),
        });

        // Don't redirect away: keep the user on the edit screen and allow retry.
        setHasAccess(false);
        setLoadError({ status, message });
      }
    },
    [formState, isNew, onAuthRequired, router, userId, isSuperAdmin]
  );

  const retryLoad = useCallback(async () => {
    if (isNew) return;
    if (!travelId) return;
    setIsInitialLoading(true);
    await loadTravelData(travelId as string).finally(() => setIsInitialLoading(false));
  }, [isNew, loadTravelData, travelId]);


  // ✅ FIX: Cleanup на размонтирование
  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      // React StrictMode can mount/unmount effects twice in development.
      // Reset the initial-load guard so the next mount can re-trigger loading.
      initialLoadKeyRef.current = null;
      // Отменяем все pending запросы.
      // Намеренно читаем текущий контроллер на момент размонтирования, а не снапшот при setup.
      if (saveAbortControllerRef.current) {
        // eslint-disable-next-line react-hooks/exhaustive-deps
        saveAbortControllerRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;

    // userId/isSuperAdmin входят в ключ: если userId приходит асинхронно после authReady,
    // первичная загрузка с userId=null зафиксировала бы hasAccess=false навсегда (гард по ключу).
    // Смена ключа при появлении userId перезапускает загрузку и выдаёт доступ к своему travel.
    const loadKey = `${String(travelId ?? 'new')}|${userId ?? ''}|${isSuperAdmin ? '1' : '0'}`;
    if (initialLoadKeyRef.current === loadKey) return;

    // When a NEW travel gets its server id reflected in the URL (F-09), `travelId`
    // switches from null to the just-created id. The form already holds the saved
    // data, so re-fetching would flash the skeleton and reset in-progress edits.
    // Mark the key as consumed without a destructive reload.
    if (userId && stableTravelId != null && isOwnCreation(userId, stableTravelId)) {
      initialLoadKeyRef.current = loadKey;
      setHasAccess(true);
      setIsInitialLoading(false);
      return;
    }

    initialLoadKeyRef.current = loadKey;

    if (!isNew && travelId) {
      setIsInitialLoading(true);
      void loadTravelData(travelId as string).finally(() => {
        setIsInitialLoading(false);
      });
    } else if (isNew) {
      setHasAccess(true);
      setIsInitialLoading(false);
    }
  }, [authReady, travelId, isNew, userId, isSuperAdmin, loadTravelData, stableTravelId, isOwnCreation]);

  const handleCountrySelect = useCallback(
    (countryId: string) => {
      setHasUserInteracted(true);
      const id = String(countryId);
      const current = (formState.data.countries || []).map(String);
      if (id && !current.includes(id)) {
        formState.updateField('countries', [...current, id]);
      }
    },
    [formState]
  );

  const handleCountryDeselect = useCallback(
    (countryId: string) => {
      setHasUserInteracted(true);
      const id = String(countryId);
      const current = (formState.data.countries || []).map(String);
      formState.updateField('countries', current.filter(c => c !== id));
    },
    [formState]
  );

  const setFormData = useCallback<React.Dispatch<React.SetStateAction<TravelFormData>>>(
    updater => {
      setHasUserInteracted(true);
      if (typeof updater === 'function') {
        const next = updater(formDataRef.current);
        formDataRef.current = next as TravelFormData;
        formState.updateFields(next);
      } else {
        formDataRef.current = updater as TravelFormData;
        formState.updateFields(updater as Partial<TravelFormData>);
      }
    },
    [formState]
  );

  const handleMarkersUpdate = useCallback(
    (updatedMarkers: MarkerData[]) => {
      setHasUserInteracted(true);
      setMarkers(updatedMarkers);
      formState.updateField('coordsMeTravel', updatedMarkers);
    },
    [formState]
  );

  const getFormData = useCallback(() => formDataRef.current, []);

  return useMemo(() => ({
    formData: formState.data,
    getFormData,
    isOwnCreation,
    setFormData,
    markers,
    setMarkers: handleMarkersUpdate,
    travelDataOld,
    isInitialLoading: isInitialLoading || (isNew && !isPrefillInitialized),
    hasAccess,
    loadError,
    autosave,
    handleManualSave,
    isManualSaveInFlight,
    handleCountrySelect,
    handleCountryDeselect,
    hasUserInteracted,
    formState,
    retryLoad,
  }), [
    formState,
    getFormData,
    isOwnCreation,
    setFormData,
    markers,
    handleMarkersUpdate,
    travelDataOld,
    isInitialLoading,
    isNew,
    isPrefillInitialized,
    hasAccess,
    loadError,
    autosave,
    handleManualSave,
    isManualSaveInFlight,
    handleCountrySelect,
    handleCountryDeselect,
    hasUserInteracted,
    retryLoad,
  ]);
}
