// components/quests/QuestFullMap.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    View,
    Platform,
    Text,
    TouchableOpacity,
    Modal,
    useWindowDimensions,
    type StyleProp,
    type ViewInstance,
    type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useProgressiveLoad } from '@/hooks/useProgressiveLoading';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { webAccessibilityProps } from '@/utils/webProps';
import {
    isShareAvailable,
    resolveCacheDirectory,
    shareAsync,
    writeAsStringAsync,
} from '@/utils/fileTransfer';
import { DESIGN_COLORS } from '@/constants/designSystem';
import { buildQuestOfflineMapGeoJSON, buildQuestOfflineMapGpx } from './questOfflineMapExport';
import { buildQuestRouteGeometry, closeQuestRouteLoop, type QuestRouteMode } from './questRouteGeometry';
import { questPointsMapStatus, type QuestMapRouteMode } from './questMapPresentation';
import { hasRoutedQuestTrack, useQuestRouteGeometry, type QuestRouteGeometryState } from './useQuestRouteGeometry';
import {
    ACTIVE_QUEST_MARKER_Z_INDEX_OFFSET,
    formatQuestMapPointTitle,
    groupQuestStepPoints,
    normalizeQuestStepPoints,
    type QuestStepPoint,
} from './questMapPoints';
import { openQuestMap, type QuestMapApp } from './questWizardHelpers';
import {
    getNavigationActionVisual,
    NAVIGATION_ACTION_LABELS,
} from '@/components/navigation/navigationActionMeta';
import QuestEditorialText from './QuestEditorialText';
import { createQuestFullMapStyles, QUEST_MAP_POPUP_OPTIONS, questMapToolbarPaddingY } from './questFullMapStyles';
import { MapCanvas, type MapCanvasEngine } from '@/components/MapPage/Map/MapCanvas';
import { EmbeddedLeafletZoomLabelsInContext } from '@/components/MapPage/Map/EmbeddedLeafletZoomLabels';
import { translate as i18nT } from '@/i18n'
import { formatDistanceMeters, ROUTE_DISTANCE_FORMAT } from '@/utils/distanceCalculator'
import { showToast } from '@/utils/toast'


const QUEST_NAV_PROVIDERS: Array<{ app: QuestMapApp; kind: 'google' | 'organic' | 'waze' | 'yandex' | 'osm' }> = [
    { app: 'google', kind: 'google' },
    { app: 'organic', kind: 'organic' },
    { app: 'waze', kind: 'waze' },
    { app: 'yandex', kind: 'yandex' },
    { app: 'osm', kind: 'osm' },
];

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

// n теперь может быть числом или строкой "1,2"
function numberIcon(L: any, n: number | string, accessibleName: string, colors: ThemedColors, active = false) {
    const palette = DESIGN_COLORS.questMap;
    const bg = active ? palette.route : palette.point;
    const stroke = active ? palette.route : palette.pointBorder;
    const textColor = active ? palette.point : palette.pointText;
    const shadow = colors.boxShadows.medium ?? colors.boxShadows.light ?? '0 8px 18px rgba(0,0,0,.22)';
    const size = active ? 40 : 34;
    const fontSize = active ? 14 : 13;
    const ring = active
        ? `<div style="position:absolute;inset:-7px;border-radius:9999px;border:2px solid ${palette.route};opacity:0.45;animation:qpulse 1.8s ease-in-out infinite"></div>`
        : '';
    const html = `
    <div style="position:relative;width:${size}px;height:${size}px">
      ${ring}
      <div style="
        width:${size}px;height:${size}px;border-radius:9999px;box-sizing:border-box;
        background:${bg};border:2px solid ${stroke};outline:3px solid ${palette.point};
        color:${textColor};display:flex;align-items:center;justify-content:center;
        box-shadow:${shadow};position:relative;z-index:1;
        font-weight:800;font-size:${fontSize}px;line-height:1;padding:0 4px;
      ">${String(n)}</div>
    </div>`;
    const half = size / 2;
    const icon = L.divIcon({ className: 'qmark', html, iconSize: [size, size], iconAnchor: [half, half] });
    const createIcon = icon.createIcon.bind(icon);
    icon.createIcon = (oldIcon?: HTMLElement) => {
        const element = createIcon(oldIcon);
        // Leaflet adds the button role to this same outer node. Apply the name
        // every time the icon is created (including active-marker replacements).
        element.setAttribute('aria-label', accessibleName);
        return element;
    };
    return icon;
}

