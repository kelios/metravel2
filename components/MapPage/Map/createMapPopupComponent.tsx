import { renderQuestEditorialText } from '@/components/quests/QuestEditorialText';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchExactMapPointSource } from '@/api/map/placeSources';
import { readMapPlaceId, resolveMapPointDescription, resolveMapPointSourceId } from '@/api/mapPlaces';
import LazyActivitySlot from '@/components/games/slot/LazyActivitySlot';
import { slotTarget } from '@/components/games/slot/slotPlacement';
import { queryKeys } from '@/api/queryKeys';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import PlacePopupCard from './PlacePopupCard';
import {
  resolvePlaceSourceCardFields,
  usePlaceSourcePagerState,
} from './PlacePopupCard/usePlaceSourcePagerState';
import type { Point } from './types';
import {
  buildAppleMapsUrl,
  buildGoogleMapsUrl,
  buildOpenStreetMapUrl,
  buildOrganicMapsUrl,
  buildTelegramShareUrl,
  buildWazeUrl,
  buildYandexMapsUrl,
  buildYandexNaviUrl,
} from './mapLinks';
import { useActionFeedback } from '@/hooks/useActionFeedback';
import { PointStatus } from '@/types/userPoints';
import { useSavedPointToggle } from '@/hooks/map/useSavedPointToggle';
import { DESIGN_COLORS } from '@/constants/designSystem';
import { openExternalUrlInNewTab } from '@/utils/externalLinks';
import { getSiteBaseUrl } from '@/utils/seo';
import { resolveAppRouteForSiteUrl } from '@/utils/siteLinks';
import { useAuthStore } from '@/stores/authStore';
import { useRouteStore } from '@/stores/routeStore';
import { showRoutePointRejectedToast } from '@/utils/mapToasts';
import { RouteValidator } from '@/utils/routeValidator';
import { nearbyWalkEstimate } from '@/utils/nearbyWalkDirection';
import { getLiveNavigationFix } from '@/hooks/map/liveUserPosition';
import { confirmAction } from '@/utils/confirmAction';
import { formatDistanceMeters } from '@/utils/distanceCalculator';
import { formatInteger } from '@/i18n/format';
import { ThemeContext, type ThemeContextType, type ThemedColors } from '@/hooks/useTheme';
import { CoordinateConverter } from '@/utils/coordinateConverter';
import { resolveTravelPointLabel } from '@/utils/travelDisplayLocation';
import { resolveMapPointRelatedTravelId } from '@/utils/relatedTravel';
import { getPointCategoryIds } from '@/utils/travelPointMeta';
import { osrmRoute } from '@/api/external/osrm';
import { buildPlaceTitleParts, stripCountryFromCategoryString } from './placeTitle';
import { useHasUserLocation, type UserLocationSignal } from './userLocationSignal';
import { getActiveLocale, i18n, translate as i18nT, translatePlural } from '@/i18n'
import { formatQuestDuration } from '@/utils/travelTime'

/**
 * MeTravel own place rating (backend #986) is feature-flagged OFF by default.
 * Two reasons it must stay gated until an owner flips the flag:
 *  1. The backend endpoint `/places/{id}/rating/` is not deployed yet, so the
 *     section cannot be verified end-to-end.
 *  2. The map cluster point id (`point_id`/`id` from `/api/map/clusters/`) has
 *     NOT been proven to share the same id-space as the `/places/catalog/` place
 *     id the rating endpoint keys on. Rating the wrong entity is worse than not
 *     rating, so we only thread the id when the owner explicitly opts in.
 * Flip `EXPO_PUBLIC_PLACE_RATING_ENABLED=true` once BE #986 is live AND the id
 * alignment is confirmed against the deployed contract.
 */
const PLACE_RATING_ENABLED =
  String(process.env.EXPO_PUBLIC_PLACE_RATING_ENABLED || '').trim().toLowerCase() === 'true';

