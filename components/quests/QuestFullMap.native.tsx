// components/quests/QuestFullMap.native.tsx
// Native-реализация карты квеста: WebView + Leaflet (как Map.ios.tsx).
// Web-версия (react-leaflet) — в QuestFullMap.tsx; она грузит Leaflet только на web,
// из-за чего на native карта навсегда висла в «Загрузка карты...» (F-22).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { runAfterInteractions } from '@/utils/runAfterInteractions';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { buildQuestOfflineMapGeoJSON, buildQuestOfflineMapGpx } from './questOfflineMapExport';
import { buildQuestRouteGeometry, closeQuestRouteLoop, type QuestRouteMode } from './questRouteGeometry';
import { questPointsMapStatus, type QuestMapRouteMode } from './questMapPresentation';
import { hasRoutedQuestTrack, useQuestRouteGeometry, type QuestRouteGeometryState } from './useQuestRouteGeometry';
import { saveAndShareQuestMapPng } from './questNativeMapPng';
import {
    parseQuestMapBridgeMessage,
    type QuestMapMarkerStatus,
} from './questMapBridge';
import {
    formatQuestMapPointTitle,
    groupQuestStepPoints,
    normalizeQuestStepPoints,
    type QuestStepPoint,
} from './questMapPoints';
import { openQuestMap, type QuestMapApp } from './questWizardHelpers';
import { buildQuestNativeMapHtml } from './questNativeMapHtml';
import { translatePlural, translate as i18nT } from '@/i18n'
import { formatDistanceMeters, ROUTE_DISTANCE_FORMAT } from '@/utils/distanceCalculator'
import { openExternalUrl } from '@/utils/externalLinks';
import { showToast } from '@/utils/toast'
import ModalToastHost from '@/components/ui/ModalToastHost'

// #2127: ошибка экспорта — тостом через общий канал (раньше Alert.alert).
const notifyExportError = (text1: string, text2: string) => {
    void showToast({ type: 'error', text1, text2, position: 'bottom' });
};


const MIN_INLINE_MAP_HEIGHT = 420;

function formatPointCount(count: number) {
    return translatePlural('quests:components.quests.QuestFullMap.pointsCount', count, { value1: count });
}

// Панель маршрута квеста — маршрутная поверхность (#1440/#1449): дробный
// километр держится и на длинных велоквестах, разделители берёт из локали.
const formatRouteDistance = (meters: number) => {
    if (!Number.isFinite(meters) || meters <= 0) return null;
    return formatDistanceMeters(meters, ROUTE_DISTANCE_FORMAT);
};

const getRouteStatusText = (
    route: QuestRouteGeometryState,
    routeMode: QuestMapRouteMode,
    walkTailMeters?: number | null,
) => {
    if (routeMode === 'points') return questPointsMapStatus(walkTailMeters);
    if (route.status === 'loading') {
        return routeMode === 'bike'
            ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeLoading')
            : i18nT('quests:components.quests.QuestFullMap.stroim_peshiy_marshrut_po_dorozhkam_8ab3ce79');
    }
    if (hasRoutedQuestTrack(route.track, route.source)) {
        const distance = formatRouteDistance(route.distanceM);
        if (routeMode === 'bike') {
            return distance
                ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeReadyWithDistance', { value1: distance })
                : i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeReady');
        }
        return distance ? i18nT('quests:components.quests.QuestFullMap.peshiy_marshrut_gotov_value1_62786bc6', { value1: distance }) : i18nT('quests:components.quests.QuestFullMap.peshiy_marshrut_gotov_01c8c350');
    }
    if (route.status === 'fallback') return i18nT('quests:components.quests.QuestFullMap.marshrutizator_nedostupen_pokazana_priblizit_20e198c4');
    return i18nT('quests:components.quests.QuestFullMap.dobavte_minimum_dve_tochki_dlya_marshruta_1653582f');
};

const EMPTY_QUEST_ROUTE_TRACK: [number, number][] = [];

