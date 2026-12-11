// components/belkraj/BelkrajWidget.tsx
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    canRenderBelkrajWidget,
    parseBelkrajCoord,
    resolveBelkrajCountryCode,
} from './belkrajAvailability';
import { BELKRAJ_WIDGET_SURFACE } from './belkrajWidgetSurface';
import { BELKRAJ_ORIGIN, buildBelkrajWidgetUrl } from './belkrajWidgetUrl';
import { useResponsiveWidth } from '@/hooks/useResponsive';
import { translate as i18nT } from '@/i18n'


interface TravelAddress {
    id: number;
    address: string;
    coord?: string;
    lat?: number;
    lng?: number;
}

type Props = {
    points: TravelAddress[];
    countryCode?: string;
    collapsedHeight?: number; // высота по умолчанию
    expandedHeight?: number;  // высота при развороте
    className?: string;
    allowScroll?: boolean;
    cardsCount?: number; // количество карточек для отображения
    renderStatus?: (status: 'pending' | 'unavailable') => React.ReactNode;
};

const MIN_WIDGET_HEIGHT = 320;
const WIDGET_READY_TIMEOUT_MS = 15_000;
type WidgetStatus = 'pending' | 'ready' | 'unavailable';

// width приходит из useResponsiveWidth (hydration-safe): на сервере и до конца
// гидрации он 0 → возвращаем стабильный fallback 980, совпадающий с SSR-HTML.
// После гидрации width становится реальным и высота пересчитывается.
const getEstimatedWidgetHeight = (cardsCount: number, width: number) => {
    if (!width || width <= 0) {
        return 980;
    }

    const columns = width <= 470 ? 1 : width <= 700 ? 2 : 3;
    const visibleCards = width > 470 && width <= 700
        ? cardsCount - Math.floor(cardsCount / 3)
        : cardsCount;
    const rows = Math.max(1, Math.ceil(visibleCards / columns));
    const rowHeight = width <= 470 ? 168 : 420;
    const rowGap = width <= 470 ? 12 : 24;
    const topBlockHeight = 88;
    const bottomActionHeight = 88;

    return Math.max(
        MIN_WIDGET_HEIGHT,
        topBlockHeight + (rows * rowHeight) + (Math.max(0, rows - 1) * rowGap) + bottomActionHeight,
    );
};

function BelkrajWidget({ points, countryCode, cardsCount = 6, ...frameProps }: Props) {
    const reactId = useId();
    const widgetId = `metravel-${reactId.replace(/[:]/g, '')}`;
    if (!canRenderBelkrajWidget(points, countryCode)) return null;
    const coord = parseBelkrajCoord(points?.[0]);
    if (!coord) return null;
    const iframeSrc = buildBelkrajWidgetUrl({
        coord,
        countryCode: resolveBelkrajCountryCode(points, countryCode),
        cardsCount,
        widgetId,
    });
    return <BelkrajWidgetFrame key={iframeSrc} {...frameProps} cardsCount={cardsCount} iframeSrc={iframeSrc} widgetId={widgetId} />;
}

type FrameProps = Omit<Props, 'points' | 'countryCode' | 'cardsCount'> & {
    cardsCount: number;
    iframeSrc: string;
    widgetId: string;
};