interface CreatePopupComponentArgs {
  userLocation?: { lat: number; lng: number } | null;
  /**
   * Optional ref-based userLocation source. When provided, PopupComponent reads
   * the live value from the ref on each render so that the parent can update
   * GPS coordinates without recreating the component factory. This keeps the
   * PopupComponent identity stable across GPS updates and avoids unmount/remount
   * which would reset internal state (e.g. fullscreen image viewer visibility).
   */
  userLocationRef?: React.MutableRefObject<{ lat: number; lng: number } | null | undefined>;
  /**
   * Subscribe-able location signal. Carries the SAME live coordinates as
   * `userLocationRef` (precise coords still read via `.current` at route-build
   * time, no per-tick render), plus a coarse `hasLocation()` boolean the popup
   * subscribes to. That boolean flips exactly once on the first fix (null→present),
   * which is what makes the «Маршрут» button + distance chip appear immediately —
   * without a re-render storm on every subsequent GPS update. Supersedes
   * `userLocationRef` when provided.
   */
  userLocationSignal?: UserLocationSignal;
  compactLayout?: boolean;
  fullscreenOnMobile?: boolean;
  /** Web mobile bottom-sheet split: fixed hero photo + scrollable caption/actions. */
  bottomSheetSplit?: boolean;
  /** Web desktop popup split: fixed natural-height hero photo + scrollable body. */
  popupSplit?: boolean;
  /**
   * Suppress the card's own top-right ✕. Set by wrappers that draw their own close
   * (e.g. `MapPlaceBottomCard`'s sheet header ✕) so the corner isn't doubled up.
   */
  suppressInlineClose?: boolean;
  /** Native bottom-card hero height, computed from visible app content height. */
  bottomCardImageHeight?: number;
  /**
   * #FIX-3 — surface «Поделиться в Telegram» as the title-row share icon instead of
   * inside the navigation sheet. Set by the native bottom card so Telegram (a share,
   * not a map-app) leaves the «Навигация и действия» list.
   */
  shareInActionRow?: boolean;
  /**
   * #3583 — основная карта (`/map`): в режиме «Маршрут» карточка места ставит
   * его стартом или финишем маршрута вместо «Маршрут от меня». Карта статьи и
   * квестовая карта маршрут `/map` не строят и флаг не передают.
   */
  offerRouteEndpoints?: boolean;
  /** Article web map: captions belong to this exact published article. */
  articleCaptionTravelId?: number;
  fullscreenTopInset?: number;
  fullscreenBottomInset?: number;
  colors: ThemedColors;
  themeContextValue: ThemeContextType;
}