function downloadText(filename: string, text: string, type = 'text/plain') {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

// На web RN-Web ScrollView-предок может иметь transform → position:fixed
// привязывается к нему, а не к вьюпорту, и кнопка закрытия уезжает за экран.
// Портал в document.body выносит оверлей из трансформированного контекста.
function renderFullscreenOverlay(node: React.ReactNode): React.ReactNode {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
        return createPortal(node, document.body);
    }
    return node;
}

// Keep the observer in this existing async entry: importing the eager wrapper
// must not add quest routes to the shared visibility hook's synchronous owners.
export function QuestMapVisibilityGate({ containerRef, enabled, onActivate }: {
    containerRef: React.RefObject<unknown>;
    enabled: boolean;
    onActivate: () => void;
}) {
    const { shouldLoad, setElementRef } = useProgressiveLoad({
        priority: 'low', rootMargin: '200px', disableFallbackOnWeb: true, enabled,
    });
    useEffect(() => { setElementRef(containerRef.current); }, [containerRef, setElementRef]);
    useEffect(() => { if (enabled && shouldLoad) onActivate(); }, [enabled, onActivate, shouldLoad]);
    return null;
}

function QuestMapExportLayer({ visible, onClose, children }: {
    visible: boolean;
    onClose: () => void;
    children: React.ReactNode;
}) {
    // The web sheet has a single focus owner. RN Web Modal would run a
    // second focus restoration at the end of its exit animation.
    if (Platform.OS === 'web') return visible ? renderFullscreenOverlay(children) : null;
    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            {children}
        </Modal>
    );
}

type MapFocusHost = ViewInstance & HTMLElement;

function QuestMapExportFocusBoundary({ children, enabled, returnFocus, style }: {
    children: React.ReactNode;
    enabled: boolean;
    returnFocus: React.RefObject<MapFocusHost | null>;
    style: StyleProp<ViewStyle>;
}) {
    const panelRef = useRef<MapFocusHost | null>(null);
    // Reuse a control already focused in this sheet rather than resetting it
    // on the next frame. Focus outside still falls back to the first option.
    const initialFocus = useMemo(() => ({
        get current(): HTMLElement | null {
            const panel = panelRef.current;
            const active = panel?.ownerDocument.activeElement as HTMLElement | null;
            return active && panel?.contains(active) ? active : null;
        },
    }), []);
    // This web portal must own Tab above the fullscreen map.
    useFocusTrap(panelRef, { enabled: Platform.OS === 'web' && enabled, initialFocus, returnFocus });
    return (
        <View
            ref={panelRef}
            style={style}
            {...(Platform.OS === 'web' ? webAccessibilityProps({
                role: 'dialog',
                'aria-modal': true,
                'aria-label': i18nT('quests:components.quests.QuestFullMap.eksport_marshruta_365e5842'),
            }) : {})}
        >
            {children}
        </View>
    );
}

const EMPTY_QUEST_ROUTE_TRACK: [number, number][] = [];

