import { Platform } from 'react-native';
import { readConsent } from '@/utils/consent';
import { isWebAutomation } from '@/utils/isWebAutomation';
import { ANALYTICS_INTENT_EVENT, type AnalyticsIntent } from '@/utils/analyticsIntent';
import { getAnalyticsTrafficType } from '@/utils/analyticsContext';
import {
    INTERNAL_TRAFFIC_GA_APPLIED_FLAG,
    INTERNAL_TRAFFIC_METRIKA_APPLIED_FLAG,
    INTERNAL_TRAFFIC_PARAM,
} from '@/utils/internalTraffic';

let hasWarnedMissingConfig = false;
const WEB_ANALYTICS_QUEUE_KEY = '__metravelAnalyticsEventQueue';
const WEB_ANALYTICS_LISTENER_KEY = '__metravelAnalyticsQueueListenerAttached';

const MAX_YANDEX_GOAL_NAME_LENGTH = 64;

const toYandexGoalName = (eventName: string) =>
    String(eventName || '')
        .trim()
        .replace(/[^A-Za-z0-9_]/g, '_')
        .slice(0, MAX_YANDEX_GOAL_NAME_LENGTH);

type WebAnalyticsProvider = 'ga' | 'metrika';

const WEB_ANALYTICS_PROVIDERS: readonly WebAnalyticsProvider[] = ['ga', 'metrika'];

// Product surface and our own pseudonymous IDs must never override GA's
// acquisition/session fields. Keep the original contract for Metrika and intent
// observers; translate only at the GA provider boundary (#2659).
const toGaEventParams = (params: Record<string, unknown>): Record<string, unknown> => {
    const { source, client_id, session_id, ...rest } = params;
    return {
        ...(source !== undefined ? { ui_source: source } : {}),
        ...(client_id !== undefined ? { metravel_client_id: client_id } : {}),
        ...(session_id !== undefined ? { metravel_session_id: session_id } : {}),
        ...rest,
    };
};

type WebAnalyticsEvent = {
    eventName: string;
    eventParams: Record<string, unknown>;
    // Providers that still owe this event. GA4 and Metrika become ready at
    // different moments (bootstrapGa() dispatches `metravel:analytics-ready`
    // while tag.js is still loading), so delivery is tracked per provider (#2062).
    providers?: readonly WebAnalyticsProvider[];
};

const isWebAnalyticsAllowed = () => {
    // #2192: события наших приёмочных проб не копятся в очередь и не будят
    // загрузчик счётчиков — тот же признак, что у инлайн-скрипта.
    if (isWebAutomation) return false;
    const consent = readConsent();
    return !!consent?.analytics;
};

const getWebEventQueue = (w: any): WebAnalyticsEvent[] => {
    if (!Array.isArray(w[WEB_ANALYTICS_QUEUE_KEY])) {
        w[WEB_ANALYTICS_QUEUE_KEY] = [];
    }
    return w[WEB_ANALYTICS_QUEUE_KEY];
};

const areWebProvidersSettled = (w: any) => {
    const hasGa = Boolean(w?.__metravelGaId);
    const hasMetrika = Number(w?.__metravelMetrikaId || 0) > 0;
    const gaReady = !hasGa || typeof w?.gtag === 'function';
    const metrikaSettled = !hasMetrika || w?.__metravelMetrikaReady || w?.__metravelMetrikaFailed;
    return gaReady && metrikaSettled;
};

// #3506: пометка внутреннего визита на уровне провайдера. `gtag('set')` кладёт
// `traffic_type` во ВСЕ последующие события GA4, включая автоматические
// (page_view инлайн-скрипта, user_engagement, scroll), а параметр визита
// Метрики размечает весь визит. Инлайн-скрипт делает то же самое до первого
// page_view, если признак известен при загрузке; здесь — когда он появился позже
// (staff вошёл посреди сессии). Флаги окна общие, повтора нет.
const applyInternalTrafficToProviders = (w: any, metrikaId: number, trafficType: string) => {
    const marker = { [INTERNAL_TRAFFIC_PARAM]: trafficType };
    if (typeof w?.gtag === 'function' && !w[INTERNAL_TRAFFIC_GA_APPLIED_FLAG]) {
        try {
            w.gtag('set', marker);
            w[INTERNAL_TRAFFIC_GA_APPLIED_FLAG] = true;
        } catch {
            // Событие ниже всё равно несёт параметр.
        }
    }
    if (
        metrikaId > 0 &&
        typeof w?.ym === 'function' &&
        w.__metravelMetrikaReady &&
        !w[INTERNAL_TRAFFIC_METRIKA_APPLIED_FLAG]
    ) {
        try {
            w.ym(metrikaId, 'params', marker);
            w[INTERNAL_TRAFFIC_METRIKA_APPLIED_FLAG] = true;
        } catch {
            // reachGoal ниже всё равно несёт параметр.
        }
    }
};

let isFlushing = false;

const flushQueuedWebAnalyticsEvents = async (w: any) => {
    if (isFlushing) return;
    const queue = Array.isArray(w?.[WEB_ANALYTICS_QUEUE_KEY]) ? [...w[WEB_ANALYTICS_QUEUE_KEY]] : [];
    if (!queue.length) return;
    w[WEB_ANALYTICS_QUEUE_KEY] = [];

    isFlushing = true;
    try {
        for (const item of queue) {
            await deliverWebAnalyticsEvent(w, item);
        }
    } finally {
        isFlushing = false;
    }
};