export const createMapPopupComponent = ({
  userLocation,
  userLocationRef,
  userLocationSignal,
  compactLayout = false,
  fullscreenOnMobile = false,
  bottomSheetSplit = false,
  popupSplit = false,
  suppressInlineClose = false,
  bottomCardImageHeight,
  shareInActionRow = false,
  offerRouteEndpoints = false,
  articleCaptionTravelId,
  fullscreenTopInset = 0,
  fullscreenBottomInset = 0,
  colors,
  themeContextValue,
}: CreatePopupComponentArgs) => {
  const PopupComponent: React.FC<{ point: Point; closePopup?: () => void }> = ({ point, closePopup }) => {
    const [isAdding, setIsAdding] = useState(false);
    const { run, notify } = useActionFeedback();
    const [isDrivingLoading, setIsDrivingLoading] = useState(false);
    const [drivingDistanceMeters, setDrivingDistanceMeters] = useState<number | null>(null);
    const [drivingDurationSeconds, setDrivingDurationSeconds] = useState<number | null>(null);
    const coord = String(point.coord ?? '').trim();
    const pointRecord = point as unknown as Record<string, unknown>
    // Квестовая точка рисует свою карточку (обложка + «Начать квест») и не имеет
    // материалов места, поэтому source-pager к ней не применяется.
    const questMeta = point.questMeta;
    const isQuest = !!questMeta;
    // #4281: канонический `place_id` места (UUID) — контекст строки «В дорогу». Точка без
    // него (legacy, квест) строки не получает и за играми не ходит.
    const mapPlaceId = isQuest ? null : readMapPlaceId(pointRecord);
    // Элемент стабилен между рендерами попапа: тело карточки мемоизировано по своим пропсам.
    const gamesSlot = useMemo(() => {
      const target = slotTarget('place', mapPlaceId);
      return target ? <LazyActivitySlot target={target} placement="place_card" variant="line" /> : null;
    }, [mapPlaceId]);
    const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
    const authReady = useAuthStore((s) => s.authReady);

    // Subscribe to the coarse «есть ли локация» boolean so the popup re-renders
    // exactly once when the first fix arrives (null→present) — this is what makes
    // «Маршрут» + distance chip appear without any external state update. Precise
    // coordinates are still read from the signal/ref on each render (and at
    // route-build time), so frequent GPS ticks never re-render the popup.
    const hasLiveLocation = useHasUserLocation(userLocationSignal);

    // Prefer the live signal/ref value when provided (both keep the factory
    // identity stable across GPS updates); fall back to the static closure value.
    const liveUserLocation =
      userLocationSignal?.current ?? userLocationRef?.current ?? userLocation;
    const userLat = liveUserLocation?.lat;
    const userLng = liveUserLocation?.lng;

    const lastDriveKeyRef = useRef<string | null>(null);
    const abortDriveRef = useRef<AbortController | null>(null);

    const handlePress = useCallback(() => {
      closePopup?.();
    }, [closePopup]);

    // Материалы места (#1572). Карточка смонтирована = место открыто, поэтому
    // запрос коллекции уходит именно здесь, а не на рендере маркеров.
    const linkedTravel = point.urlLinkedTravel;
    // The article only carries route addresses, not caption DTOs. GPX waypoints
    // and synthetic ids aren't TravelAddress ids and must never hit this API.
    const articlePointId = !linkedTravel && articleCaptionTravelId != null
      ? resolveMapPointSourceId({ id: point.id }) ?? undefined
      : undefined;
    const sourcePointId = linkedTravel ? linkedTravel.sourcePointId : articlePointId;
    const anchorPointId = linkedTravel ? linkedTravel.anchorPointId : articlePointId;
    const captionTravelId = linkedTravel?.id ?? articleCaptionTravelId;
    const viewerId = useAuthStore(state => state.userId);
    const descriptionLocale = useSyncExternalStore(subscribeToDescriptionLocale, getActiveLocale, getActiveLocale);
    const { data: exactPointSource, isSuccess: exactSourceReady, isFetching: isExactSourceFetching } = useQuery({
      queryKey: queryKeys.mapExactPointSource(viewerId, anchorPointId, sourcePointId),
      queryFn: ({ signal }) => fetchExactMapPointSource(sourcePointId!, anchorPointId!, { signal }),
      enabled: Platform.OS === 'web' && authReady && !isQuest && !!sourcePointId && !!anchorPointId && captionTravelId != null,
      retry: false,
      gcTime: 0,
    });

    const sourcePagerState = usePlaceSourcePagerState(point, !isQuest && !linkedTravel);
    const {
      sourceCount: placeSourceCount,
      activeSourceIndex,
      goPrev: goPrevSource,
      goNext: goNextSource,
    } = sourcePagerState;
    const hasSourcePager = !isQuest && !linkedTravel && placeSourceCount > 1;

    // Перелистывание меняет ТОЛЬКО поля материала: фото, заголовок статьи и
    // ссылку. Координаты, название/адрес места, навигация, copy и save/status
    // принадлежат физическому месту и остаются прежними.
    const sourceFields = resolvePlaceSourceCardFields(point, sourcePagerState, hasSourcePager);
    const descriptionSource = linkedTravel || articleCaptionTravelId != null
      ? exactSourceReady && !isExactSourceFetching && exactPointSource?.travelId === captionTravelId
        ? exactPointSource
        : null
      : sourcePagerState.activeSource;
    const placeDescription = Platform.OS === 'web' && !isQuest
      ? resolveMapPointDescription(descriptionSource, descriptionLocale)
      : null;
    const sourceArticleUrl = linkedTravel?.url ?? sourceFields.articleUrl;
    const relatedTravelUrl = linkedTravel?.url ?? point.urlTravel;
    const relatedTravelId = linkedTravel ? linkedTravel.id : resolveMapPointRelatedTravelId(point);
    const relatedTravelImageUrl = linkedTravel ? linkedTravel.imageUrl : point.imageUrl || point.travelImageThumbUrl;
    const imageUrl = linkedTravel ? linkedTravel.imageUrl : sourceFields.imageUrl;

    const handleOpenArticle = useCallback(() => {
      const url = sourceArticleUrl;
      if (!url) return;
      const baseUrl = getSiteBaseUrl();

      // #501, #2135 — на native ссылку на наш сайт с экраном приложения открываем
      // экраном (router.push), а не в браузере с cookie-баннером сайта. Карточку
      // закрываем ДО перехода: иначе экран откроется под ней. Резолвер общий с
      // `utils/externalLinks.ts`. Внешние URL и web — прежнее поведение.
      if (Platform.OS !== 'web') {
        const route = resolveAppRouteForSiteUrl(url);
        if (route) {
          handlePress();
          router.push(route as any);
          return;
        }
      }

      void openExternalUrlInNewTab(url, {
        allowRelative: true,
        baseUrl,
      });
    }, [sourceArticleUrl, handlePress]);

    const articleHref = useMemo(() => (sourceArticleUrl ? sourceArticleUrl : null), [
      sourceArticleUrl,
    ]);

    const handleCopyCoord = useCallback(async () => {
      if (!coord) return;
      // expo-clipboard работает кросс-платформенно (web + native). На native
      // navigator.clipboard отсутствовал → копирование было silent no-op (#502).
      await run({
        key: 'copy-coord',
        commit: () => Clipboard.setStringAsync(coord),
        success: { message: i18nT('map:components.MapPage.Map.createMapPopupComponent.koordinaty_skopirovany_1a76ccfe') },
        error: { message: i18nT('map:components.MapPage.Map.createMapPopupComponent.ne_udalos_skopirovat_koordinaty_e165149d') },
      });
    }, [coord, run]);

    const handleOpenGoogleMaps = useCallback(() => {
      if (!coord) return;
      const url = buildGoogleMapsUrl(coord);
      if (!url) return;
      void openExternalUrlInNewTab(url);
    }, [coord]);

    const handleOpenAppleMaps = useCallback(() => {
      if (!coord) return;
      const url = buildAppleMapsUrl(coord);
      if (!url) return;
      void openExternalUrlInNewTab(url);
    }, [coord]);

    const handleOpenOrganicMaps = useCallback(() => {
      if (!coord) return;
      const url = buildOrganicMapsUrl(coord, point.address);
      if (!url) return;
      void openExternalUrlInNewTab(url);
    }, [coord, point.address]);

    const handleShareTelegram = useCallback(() => {
      if (!coord) return;
      const telegramUrl = buildTelegramShareUrl(coord);
      if (!telegramUrl) return;
      void openExternalUrlInNewTab(telegramUrl);
    }, [coord]);

    const handleOpenWaze = useCallback(() => {
      if (!coord) return;
      const url = buildWazeUrl(coord);
      if (!url) return;
      void openExternalUrlInNewTab(url);
    }, [coord]);

    const handleOpenYandexNavi = useCallback(() => {
      if (!coord) return;
      const url = buildYandexNaviUrl(coord);
      if (!url) return;
      void openExternalUrlInNewTab(url);
    }, [coord]);

    const handleOpenYandexMaps = useCallback(() => {
      if (!coord) return;
      const url = buildYandexMapsUrl(coord);
      if (!url) return;
      void openExternalUrlInNewTab(url);
    }, [coord]);

    const handleOpenOpenStreetMap = useCallback(() => {
      if (!coord) return;
      const url = buildOpenStreetMapUrl(coord);
      if (!url) return;
      void openExternalUrlInNewTab(url);
    }, [coord]);

    const normalizedCoord = useMemo(() => {
      if (!coord) return null;
      const parts = coord.replace(/;/g, ',').split(',').map((v) => v.trim());
      if (parts.length < 2) return null;
      const lat = Number(parts[0]);
      const lng = Number(parts[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return { lat, lng };
    }, [coord]);

    // #334 — saved-state for the place ♥ (save THIS point to «Мои точки», 08.11.2026).
    // Reads the user's collection (shared `userPointsAll` cache) and matches by
    // coordinates so the ♥ is filled and a second tap removes the point (toggle).
    const { isSaved, isReady: isSavedPointsReady, isActionCurrent, removeSaved, createPoint } = useSavedPointToggle({
      coord: normalizedCoord,
      enabled: isAuthenticated,
    });

    useEffect(() => {
      const uLat = typeof userLat === 'number' ? userLat : null;
      const uLng = typeof userLng === 'number' ? userLng : null;
      if (!normalizedCoord || uLat === null || uLng === null) {
        abortDriveRef.current?.abort();
        abortDriveRef.current = null;
        lastDriveKeyRef.current = null;
        setIsDrivingLoading(false);
        setDrivingDistanceMeters(null);
        setDrivingDurationSeconds(null);
        return;
      }

      const driveKey = `${uLat.toFixed(6)},${uLng.toFixed(6)}->${normalizedCoord.lat.toFixed(6)},${normalizedCoord.lng.toFixed(6)}`;
      if (lastDriveKeyRef.current === driveKey) return;
      lastDriveKeyRef.current = driveKey;

      abortDriveRef.current?.abort();
      const abortController = new AbortController();
      abortDriveRef.current = abortController;

      const fetchDrive = async () => {
        try {
          const res = await osrmRoute(
            {
              coords: [
                [Number(uLng.toFixed(6)), Number(uLat.toFixed(6))],
                [Number(normalizedCoord.lng.toFixed(6)), Number(normalizedCoord.lat.toFixed(6))],
              ],
            },
            { signal: abortController.signal },
          );
          if (!res.ok) throw new Error(`OSRM error: ${res.status}`);
          const data = await res.json();
          const route = data?.routes?.[0];
          const dist = Number(route?.distance);
          const dur = Number(route?.duration);
          if (!Number.isFinite(dist) || !Number.isFinite(dur)) throw new Error('Invalid OSRM payload');
          setDrivingDistanceMeters(dist);
          setDrivingDurationSeconds(dur);
        } catch {
          // noop
        } finally {
          if (!abortController.signal.aborted) {
            setIsDrivingLoading(false);
          }
        }
      };

      // Defer the driving-distance work off the popup's first paint frame: the
      // loading-state churn + network kickoff run at idle so opening the card is
      // instant. The distance still renders when the response arrives.
      const startDrive = () => {
        if (abortController.signal.aborted) return;
        setIsDrivingLoading(true);
        setDrivingDistanceMeters(null);
        setDrivingDurationSeconds(null);
        void fetchDrive();
      };

      const w = typeof window !== 'undefined' ? (window as any) : null;
      let idleHandle: number | null = null;
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      if (w && typeof w.requestIdleCallback === 'function') {
        idleHandle = w.requestIdleCallback(startDrive, { timeout: 400 });
      } else {
        timeoutHandle = setTimeout(startDrive, 0);
      }

      return () => {
        abortController.abort();
        if (idleHandle != null && w && typeof w.cancelIdleCallback === 'function') {
          w.cancelIdleCallback(idleHandle);
        }
        if (timeoutHandle != null) clearTimeout(timeoutHandle);
      };
    }, [normalizedCoord, userLat, userLng]);

    const rawCategoryName = useMemo(() => {
      if (Array.isArray(point.categoryName)) return point.categoryName.join(', ');
      if (typeof point.categoryName === 'object' && point.categoryName !== null) {
        return String((point.categoryName as any).name ?? '');
      }
      return String(point.categoryName ?? '').trim();
    }, [point.categoryName]);

    const categoryLabel = useMemo(
      () => stripCountryFromCategoryString(rawCategoryName, point.address),
      [rawCategoryName, point.address],
    );
    const popupTitle = useMemo(() => buildPlaceTitleParts(point), [point]);
    // Gate on the reactive `hasLiveLocation` (flips once on the first fix) so the
    // button appears immediately when GPS arrives. When a signal is provided its
    // boolean is the source of truth; otherwise fall back to the raw coords read
    // (ref/closure path used by the native legacy caller). handleBuildRoute
    // re-validates finite coords from the ref before actually building the route.
    const hasUserLocation = userLocationSignal
      ? hasLiveLocation
      : typeof userLat === 'number' && typeof userLng === 'number';
    const canBuildRoute = normalizedCoord != null && hasUserLocation;
    // Подпись точки маршрута — одна для «Маршрут от меня» и «Старт/Финиш здесь».
    const placeRouteLabel = useMemo(
      () =>
        resolveTravelPointLabel(point.address) ||
        String(popupTitle.title ?? '').trim() ||
        (normalizedCoord
          ? CoordinateConverter.formatCoordinates({ lat: normalizedCoord.lat, lng: normalizedCoord.lng })
          : ''),
      [normalizedCoord, point.address, popupTitle.title],
    );

    const nearbyWalkOwner = useRef<AbortController | null>(null);
    useEffect(() => {
      const owner = new AbortController();
      nearbyWalkOwner.current = owner;
      return () => owner.abort();
    }, [normalizedCoord]);
    // The popup stores no GPS metadata. Read the actual accepted fix at action
    // time and retain the existing trusted-location gate. Legacy callers with
    // only coordinates are treated as unknown accuracy, never precise.
    const readNearbyWalk = useCallback(() => {
      const fallback = userLocationSignal ? userLocationSignal.current : userLocationRef ? userLocationRef.current : userLocation;
      if (!fallback || !normalizedCoord) return null;
      const live = getLiveNavigationFix();
      const origin = live ? { lat: live.latitude, lng: live.longitude, accuracy: live.accuracy, timestamp: live.timestamp } : fallback;
      return nearbyWalkEstimate(origin, normalizedCoord, Date.now());
    }, [normalizedCoord]);
    const nearbyWalk = !isQuest && canBuildRoute ? readNearbyWalk() : null;
    const nearbyWalkPending = useRef(false);
    const handleNearbyWalk = useCallback(async () => {
      if (nearbyWalkPending.current) return;
      const owner = nearbyWalkOwner.current;
      if (!owner || owner.signal.aborted) return;
      let estimate = readNearbyWalk();
      if (!estimate) {
        notify(i18nT('map:nearbyWalk.unavailable'));
        return;
      }
      if (estimate.uncertain) {
        nearbyWalkPending.current = true;
        let acknowledged = false;
        try { acknowledged = await confirmAction({
          title: i18nT('map:nearbyWalk.action'),
          message: i18nT('map:nearbyWalk.uncertain'),
          confirmText: i18nT('map:nearbyWalk.showApproximate'),
          signal: owner.signal,
        }); } finally { nearbyWalkPending.current = false; }
        if (!acknowledged || owner.signal.aborted) return;
        estimate = readNearbyWalk();
        if (!estimate) { notify(i18nT('map:nearbyWalk.unavailable')); return; }
      }
      if (owner.signal.aborted) return;
      // Heading is relative to true north, not a turn-by-turn command.
      notify(i18nT('map:nearbyWalk.estimate', {
        distance: formatDistanceMeters(estimate.distanceMeters),
        degrees: formatInteger(Math.round(estimate.bearingDegrees) % 360),
      }));
    }, [notify, readNearbyWalk]);
    const handleBuildRoute = useCallback(() => {
      if (
        !normalizedCoord ||
        typeof userLat !== 'number' ||
        typeof userLng !== 'number' ||
        !Number.isFinite(userLat) ||
        !Number.isFinite(userLng)
      ) {
        return;
      }

      // If the user is essentially standing on the destination, RouteValidator rejects
      // the 2nd point (< MIN_DISTANCE) and the store would be left in mode='route' with a
      // single point — route-capture active but no line drawn, trapping marker taps with
      // no escape. Bail with a hint instead of entering that half-built state.
      const originToDest = CoordinateConverter.distance(
        { lat: userLat, lng: userLng },
        { lat: normalizedCoord.lat, lng: normalizedCoord.lng },
      );
      if (!Number.isFinite(originToDest) || originToDest < RouteValidator.MIN_DISTANCE) {
        notify(i18nT('map:components.MapPage.Map.createMapPopupComponent.vy_uzhe_na_meste_9b62a74f'));
        return;
      }

      const result = useRouteStore.getState().startRouteTo(
        { coordinates: normalizedCoord, address: placeRouteLabel },
        { coordinates: { lat: userLat, lng: userLng }, address: i18nT('map:components.MapPage.Map.createMapPopupComponent.moe_mestopolozhenie_ca0ae548') },
      );
      if (!result.ok) {
        showRoutePointRejectedToast(result.error);
        return;
      }
      handlePress();
    }, [handlePress, normalizedCoord, notify, placeRouteLabel, userLat, userLng]);

    // #3583 — в режиме «Маршрут» место становится стартом (пока его нет) или
    // финишем. Ставит его тот же `setEndpoint`, что и поля «Старт/Финиш», поэтому
    // карточка не стирает уже собранный маршрут, в отличие от «Маршрут от меня».
    // #3598: действие не предлагается, если стор его отклонит (место совпадает
    // со стартом или другой точкой ближе порога валидатора) — та же проверка,
    // что в `setEndpoint`, без копии порога. Селектор отдаёт примитив, поэтому
    // карточка перерисовывается только при смене подписи.
    const routeEndpointState = useRouteStore((s): 'start' | 'end' | 'unavailable' | null => {
      if (!offerRouteEndpoints || isQuest || s.mode !== 'route' || !normalizedCoord) return null;
      const kind = s.points.length > 0 ? 'end' : 'start';
      return s.canSetEndpoint(kind, { lat: normalizedCoord.lat, lng: normalizedCoord.lng }) ? kind : 'unavailable';
    });
    const routeEndpointKind = routeEndpointState === 'unavailable' ? null : routeEndpointState;
    const handleSetRouteEndpoint = useCallback(() => {
      if (!routeEndpointKind || !normalizedCoord) return;
      const result = useRouteStore
        .getState()
        .setEndpoint(routeEndpointKind, { lat: normalizedCoord.lat, lng: normalizedCoord.lng }, placeRouteLabel);
      if (!result.ok) {
        showRoutePointRejectedToast(result.error);
        return;
      }
      handlePress();
    }, [handlePress, normalizedCoord, placeRouteLabel, routeEndpointKind]);
    const routeEndpointAction = useMemo(
      () => (routeEndpointKind ? { kind: routeEndpointKind, onPress: handleSetRouteEndpoint } : undefined),
      [handleSetRouteEndpoint, routeEndpointKind],
    );

    const handleAddPoint = useCallback(async () => {
      if (!authReady) return;
      if (!isAuthenticated) {
        notify(i18nT('map:components.MapPage.Map.createMapPopupComponent.voydite_chtoby_sohranit_tochku_17cbe5b6'));
        return;
      }
      if (!isSavedPointsReady || !isActionCurrent()) return;
      if (isAdding) return;
      if (!normalizedCoord) {
        notify(i18nT('map:components.MapPage.Map.createMapPopupComponent.ne_udalos_raspoznat_koordinaty_706f0bec'));
        return;
      }

      // #334 — toggle: если точка уже в коллекции пользователя, второй тап её
      // убирает (un-save), а не плодит дубль.
      if (isSaved) {
        setIsAdding(true);
        try {
          await run({
            key: 'save-point',
            isCurrent: isActionCurrent,
            commit: () => removeSaved(),
            success: { message: i18nT('map:components.MapPage.Map.createMapPopupComponent.tochka_ubrana_iz_moih_tochek_577546f5') },
            error: { message: i18nT('map:components.MapPage.Map.createMapPopupComponent.ne_udalos_ubrat_tochku_110b4219') },
          });
        } finally {
          setIsAdding(false);
        }
        return;
      }

      const categoryNameString = categoryLabel || undefined;

      const payload: Partial<{ [key: string]: any }> = {
        name: point.address || i18nT('map:components.MapPage.Map.createMapPopupComponent.tochka_marshruta_206db207'),
        address: point.address,
        latitude: normalizedCoord.lat,
        longitude: normalizedCoord.lng,
        color: DESIGN_COLORS.travelPoint,
        status: PointStatus.PLANNING,
        category: categoryNameString,
        categoryName: categoryNameString,
      };

      const photoCandidate =
        (point as any)?.travelImageThumbUrl ??
        (point as any)?.travel_image_thumb_url ??
        (point as any)?.image;
      if (typeof photoCandidate === 'string' && photoCandidate.trim()) {
        payload.photo = photoCandidate.trim();
      }
      // The legacy category field can contain display text, including digits.
      const categoryIds = getPointCategoryIds({
        ...point,
        category: typeof point.category === 'number' ? point.category : undefined,
      }).filter((id) => /^0*[1-9]\d*$/.test(id));
      if (categoryIds.length > 0) {
        payload.categoryIds = categoryIds;
      }

      setIsAdding(true);
      try {
        // Не закрываем попап: пользователь должен увидеть, что ♥ залился,
        // чтобы понять про un-save (toggle, #334).
        await run({
          key: 'save-point',
          isCurrent: isActionCurrent,
          commit: () => createPoint(payload),
          success: { message: i18nT('map:components.MapPage.Map.createMapPopupComponent.tochka_dobavlena_v_moi_tochki_9a63cfc3') },
          error: { message: i18nT('map:components.MapPage.Map.createMapPopupComponent.ne_udalos_sohranit_tochku_99188f48') },
        });
      } finally {
        setIsAdding(false);
      }
    }, [
      authReady,
      isAuthenticated,
      isSavedPointsReady,
      isActionCurrent,
      isAdding,
      notify,
      run,
      isSaved,
      removeSaved,
      createPoint,
      categoryLabel,
      normalizedCoord,
      point,
    ]);

    const questSubtitle = useMemo(() => {
      if (!questMeta) return undefined;
      const stepCount = typeof questMeta.points === 'number' ? questMeta.points : 0;
      const difficultyLabel =
        questMeta.difficulty === 'easy'
          ? i18nT('map:components.MapPage.Map.createMapPopupComponent.legkiy_3e464a1e')
          : questMeta.difficulty === 'medium'
            ? i18nT('map:components.MapPage.Map.createMapPopupComponent.sredniy_03ea64b9')
            : questMeta.difficulty === 'hard'
              ? i18nT('map:components.MapPage.Map.createMapPopupComponent.slozhnyy_5a71e4d3')
              : null;
      const parts = [
        [questMeta.cityName, questMeta.countryName].filter(Boolean).join(', ') || null,
        formatQuestDuration(questMeta.durationMin) || null,
        questMeta.verifiedRouteSummary || null,
        stepCount > 0 ? translatePlural('map:components.MapPage.Map.createMapPopupComponent.stepsCount', stepCount) : null,
        difficultyLabel,
      ].filter(Boolean);
      return parts.length ? parts.join(' · ') : undefined;
    }, [questMeta]);

    const handleOpenQuest = useCallback(() => {
      if (!questMeta) return;
      const cityId = String(questMeta.cityId ?? '').trim();
      const id = String(questMeta.id ?? '').trim();
      if (!cityId || !id) {
        notify(i18nT('map:components.MapPage.Map.createMapPopupComponent.ne_udalos_otkryt_kvest_7dab4cc4'));
        return;
      }
      handlePress();
      router.push(
        `/quests/${encodeURIComponent(cityId)}/${encodeURIComponent(id)}` as any,
      );
    }, [handlePress, notify, questMeta]);

    return (
      <ThemeContext.Provider value={themeContextValue}>
        <PlacePopupCard
          colors={colors}
          title={isQuest ? questMeta!.title : popupTitle.title}
          renderText={isQuest ? renderQuestEditorialText : undefined}
          subtitle={isQuest ? questSubtitle : popupTitle.subtitle}
          imageUrl={isQuest ? questMeta!.cover : imageUrl || undefined}
          articleHref={isQuest ? null : articleHref}
          sourceCount={hasSourcePager ? placeSourceCount : 1}
          activeSourceIndex={activeSourceIndex}
          activeSourceTitle={hasSourcePager ? sourceFields.articleTitle : undefined}
          placeDescription={placeDescription}
          onPrevSource={hasSourcePager ? goPrevSource : undefined}
          onNextSource={hasSourcePager ? goNextSource : undefined}
          relatedTravelUrl={isQuest ? null : relatedTravelUrl}
          // Id той же статьи, что `urlTravel` (primary, не активный материал):
          // без него стек запрашивал бы статью по slug на каждое открытие (#1960).
          relatedTravelId={isQuest ? null : relatedTravelId}
          // ♥/статус сохраняют ИМЕННО связанную статью места (`urlTravel`), поэтому
          // и превью для избранного берётся у неё, а не у активного материала.
          relatedTravelImageUrl={isQuest ? null : relatedTravelImageUrl}
          relatedTravelCountry={!isQuest && typeof pointRecord.countryName === 'string'
            ? String(pointRecord.countryName)
            : null}
          relatedTravelCity={!isQuest && typeof pointRecord.cityName === 'string'
            ? String(pointRecord.cityName)
            : null}
          categoryLabel={isQuest ? null : categoryLabel}
          coord={isQuest ? null : coord}
          drivingDistanceMeters={isQuest ? null : drivingDistanceMeters}
          drivingDurationSeconds={isQuest ? null : drivingDurationSeconds}
          isDrivingLoading={isQuest ? false : isDrivingLoading}
          onOpenArticle={isQuest ? undefined : handleOpenArticle}
          onCopyCoord={isQuest ? undefined : handleCopyCoord}
          onShareTelegram={isQuest ? undefined : handleShareTelegram}
          onOpenGoogleMaps={isQuest ? undefined : handleOpenGoogleMaps}
          onOpenAppleMaps={isQuest ? undefined : handleOpenAppleMaps}
          onOpenOrganicMaps={isQuest ? undefined : handleOpenOrganicMaps}
          onOpenWaze={isQuest ? undefined : handleOpenWaze}
          onOpenYandexMaps={isQuest ? undefined : handleOpenYandexMaps}
          onOpenYandexNavi={isQuest ? undefined : handleOpenYandexNavi}
          onOpenOpenStreetMap={isQuest ? undefined : handleOpenOpenStreetMap}
          onAddPoint={isQuest ? undefined : handleAddPoint}
          onBuildRoute={isQuest || !canBuildRoute || routeEndpointState ? undefined : handleBuildRoute}
          extraActions={nearbyWalk && !routeEndpointState ? [{
            key: 'nearby-walk',
            label: i18nT('map:nearbyWalk.action'),
            icon: 'navigation',
            onPress: handleNearbyWalk,
            accessibilityLabel: i18nT('map:nearbyWalk.action'),
            tooltip: i18nT('map:nearbyWalk.action'),
          }] : undefined}
          routeEndpointAction={routeEndpointAction}
          shareInActionRow={isQuest ? false : shareInActionRow}
          primaryActionOverride={
            isQuest
              ? {
                  label: i18nT('map:components.MapPage.Map.createMapPopupComponent.openQuest'),
                  icon: 'arrow-right',
                  onPress: handleOpenQuest,
                  accessibilityLabel: i18nT('map:components.MapPage.Map.createMapPopupComponent.openQuest'),
                  tooltip: i18nT('map:components.MapPage.Map.createMapPopupComponent.openQuestPage'),
                }
              : undefined
          }
          addDisabled={!authReady || !normalizedCoord || !isSavedPointsReady || isAdding}
          isSaved={isQuest ? false : isSaved}
          isAdding={isAdding || (isAuthenticated && !isSavedPointsReady)}
          compactLayout={compactLayout}
          fullscreenOnMobile={fullscreenOnMobile}
          imageHeight={bottomCardImageHeight}
          bottomSheetSplit={bottomSheetSplit}
          popupSplit={popupSplit}
          suppressInlineClose={suppressInlineClose}
          fullscreenTopInset={fullscreenTopInset}
          fullscreenBottomInset={fullscreenBottomInset}
          // MeTravel own place rating (backend #986). Gated OFF by default: only
          // threaded for non-quest points AND when the owner opts in via
          // EXPO_PUBLIC_PLACE_RATING_ENABLED. `point.id` is the map cluster
          // `point_id`; its equality with the `/places/{id}/rating/` id-space is
          // unverified until BE #986 ships, hence the flag. `null` → section hidden.
          placeId={!isQuest && PLACE_RATING_ENABLED ? (point.id ?? null) : null}
          // #4281: занятия этого места — только точное совпадение, запрос при открытии.
          gamesSlot={gamesSlot}
          onClose={handlePress}
        />
      </ThemeContext.Provider>
    );
  };

  return PopupComponent;
};


const subscribeToDescriptionLocale = (listener: () => void) => {
  i18n.on('languageChanged', listener);
  return () => { i18n.off('languageChanged', listener); };
};
