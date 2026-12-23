import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { routeCache } from '@/utils/routeCache'
import type { TripBikeType } from '@/api/plannedTripsTypes'
import { routeProfileKey } from '@/utils/bikeRoutingProfile'
import { routeRequestLimiter, ROUTE_MIN_REQUEST_INTERVAL_MS } from '@/utils/routeRequestLimiter'
import { orsDirections } from '@/api/external/ors'
import { osrmRoute } from '@/api/external/osrm'
import { fetchValhallaRouteGeometry, type ValhallaRoutingResult } from '@/api/external/valhallaRouting'
import { serverRoute } from '@/api/external/serverRouting'
import {
    type RouteResult,
    getORSProfile,
    getOSRMProfile,
    haversineMeters,
    estimateDurationSeconds,
    validateRoutePoints,
    filterValidCoords,
    ensureAnchoredGeometry,
    fetchWithRetry,
    parseOrsError,
    extractFailingIndex,
    buildRadiuses,
    WARN_ENDPOINT_SNAP_METERS,
    ORS_RADIUSES_TO_TRY,
    createRoutingError,
    getRoutingErrorCode,
    type RoutingErrorCode,
} from '@/utils/routingHelpers'
import { translate as i18nT } from '@/i18n'
import { resolveDevMockFlag } from '@/utils/devMockFlags'


const ROUTE_DEBOUNCE_MS = 80
const ORS_RETRY_ATTEMPTS = 3
const ORS_RETRY_BASE_DELAY_MS = 1000

/** Maps a non-OK routing response to a localized Error. Throws on 429/400/(403). */
async function throwForRoutingStatus(
  res: Response,
  provider: string,
  options: { include403?: boolean } = {},
): Promise<void> {
  const errorText = await res.text().catch(() => '')
  if (res.status === 429) throw createRoutingError(i18nT('map:components.MapPage.useRouting.prevyshen_limit_zaprosov_podozhdite_nemnogo_150df3a6'), 'rate_limit', res.status)
  if (res.status === 400) throw createRoutingError(i18nT('map:components.MapPage.useRouting.nekorrektnye_koordinaty_marshruta_88d0d4a1'), 'invalid_route', res.status)
  if (options.include403 && res.status === 403) {
    throw createRoutingError(i18nT('map:components.MapPage.useRouting.nevernyy_api_klyuch_ili_dostup_zapreschen_c74b17e2'), 'forbidden', res.status)
  }
  throw createRoutingError(
    i18nT('map:components.MapPage.useRouting.oshibka_value1_value2_value3_95c95a81', { value1: provider, value2: res.status, value3: errorText ? ` - ${errorText}` : '' }),
    'provider_unavailable',
    res.status,
  )
}

interface RoutingState {
    loading: boolean
    error: string | boolean
    distance: number
    duration: number
    coords: [number, number][]
    errorCode: RoutingErrorCode | null
    routeKey: string
    rebuildRevision: number
    isOptimal: boolean
    verifiedOrsMode?: 'car' | 'bike' | 'foot'
}