const ensureWebAnalyticsQueueListener = (w: any) => {
    if (!w || typeof w.addEventListener !== 'function' || w[WEB_ANALYTICS_LISTENER_KEY]) {
        return;
    }

    w[WEB_ANALYTICS_LISTENER_KEY] = true;
    w.addEventListener('metravel:analytics-ready', () => {
        void flushQueuedWebAnalyticsEvents(w);
    });
};

const deliverWebAnalyticsEvent = async (w: any, event: WebAnalyticsEvent) => {
    if (!isWebAnalyticsAllowed()) {
        return;
    }

    const { eventName } = event;
    const metrikaId = Number(w?.__metravelMetrikaId || 0);
    // Признак считается при доставке, а не при постановке в очередь: событие из
    // очереди уходит уже с пометкой, если staff вошёл, пока счётчики грузились.
    const trafficType = getAnalyticsTrafficType();
    const eventParams = trafficType
        ? { ...event.eventParams, [INTERNAL_TRAFFIC_PARAM]: trafficType }
        : event.eventParams;
    if (trafficType) applyInternalTrafficToProviders(w, metrikaId, trafficType);
    const gtag = w?.gtag;
    const ym = w?.ym;
    const yandexGoalName = toYandexGoalName(eventName);
    const pending: WebAnalyticsProvider[] = [];
    let sentAnyEvent = false;

    for (const provider of event.providers ?? WEB_ANALYTICS_PROVIDERS) {
        if (provider === 'ga') {
            if (typeof gtag === 'function') {
                try {
                    gtag('event', eventName, toGaEventParams(eventParams));
                    sentAnyEvent = true;
                } catch (error) {
                    console.error('GA4 gtag Error:', error);
                }
            } else if (w?.__metravelGaId) {
                pending.push('ga');
            }
            continue;
        }

        if (metrikaId <= 0 || yandexGoalName.length === 0 || w?.__metravelMetrikaFailed) {
            continue;
        }
        if (typeof ym === 'function' && w?.__metravelMetrikaReady) {
            try {
                ym(metrikaId, 'reachGoal', yandexGoalName, eventParams);
                sentAnyEvent = true;
            } catch (error) {
                console.error('Yandex Metrika reachGoal Error:', error);
            }
        } else {
            pending.push('metrika');
        }
    }

    if (!pending.length || !w) {
        return;
    }

    getWebEventQueue(w).push({ eventName, eventParams: event.eventParams, providers: pending });

    if (typeof w.metravelLoadAnalytics === 'function') {
        try {
            w.metravelLoadAnalytics();
        } catch {
            // noop
        }
    }

    if (areWebProvidersSettled(w)) {
        await flushQueuedWebAnalyticsEvents(w);
    }

    // GA bootstraps lazily after consent/idle; missing gtag early is expected in production.
    if (__DEV__ && !sentAnyEvent && !hasWarnedMissingConfig) {
        console.warn('Analytics: web analytics is not available yet – event queued.');
        hasWarnedMissingConfig = true;
    }
};

export const sendAnalyticsEvent = async (
    eventName: string,
    eventParams: Record<string, unknown> = {}
) => {
    // Unit/integration tests should be silent and must never make network calls.
    // Jest sets JEST_WORKER_ID; also keep the NODE_ENV guard for other runners.
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID != null) {
        return;
    }

    // Web: use gtag.js (already injected in app/+html.tsx) instead of Measurement Protocol.
    // Browser-side Measurement Protocol would expose provider credentials.
    if (Platform.OS === 'web') {
        const w = typeof window !== 'undefined' ? (window as any) : undefined;
        // Observe intent exactly once, before consent/bot delivery checks.
        // Queued provider retries never pass through this point again.
        if (typeof w?.dispatchEvent === 'function') {
            try {
                const detail: AnalyticsIntent = { name: eventName, params: { ...eventParams } };
                w.dispatchEvent(new CustomEvent(ANALYTICS_INTENT_EVENT, { detail }));
            } catch {
                // Observation must not change the provider delivery contract.
            }
        }
        ensureWebAnalyticsQueueListener(w);
        await deliverWebAnalyticsEvent(w, { eventName, eventParams });
        return;
    }

    // Native: очередь в наш бэкенд, без стороннего SDK и секретов в бандле (#2841).
    // Динамический импорт: web-сборка берёт пустой appEventTelemetry.web.ts.
    const { recordNativeAnalyticsEvent } = await import('@/utils/appEventTelemetry');
    await recordNativeAnalyticsEvent(eventName, eventParams);
};

export const trackWizardEvent = async (
    eventName: string,
    params: Record<string, unknown> = {}
) => {
    return sendAnalyticsEvent(eventName, params);
};

export const queueAnalyticsEvent = (eventName: string, eventParams: Record<string, unknown> = {}) => {
    if (process.env.NODE_ENV === 'test') {
        try {
            if (typeof sendAnalyticsEvent === 'function') {
                const isEmptyParams = !eventParams || Object.keys(eventParams).length === 0;
                if (isEmptyParams) {
                    sendAnalyticsEvent(eventName);
                } else {
                    sendAnalyticsEvent(eventName, eventParams);
                }
            }
        } catch {
            // noop
        }
        return;
    }

    const run = () => {
        Promise.resolve(import('@/utils/analytics'))
            .then((m) => m.sendAnalyticsEvent(eventName, eventParams))
            .catch(() => {
                // noop
            });
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as any).requestIdleCallback(run, { timeout: 2000 });
        return;
    }

    setTimeout(run, 0);
};