function BelkrajWidgetFrame({
    collapsedHeight,
    className,
    allowScroll = false,
    cardsCount,
    renderStatus,
    iframeSrc,
    widgetId,
}: FrameProps) {
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const resizeSyncTimeoutsRef = useRef<number[]>([]);
    // Defer the third-party iframe until the slot approaches the viewport.
    const [shouldLoad, setShouldLoad] = useState(false);
    const [status, setStatus] = useState<WidgetStatus>('pending');
    const usePreview = renderStatus != null;
    const previewReady = usePreview && status === 'ready';
    const showStatus = usePreview && status !== 'ready';

    const responsiveWidth = useResponsiveWidth();
    const calculatedHeight = useMemo(
        () => getEstimatedWidgetHeight(cardsCount, responsiveWidth),
        [cardsCount, responsiveWidth],
    );
    const finalCollapsedHeight = collapsedHeight ?? calculatedHeight;
    const [measuredHeight, setMeasuredHeight] = useState(finalCollapsedHeight);
    const finalHeight = allowScroll ? Math.max(finalCollapsedHeight, measuredHeight) : measuredHeight;

    useEffect(() => {
        setMeasuredHeight(finalCollapsedHeight);
    }, [finalCollapsedHeight]);

    useEffect(() => {
        if (typeof window === 'undefined' || shouldLoad) return undefined;
        const node = containerRef.current;
        if (!node) return undefined;
        if (typeof IntersectionObserver === 'undefined') {
            setShouldLoad(true);
            return undefined;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setShouldLoad(true);
                    observer.disconnect();
                }
            },
            { rootMargin: '300px' },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [shouldLoad]);

    const syncHeight = useCallback(() => {
        iframeRef.current?.contentWindow?.postMessage(
            { service: 'tripvenue', widgetId, event: 'getHeight' },
            BELKRAJ_ORIGIN,
        );
    }, [widgetId]);

    useEffect(() => {
        if (!shouldLoad) return undefined;

        let timedOut = false;
        // A cross-origin load event also fires for HTTP errors. Only the current
        // frame's height handshake demonstrates that the partner script is alive.
        const deadline = usePreview ? window.setTimeout(() => {
            timedOut = true;
            setStatus('unavailable');
        }, WIDGET_READY_TIMEOUT_MS) : undefined;

        const handleMessage = (event: MessageEvent) => {
            if (timedOut || event.origin !== BELKRAJ_ORIGIN || event.source !== iframeRef.current?.contentWindow) return;

            const data = event.data;
            if (data?.service !== 'tripvenue' || data.widgetId !== widgetId || data.event !== 'setHeight') return;

            const nextHeight = Number(data.payload?.height);
            if (!Number.isFinite(nextHeight) || nextHeight <= 0) return;

            if (usePreview) {
                window.clearTimeout(deadline);
                setStatus('ready');
            }
            setMeasuredHeight(Math.max(MIN_WIDGET_HEIGHT, Math.ceil(nextHeight)));
        };

        window.addEventListener('message', handleMessage);
        window.addEventListener('resize', syncHeight);

        return () => {
            window.clearTimeout(deadline);
            window.removeEventListener('message', handleMessage);
            window.removeEventListener('resize', syncHeight);
            resizeSyncTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
            resizeSyncTimeoutsRef.current = [];
        };
    }, [usePreview, shouldLoad, syncHeight, widgetId]);

    const handleIframeLoad = () => {
        resizeSyncTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
        syncHeight();
        resizeSyncTimeoutsRef.current = [250, 750].map((delay) => window.setTimeout(syncHeight, delay));
    };

    return (
        <div
            ref={containerRef}
            className={className ?? 'belkraj-slot'}
            role={previewReady ? 'region' : undefined}
            aria-label={previewReady ? i18nT('shared:components.belkraj.BelkrajWidget.nativeLinkTitle') : undefined}
            tabIndex={previewReady ? 0 : undefined}
            style={usePreview ? {
                // The article owns this viewport. The full-height iframe scrolls
                // inside it without changing where the rest of the article starts.
                height: '100%',
                position: 'relative',
                outlineOffset: -2,
                overflowX: 'hidden',
                overflowY: previewReady ? 'auto' : 'hidden',
                ...(previewReady ? { background: BELKRAJ_WIDGET_SURFACE, colorScheme: 'light' } : null),
            } : {
                borderRadius: 12,
                overflow: allowScroll ? 'auto' : 'hidden',
                overflowX: 'hidden',
                overflowY: allowScroll ? 'auto' : 'hidden',
                border: '1px solid var(--color-border)',
                // Не `var(--color-surface)`: в тёмной теме он тёмный, а iframe
                // партнёра прозрачный и светлый — см. `belkrajWidgetSurface.ts`.
                background: BELKRAJ_WIDGET_SURFACE,
                // Одного `background` мало: `app/+html.tsx` ставит на <html>
                // `color-scheme: dark`, свойство наследуется до этого слота, и под
                // кросс-доменным iframe подложку рисует уже UA, поверх нашего фона
                // (тот же механизм разобран в GoogleSignInButton.web.tsx). Пиним
                // светлую схему на слоте — она наследуется в iframe и заодно
                // держит светлыми UA-скроллбары над светлой страницей партнёра.
                colorScheme: 'light',
                boxShadow: 'var(--shadow-light, 0 1px 4px rgba(0,0,0,0.06))',
                ...(allowScroll ? {
                    height: finalHeight,
                    maxHeight: finalHeight,
                    WebkitOverflowScrolling: 'touch',
                } : { height: finalHeight }),
            }}
        >
            {showStatus && renderStatus?.(status)}
            {shouldLoad && status !== 'unavailable' ? (
                <iframe
                    ref={iframeRef}
                    src={iframeSrc}
                    title={i18nT('shared:components.belkraj.BelkrajWidget.belkraj_partner_offers_b193ce0d')}
                    width="100%"
                    height={finalHeight}
                    loading="lazy"
                    scrolling={allowScroll ? 'yes' : 'no'}
                    frameBorder={0}
                    aria-hidden={showStatus || undefined}
                    tabIndex={showStatus ? -1 : undefined}
                    onLoad={handleIframeLoad}
                    style={{
                        width: '100%',
                        height: `${finalHeight}px`,
                        display: 'block',
                        border: 'none',
                        pointerEvents: 'auto',
                        ...(allowScroll ? { touchAction: 'pan-y' as const } : null),
                        ...(showStatus ? { position: 'absolute', top: 0, left: 0, visibility: 'hidden' } : null),
                    }}
                />
            ) : null}
        </div>
    );
}

export default React.memo(BelkrajWidget);