export const useRouting = (
    routePoints: [number, number][],
    transportMode: 'car' | 'bike' | 'foot',
    ORS_API_KEY: string | undefined,
    rebuildRevision = 0,
    bikeType?: TripBikeType,
) => {
    const explicitBikeProfile = transportMode === 'bike' && bikeType !== undefined
    const profileKey = routeProfileKey(transportMode, bikeType)
    const isTestEnv = typeof process !== 'undefined' && (process.env as any)?.NODE_ENV === 'test'
    const [state, setState] = useState<RoutingState>({
        loading: false,
        error: false,
        distance: 0,
        duration: 0,
        coords: [],
        errorCode: null,
        routeKey: '',
        rebuildRevision,
        isOptimal: false,
    })

    const lastRevisionRef = useRef(rebuildRevision)
    const abortRef = useRef<AbortController | null>(null)
    const lastRouteKeyRef = useRef<string | null>(null)
    const isProcessingRef = useRef(false)
    const rateLimitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const activeRequestIdRef = useRef(0)
    // ✅ ИСПРАВЛЕНИЕ: Храним routePoints в ref чтобы избежать бесконечных ререндеров
    const routePointsRef = useRef<[number, number][]>(routePoints)
    
    // Обновляем ref только при реальном изменении координат
    const routePointsKey = useMemo(() => {
        if (!Array.isArray(routePoints) || routePoints.length < 2) return null
        return routePoints.map(p => p.join(',')).join('|')
    }, [routePoints])
    
    useEffect(() => {
        routePointsRef.current = routePoints
    }, [routePoints, routePointsKey]) // routePointsKey ensures semantic change; include routePoints to satisfy hooks lint

    const hasTwoPoints = Array.isArray(routePoints) && routePoints.length >= 2
    const routeKey = hasTwoPoints 
        ? `${profileKey}-${routePointsKey}`
        : null
    const hasTwoPointsRef = useRef(hasTwoPoints)
    useEffect(() => {
        hasTwoPointsRef.current = hasTwoPoints
    }, [hasTwoPoints])

    const forceOsrm = useMemo(() => {
        // В dev можно включить форс-OSRM (в основном для driving), чтобы не зависеть от ORS.
        if (typeof process !== 'undefined') {
            const envFlag = (process.env as any)?.EXPO_PUBLIC_FORCE_OSRM;
            if (envFlag === '1' || envFlag === 'true') return true;
        }
        return false;
    }, []);

    // Canonical routing path: server endpoint backed by ORS on the backend
    // (task board #707/#732). Client-side ORS/OSRM/Valhalla below remain only
    // as a fallback for network errors or older deployments without this route.
    const fetchServerRoute = useCallback(async (
        points: [number, number][],
        mode: 'car' | 'bike' | 'foot',
        signal: AbortSignal
    ): Promise<RouteResult> => {
        validateRoutePoints(points)

        const res = await serverRoute(
            points.map(([lng, lat]) => ({ lat, lng })),
            mode,
            { signal, ...(mode === 'bike' && bikeType !== undefined ? { bikeType } : {}) },
        )

        if (!res.ok) {
            await throwForRoutingStatus(res, i18nT('map:components.MapPage.useRouting.servera_marshrutizatsii_41b39b43'))
        }

        const data = await res.json()
        const geometry = data?.geometry

        if (!Array.isArray(geometry) || geometry.length === 0) {
            throw new Error(i18nT('map:components.MapPage.useRouting.pustoy_marshrut_ot_servera_marshrutizatsii_76b3ee86'))
        }

        // The canonical endpoint returns HTTP 200 for its own direct-line
        // fallback. That is a valid response envelope, but not a routed road:
        // accepting it here would cache the waypoint line as healthy and make
        // planner previews claim «route built along roads». Continue through
        // the client fallback chain on either explicit degradation signal,
        // while keeping compatibility with older successful responses that did
        // not include `is_optimal` yet.
        if (data?.provider === 'direct' || data?.is_optimal === false ||
            (mode === 'bike' && bikeType !== undefined && data?.provider !== 'ors')) {
            throw createRoutingError(
                typeof data?.fallback_reason === 'string' && data.fallback_reason
                    ? data.fallback_reason
                    : i18nT('map:components.MapPage.useRouting.ne_udalos_postroit_marshrut_2d05f3d6'),
                'provider_unavailable',
            )
        }

        return {
            coords: geometry as [number, number][],
            distance: Number(data.distance_m) || 0,
            duration: Number(data.duration_s) || 0,
            isOptimal: true,
            ...(data.provider === 'ors' && data.is_optimal === true &&
              Number.isFinite(data.distance_m) && data.distance_m > 0 &&
              Number.isFinite(data.duration_s) && data.duration_s > 0 ? { verifiedOrsMode: mode } : {}),
        }
    }, [bikeType])

    const fetchORS = useCallback(async (
        points: [number, number][],
        mode: 'car' | 'bike' | 'foot',
        signal: AbortSignal
    ): Promise<RouteResult> => {
        validateRoutePoints(points)

        const apiKey = String(ORS_API_KEY ?? '').trim()

        if (!apiKey || apiKey.length < 10) {
            throw createRoutingError(
                i18nT('map:components.MapPage.useRouting.nevernyy_api_klyuch_ili_dostup_zapreschen_c74b17e2'),
                'forbidden',
            );
        }

        let lastError: any = null
        let failingIndex: number | null = null

        for (const radius of ORS_RADIUSES_TO_TRY) {
            try {
                // ✅ УЛУЧШЕНИЕ: Используем retry для устойчивости к временным ошибкам
                return await fetchWithRetry(async () => {
                    // ORS API expects coordinates in [lng, lat] format
                    const coordinates = points.map(([lng, lat]) => [lng, lat])
                    const body: any = { coordinates }
                    if (typeof radius === 'number') {
                        body.radiuses = buildRadiuses(radius, coordinates.length, failingIndex)
                    }

                    const res = await orsDirections(getORSProfile(mode, bikeType), body, apiKey, { signal })

                    if (!res.ok) {
                        const errorText = await res.text().catch(() => '')
                        const { code: orsCode, message: orsMessage } = parseOrsError(errorText)

                        if (res.status === 429) throw createRoutingError(i18nT('map:components.MapPage.useRouting.prevyshen_limit_zaprosov_podozhdite_nemnogo_150df3a6'), 'rate_limit', res.status)
                        if (res.status === 403) throw createRoutingError(i18nT('map:components.MapPage.useRouting.nevernyy_api_klyuch_ili_dostup_zapreschen_c74b17e2'), 'forbidden', res.status)
                        if (res.status === 400) throw createRoutingError(i18nT('map:components.MapPage.useRouting.nekorrektnye_koordinaty_marshruta_88d0d4a1'), 'invalid_route', res.status)

                        const err: any = createRoutingError(
                            i18nT('map:components.MapPage.useRouting.oshibka_ors_value1_value2_0d3e7d54', { value1: res.status, value2: errorText ? ` - ${errorText}` : '' }),
                            'provider_unavailable',
                            res.status,
                        )
                        err.responseText = errorText
                        err.orsCode = orsCode
                        err.orsMessage = orsMessage
                        throw err
                    }

                    const data = await res.json()
                    const feature = data.features?.[0]
                    const geometry = feature?.geometry
                    const summary = feature?.properties?.summary

                    if (!geometry?.coordinates?.length) throw new Error(i18nT('map:components.MapPage.useRouting.pustoy_marshrut_ot_ors_80a1a55d'))

                    {
                        const first = geometry.coordinates?.[0] as any
                        const last = geometry.coordinates?.[geometry.coordinates.length - 1] as any
                        const start = points[0]
                        const end = points[points.length - 1]
                        if (
                            Array.isArray(first) &&
                            Array.isArray(last) &&
                            first.length === 2 &&
                            last.length === 2 &&
                            Array.isArray(start) &&
                            Array.isArray(end)
                        ) {
                            const startSnap = haversineMeters(start, [Number(first[0]), Number(first[1])])
                            const endSnap = haversineMeters(end, [Number(last[0]), Number(last[1])])
                            if (startSnap > WARN_ENDPOINT_SNAP_METERS || endSnap > WARN_ENDPOINT_SNAP_METERS) {
                                console.warn('[useRouting] ORS сильно сместил точки к дороге:', {
                                    startSnapM: Math.round(startSnap),
                                    endSnapM: Math.round(endSnap),
                                })
                            }
                        }
                    }

                    return {
                        coords: geometry.coordinates as [number, number][],
                        distance: summary?.distance || 0,
                        duration: summary?.duration || 0,
                        isOptimal: true,
                        ...(Number.isFinite(summary?.distance) && summary.distance > 0 &&
                          Number.isFinite(summary?.duration) && summary.duration > 0 ? { verifiedOrsMode: mode } : {}),
                    }
                }, ORS_RETRY_ATTEMPTS, ORS_RETRY_BASE_DELAY_MS)
            } catch (e: any) {
                lastError = e
                const orsCode = e?.orsCode
                const maybeIndex = extractFailingIndex(String(e?.orsMessage || e?.responseText || e?.message || ''))
                if (typeof maybeIndex === 'number') failingIndex = maybeIndex
                if (orsCode === 2010 && radius !== ORS_RADIUSES_TO_TRY[ORS_RADIUSES_TO_TRY.length - 1]) {
                    continue
                }
                throw e
            }
        }

        throw lastError || new Error(i18nT('map:components.MapPage.useRouting.oshibka_ors_a4508f9b'))
    }, [ORS_API_KEY, bikeType])

    const fetchOSRM = useCallback(async (
        points: [number, number][],
        mode: 'car' | 'bike' | 'foot',
        signal: AbortSignal
    ): Promise<RouteResult> => {
        validateRoutePoints(points)

        const profile = getOSRMProfile(mode)
        // В dev можно замокать OSRM, чтобы не зависеть от сети/CORS (только при явном флаге)
        const mockOsrm = resolveDevMockFlag({
            name: 'EXPO_PUBLIC_OSRM_MOCK',
            value: process.env.EXPO_PUBLIC_OSRM_MOCK,
            isDev: __DEV__ && !isTestEnv,
        })

        if (mockOsrm) {
            // Прямая линия через все точки (lng,lat)
            const coords = points.map(([lng, lat]) => [lng, lat] as [number, number])
            let distance = 0
            for (let i = 1; i < coords.length; i++) {
                distance += haversineMeters(coords[i - 1], coords[i])
            }
            // Кэшируем мок, чтобы повторные вызовы не давали новые ссылки массива
            routeCache.set(points, profileKey, coords, distance, estimateDurationSeconds(distance, mode))
            return {
                coords,
                distance,
                duration: estimateDurationSeconds(distance, mode),
                isOptimal: true,
            }
        }

        // ✅ БЕЗОПАСНОСТЬ: Валидация профиля (только разрешенные значения)
        const allowedProfiles = ['driving', 'walking', 'cycling'];
        if (!allowedProfiles.includes(profile)) {
            throw new Error(i18nT('map:components.MapPage.useRouting.nekorrektnyy_profil_transporta_23243d7c'));
        }

        let res: Response
        try {
            res = await osrmRoute(
                {
                    coords: points.map(([lng, lat]) => [Number(Number(lng).toFixed(6)), Number(Number(lat).toFixed(6))]),
                    profile: profile as any,
                    overview: 'full',
                    geometries: 'geojson',
                },
                { signal },
            )
        } catch (e: any) {
            if (e?.name === 'AbortError') throw e
            throw createRoutingError(
                e?.message || i18nT('map:components.MapPage.useRouting.osrmUnavailable'),
                getRoutingErrorCode(e) === 'unknown' ? 'provider_unavailable' : getRoutingErrorCode(e),
            )
        }
        
        if (!res.ok) {
            await throwForRoutingStatus(res, 'OSRM')
        }

        const data = await res.json()
        const route = data.routes?.[0]
        
        if (!route?.geometry?.coordinates?.length) throw new Error(i18nT('map:components.MapPage.useRouting.pustoy_marshrut_ot_osrm_0eb45ea3'))
        
        return {
            coords: route.geometry.coordinates as [number, number][],
            distance: route.distance || 0,
            duration: route.duration || 0,
            isOptimal: true,
        }
    }, [isTestEnv, profileKey])

    // Бесплатный routing через Valhalla (Mapzen/Mapbox альтернатива)
    // Используем публичный инстанс valhalla.openstreetmap.de
    const fetchValhalla = useCallback(async (
        points: [number, number][],
        mode: 'car' | 'bike' | 'foot',
        signal: AbortSignal
    ): Promise<RouteResult> => {
        validateRoutePoints(points)

        let result: ValhallaRoutingResult;
        try {
            result = await fetchValhallaRouteGeometry(points, mode, { signal });
        } catch (e: any) {
            if (e?.name === 'AbortError') throw e
            throw createRoutingError(
                e?.message || i18nT('map:components.MapPage.useRouting.valhallaUnavailable'),
                getRoutingErrorCode(e) === 'unknown' ? 'provider_unavailable' : getRoutingErrorCode(e),
            );
        }

        if (!result.ok) {
            if (result.response) await throwForRoutingStatus(result.response, 'Valhalla')
            throw new Error(i18nT('map:components.MapPage.useRouting.pustoy_marshrut_ot_valhalla_25b5523c'));
        }

        return {
            coords: result.coords,
            distance: result.distanceM,
            duration: result.durationS,
            isOptimal: true,
        };
    }, []);

    const calculateDirectDistance = useCallback((points: [number, number][]): number => {
        const validPoints = filterValidCoords(points)
        if (validPoints.length < 2) return 0

        let totalDistance = 0
        for (let i = 1; i < validPoints.length; i++) {
            totalDistance += haversineMeters(validPoints[i - 1], validPoints[i])
        }
        return totalDistance
    }, [])

    useEffect(() => {
        // Если точек меньше двух — не строим маршрут
        if (!hasTwoPoints) {
            // Отменяем любой текущий запрос, чтобы не оставлять loading=true
            if (abortRef.current) {
                abortRef.current.abort()
                abortRef.current = null
            }
            setState({
                loading: false,
                error: false,
                distance: 0,
                duration: 0,
                coords: [],
                errorCode: null,
                routeKey: '',
                rebuildRevision,
                isOptimal: false,
            })
            return
        }
    }, [hasTwoPoints, rebuildRevision, setState])

    useEffect(() => {
        if (!hasTwoPoints || !routeKey) return
        const forcedRebuild = lastRevisionRef.current !== rebuildRevision
        lastRevisionRef.current = rebuildRevision

        // При смене routeKey (включая смену транспорта) сбрасываем isProcessing
        if (lastRouteKeyRef.current !== routeKey) {
            isProcessingRef.current = false
        }

        // routeCache.get ключуется по координатам+transportMode, что эквивалентно routeKey,
        // поэтому используем его как ПЕРВИЧНЫЙ источник независимо от lastRouteKeyRef.
        // (lastRouteKeyRef присваивается только внутри отложенного fetchRoute, и завязка на него
        // приводила к лишним запросам к лимитированному ORS на валидном кэше нового routeKey.)
        const cached = routeCache.get(routePointsRef.current, profileKey)
        if (cached && !forcedRebuild) {
            // Помечаем routeKey как обработанный и фиксируем его, чтобы отложенный
            // fetchRoute из этого же прохода считался stale и не дублировал запрос.
            lastRouteKeyRef.current = routeKey
            isProcessingRef.current = false
            setState({
                loading: false,
                error: false,
                distance: cached.distance,
                duration: cached.duration || estimateDurationSeconds(cached.distance, transportMode),
                coords: cached.coords,
                errorCode: null,
                routeKey, rebuildRevision, isOptimal: true,
                verifiedOrsMode: cached.verifiedOrsMode,
            })
            // routeKey уже включает transportMode, поэтому безопасно не перестраивать маршрут повторно.
            return
        }

        // Skip if already processing this exact route
        if (!forcedRebuild && lastRouteKeyRef.current === routeKey && isProcessingRef.current) {
            return
        }

        const currentPoints = routePointsRef.current

        // Debounce + abort previous routing request
        if (abortRef.current) {
            abortRef.current.abort()
        }
        const abortController = new AbortController()
        abortRef.current = abortController

        if (rateLimitTimerRef.current) {
            clearTimeout(rateLimitTimerRef.current)
            rateLimitTimerRef.current = null
        }

        const fetchRoute = async () => {
            const requestId = ++activeRequestIdRef.current
            isProcessingRef.current = true
            lastRouteKeyRef.current = routeKey

            const isStale = () =>
                activeRequestIdRef.current !== requestId ||
                lastRouteKeyRef.current !== routeKey ||
                abortController.signal.aborted

            const commitIfCurrent = (fn: () => void) => {
                if (isStale()) return
                fn()
            }

            try {
                commitIfCurrent(() => {
                    setState({
                        loading: true, error: false, errorCode: null,
                        distance: cached?.distance ?? 0, duration: cached?.duration ?? 0,
                        coords: cached?.coords ?? [],
                        routeKey, rebuildRevision, isOptimal: !!cached,
                    })
                })
                // Record request even if stale-check would skip UI updates; it still counts towards rate limiting.
                routeRequestLimiter.recordRequest()

                // `EXPO_PUBLIC_FORCE_OSRM` historically existed to force OSRM for driving in dev.
                // For bike/foot the public OSRM profile isn't reliable; if we have an ORS key,
                // prefer ORS regardless of this flag.
                const normalizedApiKey = String(ORS_API_KEY ?? '').trim()
                const shouldUseORS =
                    !!normalizedApiKey && (transportMode !== 'car' || !forceOsrm)

                const isWeb =
                    typeof window !== 'undefined' && typeof document !== 'undefined'

                let lastError: any = null

                const attempt = async (label: string, fn: () => Promise<RouteResult>) => {
                    try {
                        return await fn()
                    } catch (e: any) {
                        lastError = e
                        const msg = e?.message || String(e)
                        console.warn(`[useRouting] ${label} failed, trying fallback...`, msg)
                        return null
                    }
                }

                let result: RouteResult | null = null

                // 0) Primary: canonical server routing endpoint (backend-configured ORS).
                result = await attempt('ServerRouting', () =>
                    fetchServerRoute(currentPoints, transportMode, abortController.signal)
                )

                // 1) Fallback: client-side ORS if we have a key (best for all transport modes).
                if (!result && shouldUseORS) {
                    result = await attempt('ORS', () =>
                        fetchORS(currentPoints, transportMode, abortController.signal)
                    )
                }

                // 2) Fallback: Valhalla for bike/foot (mode-aware).
                // On web it might fail due to CORS; in that case we still fall back further.
                if (!result && !explicitBikeProfile && transportMode !== 'car') {
                    result = await attempt('Valhalla', () =>
                        fetchValhalla(currentPoints, transportMode, abortController.signal)
                    )
                }

                // A driving route must never be cached or shared as a walk (#4050).
                if (!result && !explicitBikeProfile && (transportMode === 'car' || (isWeb && transportMode === 'bike'))) {
                    result = await attempt('OSRM', () =>
                        fetchOSRM(currentPoints, 'car', abortController.signal)
                    )
                }

                if (!result) {
                    if (explicitBikeProfile) throw createRoutingError(i18nT('map:bikeProfile.unavailable'), getRoutingErrorCode(lastError) ?? 'provider_unavailable')
                    throw lastError || new Error(i18nT('map:components.MapPage.useRouting.ne_udalos_postroit_marshrut_2d05f3d6'))
                }

                // Ensure the polyline visually starts/ends at the selected markers
                // even when the routing provider snaps endpoints to the road graph.
                result = {
                    ...result,
                    coords: ensureAnchoredGeometry(currentPoints, result.coords),
                }

                const duration = result.duration || estimateDurationSeconds(result.distance, transportMode)
                if (isStale()) return

                routeCache.set(currentPoints, profileKey, result.coords, result.distance, duration, result.verifiedOrsMode)

                commitIfCurrent(() => {
                    setState({
                        loading: false,
                        error: false,
                        distance: result.distance,
                        duration,
                        coords: result.coords,
                        errorCode: null,
                        routeKey, rebuildRevision, isOptimal: true,
                        verifiedOrsMode: result.verifiedOrsMode,
                    })
                })
            } catch (primaryError: any) {
                if (primaryError?.name === 'AbortError') return

                // Fallback: direct line
                const directDistance = calculateDirectDistance(currentPoints)
                const duration = estimateDurationSeconds(directDistance, transportMode)
                const msg = primaryError?.message || i18nT('map:components.MapPage.useRouting.ne_udalos_postroit_marshrut_2d05f3d6')
                const errorCode = getRoutingErrorCode(primaryError)

                console.warn('[useRouting] ⚠️ Route building failed, using direct line:', {
                    error: msg,
                    distance: directDistance,
                    duration,
                    coordsCount: currentPoints?.length,
                    firstCoords: currentPoints?.slice(0, 2),
                })

                commitIfCurrent(() => {
                    setState({
                        loading: false,
                        error: msg,
                        distance: cached?.distance ?? directDistance,
                        duration: cached?.duration || duration,
                        coords: cached?.coords ?? currentPoints,
                        errorCode,
                        routeKey, rebuildRevision, isOptimal: !!cached,
                    })
                })
                if (isStale()) return
                // Direct-line geometry is a degraded visual fallback, never a
                // successful route. Do not put it into the healthy route cache:
                // otherwise the next mount clears the error and hides provider
                // recovery behind an hour-long cached straight line.
            } finally {
                // Prevent older in-flight requests from clearing the "processing" flag for newer ones.
                if (activeRequestIdRef.current === requestId) {
                    isProcessingRef.current = false
                }
            }
        }

        // The client limiter (MIN_REQUEST_INTERVAL + minute quota) defers the
        // build, it never ends it (#2481): the effect deps do not change while
        // waiting, so a dropped request left a terminal straight line until the
        // user moved a point. Short waits are a silent coalescing pause like the
        // debounce; only a quota wait is shown as `rate_limit` (degraded,
        // isOptimal=false, never cached) until the scheduled retry. One timer at
        // a time in rateLimitTimerRef; cleanup/unmount clear it and abort.
        const debounceMs = isTestEnv ? 0 : ROUTE_DEBOUNCE_MS
        const limiterActive = routeRequestLimiter.isRequestLimiterActive()
        const deferUntilAllowed = () => {
            const waitTime = routeRequestLimiter.getTimeUntilNextRequest()
            if (waitTime > ROUTE_MIN_REQUEST_INTERVAL_MS) {
                const directDistance = calculateDirectDistance(currentPoints)
                setState({
                    loading: false,
                    error: i18nT('map:components.MapPage.useRouting.slishkom_mnogo_zaprosov_podozhdite_value1_s_ef8e6bb3', { value1: Math.ceil(waitTime / 1000) }),
                    errorCode: 'rate_limit',
                    distance: cached?.distance ?? directDistance,
                    duration: cached?.duration || estimateDurationSeconds(directDistance, transportMode),
                    coords: cached?.coords ?? currentPoints,
                    routeKey, rebuildRevision, isOptimal: !!cached,
                })
            }
            rateLimitTimerRef.current = setTimeout(runWhenAllowed, Math.max(debounceMs, waitTime, 1))
        }
        const runWhenAllowed = () => {
            rateLimitTimerRef.current = null
            if (abortController.signal.aborted) return
            if (limiterActive && !routeRequestLimiter.canMakeRequest()) {
                deferUntilAllowed()
                return
            }
            void fetchRoute()
        }

        if (limiterActive && !routeRequestLimiter.canMakeRequest()) {
            deferUntilAllowed()
        } else {
            // Slight debounce to coalesce quick successive changes (clicks, swap, etc.)
            rateLimitTimerRef.current = setTimeout(runWhenAllowed, debounceMs)
        }

        return () => {
            if (rateLimitTimerRef.current) {
                clearTimeout(rateLimitTimerRef.current)
                rateLimitTimerRef.current = null
            }
            try {
                abortController.abort()
            } catch {
                // noop
            }
        }
    }, [hasTwoPoints, routePointsKey, routeKey, rebuildRevision, transportMode, profileKey, explicitBikeProfile, ORS_API_KEY, calculateDirectDistance, fetchServerRoute, fetchORS, fetchOSRM, fetchValhalla, forceOsrm, isTestEnv])

    useEffect(() => {
        return () => {
            if (rateLimitTimerRef.current) {
                clearTimeout(rateLimitTimerRef.current)
                rateLimitTimerRef.current = null
            }
            if (abortRef.current) {
                abortRef.current.abort()
                abortRef.current = null
            }
        }
    }, [])

    return state
}