function QuestFullMap({
                                         steps,
                                         height = 520,
                                         title = i18nT('quests:components.quests.QuestFullMap.karta_kvesta_8aa1d381'),
                                         activeStepIndex,
                                         allowFullscreen = true,
                                         onClose,
                                         // eslint-disable-next-line @typescript-eslint/no-unused-vars
                                         interactive = true,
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
    /** Кольцевой квест (тег `loop`): маршрут замыкается сегментом «финиш → старт». */
    closeLoop?: boolean;
    routeMode?: QuestMapRouteMode;
    sharedRoute?: QuestRouteGeometryState;
    /** [lng, lat] of a verified walking tail. Empty means markers only. */
    walkTailTrack?: readonly [number, number][] | null;
    walkTailMeters?: number | null;
}) {
    const [engine, setEngine] = useState<MapCanvasEngine | null>(null);
    const [exportMenuVisible, setExportMenuVisible] = useState(false);
    const [fullscreenVisible, setFullscreenVisible] = useState(false);
    const fullscreenDialogRef = useRef<MapFocusHost | null>(null);
    const fullscreenTriggerRef = useRef<MapFocusHost | null>(null);
    const exportTriggerRef = useRef<MapFocusHost | null>(null);
    const closeFullscreen = useCallback(() => setFullscreenVisible(false), []);
    useFocusTrap(fullscreenDialogRef, {
        enabled: Platform.OS === 'web' && fullscreenVisible,
        focusContainerWhenEmpty: true,
        returnFocus: fullscreenTriggerRef,
        onEscape: closeFullscreen,
    });
    const insets = useSafeAreaInsets();
    const { height: viewportHeight } = useWindowDimensions();
    const colors = useThemedColors();
    // Та же граница телефона, что у мастера (`useQuestWizardResponsiveModel`):
    // карта монтируется лениво, уже после гидратации.
    const { isMobile } = useResponsive({ clientOnly: true });
    const styles = useMemo(() => createQuestFullMapStyles(colors, isMobile), [colors, isMobile]);
    const fullscreenMapHeight = Math.max(360, Math.round(viewportHeight - insets.top));
    const bounds = useMemo(() => {
        if (!steps?.length) return undefined;
        const coords = normalizeQuestStepPoints(steps)
            .map(p => [p.lat, p.lng] as [number, number]);
        return coords.length ? coords : undefined;
    }, [steps]);
    useEffect(() => {
        if (Platform.OS !== 'web') return;
        if (!document.getElementById('qpulse-style')) {
            const style = document.createElement('style');
            style.id = 'qpulse-style';
            style.textContent = '@keyframes qpulse{0%,100%{transform:scale(1);opacity:.4}50%{transform:scale(1.3);opacity:.15}}';
            document.head.appendChild(style);
        }
    }, []);

    useEffect(() => {
        if (Platform.OS !== 'web' || !exportMenuVisible) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            // The export sheet may be inside the fullscreen map, whose
            // focus trap must not also close it on this keypress.
            event.stopPropagation();
            setExportMenuVisible(false);
        };
        document.addEventListener('keydown', onKey, true);
        return () => document.removeEventListener('keydown', onKey, true);
    }, [exportMenuVisible]);

    useEffect(() => {
        if (Platform.OS !== 'web') return;

        let cancelled = false;
        (async () => {
            try {
                // loadLeafletRuntime сам дожидается leaflet.css (#2324): раньше здесь
                // ждали синхронный boolean, и карта монтировалась до применения CSS.
                const { loadLeafletRuntime } = await import('@/utils/loadLeafletRuntime');
                const { L, RL } = await loadLeafletRuntime();
                if (cancelled) return;
                setEngine({ L, RL });
            } catch (error) {
                console.error('Error loading map modules:', error);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const points = useMemo(
        () => normalizeQuestStepPoints(steps),
        [steps]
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
    const routeLineKind = pointsOnly ? 'walk' : routeIsRouted ? 'routed' : 'fallback';
    const routeLineTrack = useMemo((): readonly [number, number][] => {
        if (pointsOnly) {
            return walkTailTrack && walkTailTrack.length >= 2 ? walkTailTrack : EMPTY_QUEST_ROUTE_TRACK;
        }
        if (routeGeometry.track.length >= 2) return routeGeometry.track;
        return points.map((point) => [point.lng, point.lat]);
    }, [points, pointsOnly, routeGeometry.track, walkTailTrack]);
    const routeLinePositions = useMemo(
        () => routeLineTrack.map(([lng, lat]) => [lat, lng] as [number, number]),
        [routeLineTrack]
    );

    // Стабильный ключ для зависимостей эффектов: меняется только при реальном
    // изменении набора/границ точек, а не при смене ссылки массива steps.
    const pointsKey = useMemo(() => {
        if (points.length === 0) return '';
        const first = points[0];
        const last = points[points.length - 1];
        return `${points.length}:${first.lat},${first.lng}:${last.lat},${last.lng}`;
    }, [points]);

    // Группировка совпадающих координат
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

    // Mobile-specific export functions
    const shareAsPNG = async () => {
        try {
            if (Platform.OS === 'web') {
                await exportPNG();
                return;
            }

            void showToast({
                type: 'info',
                text1: i18nT('quests:components.quests.QuestFullMap.eksport_a573001b'),
                text2: i18nT('quests:components.quests.QuestFullMap.funktsiya_eksporta_png_na_mobilnyh_ustroystv_38234d18'),
                position: 'bottom',
            });
        } catch {
            void showToast({
                type: 'error',
                text1: i18nT('quests:components.quests.QuestFullMap.eksport_a573001b'),
                text2: i18nT('quests:components.quests.QuestFullMap.pngRetry'),
                position: 'bottom',
            });
        }
    };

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
                if (Platform.OS === 'web') {
                    downloadText(gpxFile.filename, gpxFile.content, gpxFile.mimeType);
                    return;
                }
                const cacheDir = resolveCacheDirectory(false);
                const fileUri = `${cacheDir}${gpxFile.filename}`;
                await writeAsStringAsync(fileUri, gpxFile.content);
                if (await isShareAvailable()) {
                    await shareAsync(fileUri, {
                        mimeType: gpxFile.mimeType,
                        dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                    });
                }
                return;
            }
            const routedTrack = await resolveRoutedTrackForExport();
            if (!routedTrack) {
                void showToast({
                    type: 'error',
                    text1: i18nT('quests:components.quests.QuestFullMap.eksport_gpx_5b594fb6'),
                    text2: routeMode === 'bike'
                        ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeBuildFailed')
                        : i18nT('quests:components.quests.QuestFullMap.ne_udalos_postroit_realnyy_peshiy_marshrut_s_01a5921d'),
                    position: 'bottom',
                });
                return;
            }

            if (Platform.OS === 'web') {
                exportGPX(routedTrack);
                return;
            }

            const gpxFile = buildQuestOfflineMapGpx({ title, steps: points, routeTrack: routedTrack, routeSource: 'routed', routeMode: geometryMode });
            const cacheDir = resolveCacheDirectory(false);
            const fileUri = `${cacheDir}${gpxFile.filename}`;

            await writeAsStringAsync(fileUri, gpxFile.content);

            if (await isShareAvailable()) {
                await shareAsync(fileUri, {
                    mimeType: gpxFile.mimeType,
                    dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                });
            }
        } catch (error) {
            console.error('Error sharing GPX:', error);
        }
    };

    const shareAsGeoJSON = async () => {
        try {
            if (pointsOnly) {
                const geoJsonContent = buildQuestOfflineMapGeoJSON({
                    title,
                    steps: points,
                    routeTrack: walkTailTrack && walkTailTrack.length >= 2 ? [...walkTailTrack] : undefined,
                    routeSource: walkTailTrack && walkTailTrack.length >= 2 ? 'routed' : undefined,
                    pointsOnly: true,
                });
                if (Platform.OS === 'web') {
                    downloadText(`${title.replace(/\s+/g, '_')}.geojson`, geoJsonContent, 'application/geo+json');
                    return;
                }
                const cacheDir = resolveCacheDirectory(false);
                const fileUri = `${cacheDir}${title.replace(/\s+/g, '_')}.geojson`;
                await writeAsStringAsync(fileUri, geoJsonContent);
                if (await isShareAvailable()) {
                    await shareAsync(fileUri, {
                        mimeType: 'application/geo+json',
                        dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                    });
                }
                return;
            }
            const routedTrack = await resolveRoutedTrackForExport();
            if (!routedTrack) {
                void showToast({
                    type: 'error',
                    text1: i18nT('quests:components.quests.QuestFullMap.eksport_geojson_2369b67f'),
                    text2: routeMode === 'bike'
                        ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeBuildFailed')
                        : i18nT('quests:components.quests.QuestFullMap.ne_udalos_postroit_realnyy_peshiy_marshrut_s_433c08de'),
                    position: 'bottom',
                });
                return;
            }

            if (Platform.OS === 'web') {
                exportGeoJSON(routedTrack);
                return;
            }

            const geoJsonContent = buildQuestOfflineMapGeoJSON({ title, steps: points, routeTrack: routedTrack, routeSource: 'routed', routeMode: geometryMode });
            const cacheDir = resolveCacheDirectory(false);
            const fileUri = `${cacheDir}${title.replace(/\s+/g, '_')}.geojson`;

            await writeAsStringAsync(fileUri, geoJsonContent);

            if (await isShareAvailable()) {
                await shareAsync(fileUri, {
                    mimeType: 'application/geo+json',
                    dialogTitle: i18nT('quests:components.quests.QuestFullMap.podelitsya_marshrutom_d39de8d4'),
                });
            }
        } catch (error) {
            console.error('Error sharing GeoJSON:', error);
        }
    };

    const exportPNG = async () => {
        // Use the print-map renderer and its CORS-safe tile proxy; exporting
        // the live Leaflet DOM depends on third-party scripts and tile CORS.
        // Keep the same lazy entry as the printable quest map so Metro does
        // not create a second boundary around the canvas renderer.
        const { generateCanvasMapSnapshot } = await import('@/utils/mapImageGenerator');
        const image = await generateCanvasMapSnapshot(
            points.map((point) => ({ lat: point.lat, lng: point.lng, label: formatQuestMapPointTitle(point) ?? point.title })),
            { width: 1200, height: 900, routeLine: routeLinePositions, requireCompleteTiles: true },
        );
        if (!image?.startsWith('data:image/png;base64,')) throw new Error('Quest map PNG unavailable');
        const link = document.createElement('a');
        link.href = image;
        link.download = `${title.replace(/\s+/g, '_')}.png`;
        document.body.appendChild(link);
        try {
            link.click();
        } finally {
            link.remove();
        }
    };

    const exportGPX = (routedTrack: [number, number][]) => {
        const file = buildQuestOfflineMapGpx({ title, steps: points, routeTrack: routedTrack, routeSource: 'routed', routeMode: geometryMode });
        downloadText(file.filename, file.content, file.mimeType);
    };
    const exportGeoJSON = (routedTrack: [number, number][]) =>
        downloadText(
            `${title.replace(/\s+/g, '_')}.geojson`,
            buildQuestOfflineMapGeoJSON({ title, steps: points, routeTrack: routedTrack, routeSource: 'routed', routeMode: geometryMode }),
            'application/geo+json'
        );

    if (!engine || points.length === 0) {
        return (
            <View style={[styles.wrap, { height }]}>
                <Text style={styles.loadingText}>{i18nT('quests:components.quests.QuestFullMap.zagruzka_karty_a7d37b43')}</Text>
            </View>
        );
    }

    const { L, RL } = engine;
    const { Marker, Polyline, Popup, FeatureGroup, useMap } = RL;

    // Безопасное подгоняние границ
    const FitBounds: React.FC<{ fitKey: string }> = ({ fitKey }) => {
        const map = useMap();

        useEffect(() => {
            if (!map) return;

            const fit = () => {
                try {
                    const container: HTMLElement | undefined = map.getContainer?.();
                    if (!container || !container.isConnected) return;

                    const { clientWidth, clientHeight } = container;
                    if (!clientWidth || !clientHeight) return;

                    // Фильтруем точки с валидными координатами
                    const validPoints = points.filter(p =>
                        Number.isFinite(p.lat) &&
                        Number.isFinite(p.lng) &&
                        p.lat >= -90 && p.lat <= 90 &&
                        p.lng >= -180 && p.lng <= 180
                    );

                    if (validPoints.length === 0) return;

                    const nextBounds = L.latLngBounds(validPoints.map(p => [p.lat, p.lng] as [number, number])).pad(0.15);
                    if (!nextBounds.isValid()) return;

                    const current = map.getBounds?.();
                    const already = current && current.contains(nextBounds) && nextBounds.contains(current);

                    if (!already) {
                        map.fitBounds(nextBounds, { animate: false });
                    }

                    requestAnimationFrame(() => {
                        try {
                            const c = map.getContainer?.();
                            if (c && c.isConnected) map.invalidateSize();
                        } catch { /* pane not ready */ }
                    });
                } catch { /* map not ready */ }
            };

            // Задержка, чтобы Leaflet успел инициализировать mapPane
            const timer = setTimeout(() => {
                map.whenReady(fit);
            }, 100);

            return () => clearTimeout(timer);
        }, [map, fitKey]);

        return null;
    };

    // Автоцентрирование на активный шаг при смене
    const PanToActive: React.FC<{ index?: number }> = ({ index }) => {
        const map = useMap();
        const prevIndex = useRef<number | undefined>(undefined);

        useEffect(() => {
            if (index == null || !map) {
                prevIndex.current = index ?? undefined;
                return;
            }
            if (index === prevIndex.current) {
                return;
            }
            prevIndex.current = index;

            const pt = points[index];
            if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return;

            try {
                map.panTo([pt.lat, pt.lng], { animate: true, duration: 0.4 });
            } catch { /* map not ready */ }
        }, [index, map]);

        return null;
    };

    return (
        <View style={[styles.wrap, { height }]}>
            {/* Mobile-friendly toolbar */}
            <View
                style={[styles.toolbar, { paddingTop: insets.top + questMapToolbarPaddingY(isMobile) }]}
                testID={onClose ? 'quest-fullscreen-toolbar' : 'quest-map-toolbar'}
            >
                <QuestEditorialText style={styles.toolbarTitle} numberOfLines={1}>
                    {title}
                </QuestEditorialText>

                <View style={styles.toolbarActions}>
                    {allowFullscreen && (
                        <TouchableOpacity
                            style={styles.mobileMenuButton}
                            ref={fullscreenTriggerRef}
                            onPress={() => setFullscreenVisible(true)}
                            accessibilityRole="button"
                            accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.otkryt_kartu_kvesta_na_ves_ekran_50d6d221')}
                        >
                            <View style={styles.mobileMenuButtonSurface}>
                                <Feather name="maximize-2" size={isMobile ? 18 : 16} color={colors.textOnPrimary} />
                            </View>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        style={styles.mobileMenuButton}
                        ref={exportTriggerRef}
                        onPress={() => setExportMenuVisible(true)}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.skachat_marshrut_png_gpx_geojson_79e8c69f')}
                    >
                        <View style={styles.mobileMenuButtonSurface}>
                            <Feather name="download" size={isMobile ? 18 : 16} color={colors.textOnPrimary} />
                        </View>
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

            <View
                style={styles.routeStatus}
                testID="quest-map-route-status"
                accessibilityLabel={routeStatusText}
            >
                <Feather
                    name={pointsOnly ? 'map-pin' : routeGeometry.status === 'loading' ? 'loader' : routeIsRouted ? 'navigation' : 'alert-triangle'}
                    size={14}
                    color={pointsOnly || routeIsRouted ? DESIGN_COLORS.questMap.route : routeGeometry.status === 'loading' ? colors.textMuted : colors.warningDark}
                />
                <Text style={styles.routeStatusText} numberOfLines={2}>
                    {routeStatusText}
                </Text>
            </View>

            {fullscreenVisible
                ? renderFullscreenOverlay(
                      <View
                          ref={fullscreenDialogRef}
                          style={styles.fullscreenOverlay}
                          pointerEvents="auto"
                          {...webAccessibilityProps({ role: 'dialog', tabIndex: -1, 'aria-modal': true, 'aria-label': title })}
                      >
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
                          />
                      </View>
                  )
                : null}

            <QuestMapExportLayer visible={exportMenuVisible} onClose={() => setExportMenuVisible(false)}>
                <TouchableOpacity
                    style={[styles.modalOverlay, Platform.OS === 'web' && styles.webExportOverlay]}
                    testID="quest-map-export-backdrop"
                    activeOpacity={1}
                    onPress={() => setExportMenuVisible(false)}
                    accessible={false}
                >
                    <QuestMapExportFocusBoundary
                        style={[styles.modalContent, { bottom: insets.bottom }]}
                        enabled={exportMenuVisible}
                        returnFocus={exportTriggerRef}
                    >
                        <Text style={styles.modalTitle}>{i18nT('quests:components.quests.QuestFullMap.eksport_marshruta_365e5842')}</Text>

                        <TouchableOpacity
                            style={styles.modalOption}
                            accessibilityRole="button"
                            onPress={() => {
                                setExportMenuVisible(false);
                                shareAsPNG();
                            }}
                        >
                            <Text style={styles.modalOptionText}>{i18nT('quests:components.quests.QuestFullMap.sohranit_kak_png_923a1779')}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.modalOption}
                            accessibilityRole="button"
                            onPress={() => {
                                setExportMenuVisible(false);
                                shareAsGPX();
                            }}
                        >
                            <Text style={styles.modalOptionText}>{i18nT('quests:components.quests.QuestFullMap.podelitsya_gpx_781eaf8e')}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.modalOption}
                            accessibilityRole="button"
                            onPress={() => {
                                setExportMenuVisible(false);
                                shareAsGeoJSON();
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
                    </QuestMapExportFocusBoundary>
                </TouchableOpacity>
            </QuestMapExportLayer>

            <View style={styles.mapBox}
                {...(Platform.OS === 'web' ? { dataSet: { questMap: 'true' } } : {})}
            >
                <MapCanvas
                    engine={engine}
                    bounds={bounds}
                    mapStyle={{
                        ...styles.map as React.CSSProperties,
                        ...{ '--metravel-map-background': DESIGN_COLORS.questMap.point },
                    }}
                    scrollWheelZoom={false}
                    zoomControl={Platform.OS === 'web'}
                    dragging={Platform.OS === 'web'}
                    touchZoom={true}
                    doubleClickZoom={false}
                >
                    {() => (<>
                    <EmbeddedLeafletZoomLabelsInContext useMap={useMap} />
                    <FitBounds fitKey={pointsKey} />
                    <PanToActive index={activeStepIndex} />

                    {routeLinePositions.length >= 2 && (
                        <>
                            <Polyline
                                positions={routeLinePositions}
                                pathOptions={{
                                    color: DESIGN_COLORS.questMap.halo,
                                    weight: routeLineKind === 'routed' ? 9 : 7,
                                    opacity: 0.92,
                                    lineCap: 'round',
                                    lineJoin: 'round',
                                } as any}
                            />
                            <Polyline
                                positions={routeLinePositions}
                                pathOptions={{
                                    color: routeLineKind === 'fallback' ? colors.warningDark : DESIGN_COLORS.questMap.route,
                                    weight: routeLineKind === 'routed' ? 5 : 4,
                                    opacity: routeLineKind === 'fallback' ? 0.78 : 0.96,
                                    dashArray: routeLineKind === 'fallback' ? '8 10' : undefined,
                                    lineCap: 'round',
                                    lineJoin: 'round',
                                } as any}
                            />
                        </>
                    )}

                    {/* Маркеры по сгруппированным координатам */}
                    <FeatureGroup>
                        {groupedPoints.map((gp, idx) => (
                            <Marker
                                key={`${gp.lat}-${gp.lng}-${idx}`}
                                position={[gp.lat, gp.lng]}
                                zIndexOffset={
                                    activeStepIndex != null && gp.indexes.includes(activeStepIndex + 1)
                                        ? ACTIVE_QUEST_MARKER_Z_INDEX_OFFSET
                                        : gp.zIndexOffset
                                }
                                icon={numberIcon(
                                    L,
                                    gp.indexes.join(','),
                                    gp.indexes.map((number, index) => `${number}. ${gp.titles[index]}`).join('; '),
                                    colors,
                                    activeStepIndex != null && gp.indexes.includes(activeStepIndex + 1),
                                )}
                            >
                                <Popup {...QUEST_MAP_POPUP_OPTIONS}>
                                    <View style={{ minWidth: 200 }}>
                                        <Text style={styles.popupTitle}>
                                            {gp.indexes.join(', ')}.
                                        </Text>
                                        <Text style={styles.popupCoords}>
                                            {gp.lat.toFixed(6)}, {gp.lng.toFixed(6)}
                                        </Text>
                                        <QuestEditorialText style={[styles.popupCoords, { marginTop: 6 }]}>
                                            {gp.titles.join(', ')}
                                        </QuestEditorialText>
                                        <Text style={styles.popupNavLabel}>{i18nT('quests:components.quests.QuestFullMap.dovesti_menya_cbcbe1c8')}</Text>
                                        <View style={styles.popupNavGrid}>
                                            {QUEST_NAV_PROVIDERS.map(provider => {
                                                const visual = getNavigationActionVisual(provider.kind, colors);
                                                const label = provider.app === 'yandex'
                                                    ? i18nT('quests:components.quests.QuestFullMap.yandeks_c620dc06')
                                                    : NAVIGATION_ACTION_LABELS[provider.kind];
                                                return (
                                                    <TouchableOpacity
                                                        key={provider.app}
                                                        style={styles.popupNavChip}
                                                        onPress={() => {
                                                            void openQuestMap(
                                                                { lat: gp.lat, lng: gp.lng, title: gp.titles[0] },
                                                                provider.app,
                                                            );
                                                        }}
                                                        accessibilityRole="button"
                                                        accessibilityLabel={i18nT('quests:components.quests.QuestFullMap.otkryt_tochku_v_value1_067707f1', { value1: NAVIGATION_ACTION_LABELS[provider.kind] })}
                                                    >
                                                        <View style={[styles.popupNavIcon, { backgroundColor: visual.tintBg }]}>
                                                            <Feather name={visual.icon} size={13} color={visual.iconColor} />
                                                        </View>
                                                        <Text style={styles.popupNavChipText} numberOfLines={1}>
                                                            {label}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>
                                    </View>
                                </Popup>
                            </Marker>
                        ))}
                    </FeatureGroup>
                    </>)}
                </MapCanvas>
            </View>

            {/* Mobile touch hints */}
            {Platform.OS !== 'web' && (
                <View style={styles.touchHints}>
                    <Text style={styles.hintText}>{i18nT('quests:components.quests.QuestFullMap.dvumya_paltsami_dlya_masshtabirovaniya_2e3cc5a3')}</Text>
                </View>
            )}
        </View>
    );
}


export default React.memo(QuestFullMap);