function QuestFullMap({
    steps,
    height = 520,
    title = i18nT('quests:components.quests.QuestFullMap.karta_kvesta_8aa1d381'),
    activeStepIndex,
    allowFullscreen = true,
    onClose,
    interactive = true,
    pointerFrozen = false,
    closeLoop = false,
    routeMode = 'foot',
    sharedRoute,
    walkTailTrack = null,
    walkTailMeters = null,
}: {
    steps: QuestStepPoint[];
    height?: number;
    title?: string;
    activeStepIndex?: number;
    allowFullscreen?: boolean;
    onClose?: () => void;
    interactive?: boolean;
    pointerFrozen?: boolean;
    /** Кольцевой квест (тег `loop`): маршрут замыкается сегментом «финиш → старт». */
    closeLoop?: boolean;
    routeMode?: QuestMapRouteMode;
    sharedRoute?: QuestRouteGeometryState;
    /** [lng, lat] of a verified walking tail. Empty means markers only. */
    walkTailTrack?: readonly [number, number][] | null;
    walkTailMeters?: number | null;
}) {
    const [isLoading, setIsLoading] = useState(true);
    const [exportMenuVisible, setExportMenuVisible] = useState(false);
    const [fullscreenVisible, setFullscreenVisible] = useState(false);
    // Пока идёт закрытие fullscreen — снимаем pointerEvents с WebView, чтобы native
    // touch-responder успел получить UP/CANCEL до размонтирования (RN touch-deadlock).
    const [fullscreenClosing, setFullscreenClosing] = useState(false);
    const [markerStatus, setMarkerStatus] = useState<QuestMapMarkerStatus | null>(null);
    const [isExportingPng, setIsExportingPng] = useState(false);
    const webViewRef = useRef<WebView>(null);
    const pngResolverRef = useRef<((dataUrl: string | null) => void) | null>(null);
    const pngTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const { height: viewportHeight } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const resolvedHeight = Math.max(MIN_INLINE_MAP_HEIGHT, Math.round(height));
    const fullscreenMapHeight = Math.max(360, Math.round(viewportHeight - insets.top));

    // Двухфазное закрытие fullscreen-карты. Синхронный unmount WebView во время
    // активного жеста пана оставляет JSResponder залоченным (DOWN без UP/CANCEL) —
    // приложение перестаёт принимать касания (#809). Сначала гасим pointerEvents
    // WebView, затем размонтируем Modal после завершения touch-каскада.
    const closeFullscreen = useCallback(() => {
        setFullscreenClosing(true);
        runAfterInteractions(() => {
            setFullscreenVisible(false);
            setFullscreenClosing(false);
        });
    }, []);

    useAndroidBackHandler(() => {
        if (fullscreenVisible) {
            closeFullscreen();
            return true;
        }
        return false;
    });

    const points = useMemo(
        () => normalizeQuestStepPoints(steps),
        [steps]
    );
    const questNavProviders = useMemo<Array<{ app: QuestMapApp; label: string }>>(
        () => [
            { app: 'google', label: 'Google' },
            { app: 'organic', label: 'Organic' },
            { app: 'waze', label: 'Waze' },
            { app: 'yandex', label: i18nT('quests:components.quests.QuestFullMap.navigation.yandex') },
            { app: 'osm', label: 'OSM' },
        ],
        [],
    );

    // Группировка совпадающих координат (как в web-версии)
    const groupedPoints = useMemo(
        () => groupQuestStepPoints(
            points,
            pointNumber => i18nT(
                'quests:components.quests.QuestFullMap.pointFallback',
                { value1: pointNumber },
            ),
            formatQuestMapPointTitle,
        ),
        [points],
    );

    const pointsOnly = routeMode === 'points';
    const geometryMode: QuestRouteMode = routeMode === 'bike' ? 'bike' : 'foot';
    const localRoute = useQuestRouteGeometry(points, {
        closeLoop,
        routeMode: geometryMode,
        enabled: !sharedRoute && !pointsOnly,
    });
    const routeGeometry = sharedRoute ?? localRoute;
    const routeIsRouted = !pointsOnly && hasRoutedQuestTrack(routeGeometry.track, routeGeometry.source);
    const routeStatusText = getRouteStatusText(routeGeometry, routeMode, walkTailMeters);
    const routeLineKind = pointsOnly ? 'walk' as const : routeIsRouted ? 'routed' as const : 'fallback' as const;
    const routeLineTrack = useMemo((): readonly [number, number][] => {
        if (pointsOnly) {
            return walkTailTrack && walkTailTrack.length >= 2 ? walkTailTrack : EMPTY_QUEST_ROUTE_TRACK;
        }
        if (routeGeometry.track.length >= 2) return routeGeometry.track;
        return points.map((point) => [point.lng, point.lat]);
    }, [points, pointsOnly, routeGeometry.track, walkTailTrack]);

    const htmlContent = useMemo(
        () => buildQuestNativeMapHtml({
            points,
            routeLineTrack,
            routeIsRouted,
            routeLineKind,
            connectWaypoints: !pointsOnly,
            groupedPoints,
            colors,
            interactive,
            questNavProviders,
        }),
        [points, routeLineTrack, routeIsRouted, routeLineKind, pointsOnly, groupedPoints, colors, interactive, questNavProviders],
    );

    useEffect(() => {
        if (isLoading) return;
        webViewRef.current?.injectJavaScript(
            `window.setActiveStep && window.setActiveStep(${activeStepIndex ?? 'null'}); true;`
        );
    }, [activeStepIndex, isLoading]);

    useEffect(() => {
        setIsLoading(true);
        setMarkerStatus(null);
    }, [htmlContent]);

    const handleMapMessage = (event: WebViewMessageEvent) => {
        const message = parseQuestMapBridgeMessage(event.nativeEvent.data);
        if (!message) return;
        if (message.type === 'quest-map-png') {
            const resolver = pngResolverRef.current;
            pngResolverRef.current = null;
            if (pngTimeoutRef.current) {
                clearTimeout(pngTimeoutRef.current);
                pngTimeoutRef.current = null;
            }
            resolver?.(message.ok ? message.dataUrl : null);
            return;
        }
        if (message.type === 'quest-map-nav') {
            void openQuestMap(
                { lat: message.lat, lng: message.lng, title: message.title },
                message.app,
            );
            return;
        }
        if (message.type === 'OPEN_URL') {
            void openExternalUrl(message.url, { allowedProtocols: ['https:'] });
            return;
        }
        setMarkerStatus({
            expectedMarkers: message.expectedMarkers || groupedPoints.length,
            markerNodes: message.markerNodes || 0,
            visibleMarkers: message.visibleMarkers || 0,
            settled: message.settled,
        });
    };

    const markersConfirmed =
        Boolean(markerStatus) &&
        markerStatus!.expectedMarkers > 0 &&
        markerStatus!.visibleMarkers >= markerStatus!.expectedMarkers;
    const markersMissing =
        Boolean(markerStatus?.settled) &&
        markerStatus!.expectedMarkers > 0 &&
        markerStatus!.visibleMarkers < markerStatus!.expectedMarkers;

    const handleZoom = (direction: 'in' | 'out') => {
        const fn = direction === 'in' ? '__qmZoomIn' : '__qmZoomOut';
        webViewRef.current?.injectJavaScript(`window.${fn} && window.${fn}(); true;`);
    };

    // Просим WebView отрисовать off-DOM canvas и вернуть PNG data-URL.
    // Мост injectJavaScript → postMessage: резолвер держим в ref, страхуем таймаутом,
    // чтобы зависший рендер не блокировал экспорт навсегда.
    const requestQuestMapPng = useCallback(() => {
        return new Promise<string | null>(resolve => {
            if (pngTimeoutRef.current) clearTimeout(pngTimeoutRef.current);
            pngResolverRef.current = resolve;
            pngTimeoutRef.current = setTimeout(() => {
                pngResolverRef.current = null;
                pngTimeoutRef.current = null;
                resolve(null);
            }, 15000);
            webViewRef.current?.injectJavaScript('window.__qmExportPng && window.__qmExportPng(); true;');
        });
    }, []);

    const shareAsPNG = async () => {
        if (isExportingPng) return;
        setIsExportingPng(true);
        try {
            const dataUrl = await requestQuestMapPng();
            const ok = await saveAndShareQuestMapPng({ dataUrl, title });
            if (!ok && dataUrl == null) {
                notifyExportError(i18nT('quests:components.quests.QuestFullMap.eksport_png_f998b6c7'), i18nT('quests:components.quests.QuestFullMap.ne_udalos_sformirovat_izobrazhenie_karty_pop_8f0c211b'));
            } else if (!ok) {
                notifyExportError(i18nT('quests:components.quests.QuestFullMap.eksport_png_f998b6c7'), i18nT('quests:components.quests.QuestFullMap.ne_udalos_podelitsya_izobrazheniem_karty_f9e98473'));
            }
        } catch {
            notifyExportError(i18nT('quests:components.quests.QuestFullMap.eksport_png_f998b6c7'), i18nT('quests:components.quests.QuestFullMap.ne_udalos_sformirovat_izobrazhenie_karty_91b89c4b'));
        } finally {
            setIsExportingPng(false);
        }
    };

    useEffect(() => {
        return () => {
            if (pngTimeoutRef.current) clearTimeout(pngTimeoutRef.current);
            pngResolverRef.current = null;
        };
    }, []);

    const resolveRoutedTrackForExport = async () => {
        if (pointsOnly) return null;
        if (routeIsRouted) return routeGeometry.track;

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const routePoints = closeLoop ? closeQuestRouteLoop(points) : points;
            const result = await buildQuestRouteGeometry(routePoints, { signal: controller.signal, routeMode: geometryMode });
            return result.source === 'routed' && result.track.length >= 2 ? result.track : null;
        } finally {
            clearTimeout(timeout);
        }
    };

    const shareAsGPX = async () => {
        try {
            if (pointsOnly) {
                const gpxFile = buildQuestOfflineMapGpx({
                    title,
                    steps: points,
                    routeTrack: walkTailTrack && walkTailTrack.length >= 2 ? [...walkTailTrack] : undefined,
                    routeSource: walkTailTrack && walkTailTrack.length >= 2 ? 'routed' : undefined,
                    pointsOnly: true,
                });
                const cacheDir = FileSystem.cacheDirectory ?? '';
                const fileUri = `${cacheDir}${gpxFile.filename}`;
                await FileSystem.writeAsStringAsync(fileUri, gpxFile.content);
                if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(fileUri, {
                        mimeType: gpxFile.mimeType,
                        dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                    });
                }
                return;
            }
            const routedTrack = await resolveRoutedTrackForExport();
            if (!routedTrack) {
                notifyExportError(i18nT('quests:components.quests.QuestFullMap.eksport_gpx_5b594fb6'), routeMode === 'bike' ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeBuildFailed') : i18nT('quests:components.quests.QuestFullMap.ne_udalos_postroit_realnyy_peshiy_marshrut_s_01a5921d'));
                return;
            }

            const gpxFile = buildQuestOfflineMapGpx({ title, steps: points, routeTrack: routedTrack, routeSource: 'routed', routeMode: geometryMode });
            const cacheDir = FileSystem.cacheDirectory ?? '';
            const fileUri = `${cacheDir}${gpxFile.filename}`;
            await FileSystem.writeAsStringAsync(fileUri, gpxFile.content);
            if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(fileUri, {
                    mimeType: gpxFile.mimeType,
                    dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                });
            }
        } catch {
            notifyExportError(i18nT('quests:components.quests.QuestFullMap.eksport_a573001b'), i18nT('quests:components.quests.QuestFullMap.ne_udalos_podelitsya_gpx_faylom_fbac86e9'));
        }
    };

    const shareAsGeoJSON = async () => {
        try {
            if (pointsOnly) {
                const cacheDir = FileSystem.cacheDirectory ?? '';
                const fileUri = `${cacheDir}${title.replace(/\s+/g, '_')}.geojson`;
                await FileSystem.writeAsStringAsync(
                    fileUri,
                    buildQuestOfflineMapGeoJSON({
                        title,
                        steps: points,
                        routeTrack: walkTailTrack && walkTailTrack.length >= 2 ? [...walkTailTrack] : undefined,
                        routeSource: walkTailTrack && walkTailTrack.length >= 2 ? 'routed' : undefined,
                        pointsOnly: true,
                    }),
                );
                if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(fileUri, {
                        mimeType: 'application/geo+json',
                        dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                    });
                }
                return;
            }
            const routedTrack = await resolveRoutedTrackForExport();
            if (!routedTrack) {
                notifyExportError(i18nT('quests:components.quests.QuestFullMap.eksport_geojson_2369b67f'), routeMode === 'bike' ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeBuildFailed') : i18nT('quests:components.quests.QuestFullMap.ne_udalos_postroit_realnyy_peshiy_marshrut_s_433c08de'));
                return;
            }

            const cacheDir = FileSystem.cacheDirectory ?? '';
            const fileUri = `${cacheDir}${title.replace(/\s+/g, '_')}.geojson`;
            await FileSystem.writeAsStringAsync(
                fileUri,
                buildQuestOfflineMapGeoJSON({ title, steps: points, routeTrack: routedTrack, routeSource: 'routed', routeMode: geometryMode }),
            );
            if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(fileUri, {
                    mimeType: 'application/geo+json',
                    dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                });
            }
        } catch {
            notifyExportError(i18nT('quests:components.quests.QuestFullMap.eksport_a573001b'), i18nT('quests:components.quests.QuestFullMap.ne_udalos_podelitsya_geojson_faylom_5bb0e239'));
        }
    };

    if (points.length === 0) {
        return (
            <View style={[styles.wrap, { height: resolvedHeight }]}>
                <Text style={styles.loadingText}>{i18nT('quests:components.quests.QuestFullMap.net_tochek_marshruta_dlya_karty_bd5c5d99')}</Text>
            </View>
        );
    }

    return (
        <View style={[styles.wrap, { height: resolvedHeight }]}>
            <View
                style={styles.toolbar}
                testID={onClose ? 'quest-fullscreen-toolbar' : 'quest-map-toolbar'}
            >
                <Text style={styles.toolbarTitle} numberOfLines={1}>
                    {title}
                </Text>
                <View style={styles.toolbarActions}>
                    {allowFullscreen && (
                        <TouchableOpacity
                            style={styles.mobileMenuButton}
                            onPress={() => setFullscreenVisible(true)}
                            accessibilityRole="button"
                            accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.otkryt_kartu_kvesta_na_ves_ekran_50d6d221')}
                        >
                            <Feather name="maximize-2" size={18} color={colors.textOnPrimary} />
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        style={styles.mobileMenuButton}
                        onPress={() => setExportMenuVisible(true)}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.skachat_marshrut_png_gpx_geojson_79e8c69f')}
                    >
                        <Feather name="download" size={18} color={colors.textOnPrimary} />
                    </TouchableOpacity>
                    {onClose && (
                        <TouchableOpacity
                            style={styles.fullscreenClose}
                            onPress={onClose}
                            accessibilityRole="button"
                            accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.zakryt_polnoekrannuyu_kartu_kvesta_9c32a17c')}
                        >
                            <Feather name="x" size={20} color={colors.text} />
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {fullscreenVisible ? (
                <Modal
                    visible={fullscreenVisible}
                    transparent={false}
                    animationType="slide"
                    statusBarTranslucent
                    onRequestClose={closeFullscreen}
                >
                    <View style={[styles.fullscreenModal, { paddingTop: insets.top }]}>
                        <QuestFullMap
                            steps={steps}
                            closeLoop={closeLoop}
                            routeMode={routeMode}
                            sharedRoute={pointsOnly ? undefined : routeGeometry}
                            walkTailTrack={walkTailTrack}
                            walkTailMeters={walkTailMeters}
                            height={fullscreenMapHeight}
                            title={title}
                            activeStepIndex={activeStepIndex}
                            allowFullscreen={false}
                            onClose={closeFullscreen}
                            pointerFrozen={fullscreenClosing}
                        />
                        <ModalToastHost visible={fullscreenVisible} />
                    </View>
                </Modal>
            ) : null}

            <View
                style={styles.routeStatus}
                testID="quest-map-route-status"
                accessibilityLabel={routeStatusText}
            >
                <Feather
                    name={pointsOnly ? 'map-pin' : routeGeometry.status === 'loading' ? 'loader' : routeIsRouted ? 'navigation' : 'alert-triangle'}
                    size={14}
                    color={pointsOnly || routeIsRouted ? colors.primary : routeGeometry.status === 'loading' ? colors.textMuted : colors.warningDark}
                />
                <Text style={styles.routeStatusText} numberOfLines={2}>
                    {routeStatusText}
                </Text>
            </View>

            <View
                style={styles.pointStatus}
                testID="quest-map-points-status"
                accessibilityLabel={
                    markersConfirmed
                        ? i18nT('quests:components.quests.QuestFullMap.value1_na_karte_23ac5875', { value1: formatPointCount(points.length) })
                        : markersMissing
                          ? i18nT('quests:components.quests.QuestFullMap.tochki_karty_ne_otrisovalis_4b6fa92f')
                          : i18nT('quests:components.quests.QuestFullMap.value1_zagruzhayutsya_na_kartu_430cc5cb', { value1: formatPointCount(points.length) })
                }
            >
                <Feather
                    name={markersConfirmed ? 'map-pin' : 'loader'}
                    size={14}
                    color={markersConfirmed ? colors.primary : colors.textMuted}
                />
                <Text style={styles.pointStatusText} numberOfLines={1}>
                    {markersConfirmed
                        ? i18nT('quests:components.quests.QuestFullMap.value1_na_karte_23ac5875', { value1: formatPointCount(points.length) })
                        : markersMissing
                          ? i18nT('quests:components.quests.QuestFullMap.tochki_karty_ne_otrisovalis_4b6fa92f')
                          : i18nT('quests:components.quests.QuestFullMap.value1_zagruzhayutsya_na_kartu_430cc5cb', { value1: formatPointCount(points.length) })}
                </Text>
            </View>

            <Modal
                visible={exportMenuVisible}
                transparent
                animationType="slide"
                onRequestClose={() => setExportMenuVisible(false)}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    activeOpacity={1}
                    onPress={() => setExportMenuVisible(false)}
                    accessible={false}
                >
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>{i18nT('quests:components.quests.QuestFullMap.eksport_marshruta_365e5842')}</Text>
                        <TouchableOpacity
                            style={styles.modalOption}
                            accessibilityRole="button"
                            onPress={() => {
                                setExportMenuVisible(false);
                                void shareAsPNG();
                            }}
                        >
                            <Text style={styles.modalOptionText}>{i18nT('quests:components.quests.QuestFullMap.podelitsya_png_cea537a4')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.modalOption}
                            accessibilityRole="button"
                            onPress={() => {
                                setExportMenuVisible(false);
                                void shareAsGPX();
                            }}
                        >
                            <Text style={styles.modalOptionText}>{i18nT('quests:components.quests.QuestFullMap.podelitsya_gpx_781eaf8e')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.modalOption}
                            accessibilityRole="button"
                            onPress={() => {
                                setExportMenuVisible(false);
                                void shareAsGeoJSON();
                            }}
                        >
                            <Text style={styles.modalOptionText}>{i18nT('quests:components.quests.QuestFullMap.podelitsya_geojson_1c4cb024')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.modalOption, styles.cancelOption]}
                            accessibilityRole="button"
                            onPress={() => setExportMenuVisible(false)}
                        >
                            <Text style={styles.cancelOptionText}>{i18nT('common:action.cancel')}</Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>

            <View style={styles.mapBox} pointerEvents={pointerFrozen ? 'none' : 'auto'}>
                {isLoading && (
                    <View style={styles.loader}>
                        <ActivityIndicator size="large" color={colors.primaryDark} />
                        <Text style={styles.loadingText}>{i18nT('quests:components.quests.QuestFullMap.zagruzka_karty_7aad04b6')}</Text>
                    </View>
                )}
                <WebView
                    ref={webViewRef}
                    testID="quest-map-webview"
                    source={{ html: htmlContent }}
                    style={styles.map}
                    javaScriptEnabled
                    domStorageEnabled
                    startInLoadingState
                    onLoadEnd={() => setIsLoading(false)}
                    onMessage={handleMapMessage}
                    scrollEnabled={interactive}
                    nestedScrollEnabled={interactive}
                />
                <View style={styles.zoomControls} pointerEvents="box-none">
                    <TouchableOpacity
                        style={styles.zoomButton}
                        onPress={() => handleZoom('in')}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.priblizit_kartu_aa504c98')}
                    >
                        <Text style={styles.zoomButtonText}>+</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.zoomButton}
                        onPress={() => handleZoom('out')}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.otdalit_kartu_1b6a4a22')}
                    >
                        <Text style={styles.zoomButtonText}>−</Text>
                    </TouchableOpacity>
                </View>
            </View>

            <View style={styles.touchHints}>
                <Text style={styles.hintText}>
                    {interactive
                        ? i18nT('quests:components.quests.QuestFullMap.dvumya_paltsami_dlya_masshtabirovaniya_2e3cc5a3')
                        : i18nT('quests:components.quests.QuestFullMap.otkroyte_kartu_na_ves_ekran_chtoby_peremesch_a990f545')}
                </Text>
            </View>

            {isExportingPng ? (
                <View style={styles.pngOverlay} pointerEvents="auto">
                    <ActivityIndicator size="large" color={colors.primaryDark} />
                    <Text style={styles.loadingText}>{i18nT('quests:components.quests.QuestFullMap.gotovim_izobrazhenie_karty_a9ade26f')}</Text>
                </View>
            ) : null}
        </View>
    );
}

const createStyles = (colors: ThemedColors) =>
    StyleSheet.create({
        wrap: {
            width: '100%',
            borderRadius: 16,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
        },
        toolbar: {
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: colors.backgroundSecondary,
            minHeight: 44,
        },
        toolbarTitle: {
            fontWeight: '700',
            color: colors.text,
            fontSize: 14,
            flex: 1,
            marginRight: 8,
        },
        toolbarActions: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
        },
        // Парно с web-веткой `questFullMapStyles.ts` (#1274): тач-таргет 44dp
        // задаётся явно, а не набирается padding'ом вокруг иконки.
        mobileMenuButton: {
            padding: 8,
            minWidth: 44,
            minHeight: 44,
            borderRadius: 8,
            backgroundColor: colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
        },
        fullscreenModal: {
            flex: 1,
            backgroundColor: colors.background,
        },
        fullscreenClose: {
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.backgroundSecondary,
        },
        mapBox: {
            flex: 1,
            minHeight: 280,
        },
        map: {
            flex: 1,
        },
        routeStatus: {
            minHeight: 36,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            backgroundColor: colors.surface,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
        },
        routeStatusText: {
            flex: 1,
            fontSize: 13,
            fontWeight: '600',
            color: colors.text,
        },
        pointStatus: {
            minHeight: 36,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            backgroundColor: colors.surface,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
        },
        pointStatusText: {
            flex: 1,
            fontSize: 13,
            fontWeight: '600',
            color: colors.text,
        },
        zoomControls: {
            position: 'absolute',
            right: 12,
            bottom: 12,
            gap: 8,
        },
        zoomButton: {
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.2,
            shadowRadius: 4,
            elevation: 3,
        },
        zoomButtonText: {
            fontSize: 24,
            lineHeight: 26,
            fontWeight: '700',
            color: colors.text,
        },
        loader: {
            ...StyleSheet.absoluteFill,
            justifyContent: 'center',
            alignItems: 'center',
            gap: 8,
            zIndex: 10,
            backgroundColor: colors.surface,
        },
        pngOverlay: {
            ...StyleSheet.absoluteFill,
            justifyContent: 'center',
            alignItems: 'center',
            gap: 8,
            zIndex: 20,
            backgroundColor: colors.overlay,
        },
        loadingText: {
            textAlign: 'center',
            padding: 20,
            color: colors.textMuted,
        },
        modalOverlay: {
            flex: 1,
            backgroundColor: colors.overlay,
            justifyContent: 'flex-end',
        },
        modalContent: {
            backgroundColor: colors.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 20,
            paddingBottom: 30,
        },
        modalTitle: {
            fontSize: 18,
            fontWeight: 'bold',
            textAlign: 'center',
            marginBottom: 20,
            color: colors.text,
        },
        modalOption: {
            padding: 16,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
        },
        modalOptionText: {
            fontSize: 16,
            color: colors.text,
            textAlign: 'center',
        },
        cancelOption: {
            marginTop: 10,
            backgroundColor: colors.backgroundSecondary,
            borderRadius: 12,
            borderBottomWidth: 0,
        },
        cancelOptionText: {
            fontSize: 16,
            color: colors.textMuted,
            fontWeight: '600',
            textAlign: 'center',
        },
        touchHints: {
            padding: 12,
            backgroundColor: colors.backgroundSecondary,
            borderTopWidth: 1,
            borderTopColor: colors.border,
        },
        hintText: {
            fontSize: 12,
            color: colors.textMuted,
            textAlign: 'center',
        },
    });

export default React.memo(QuestFullMap);
