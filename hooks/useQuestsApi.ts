// hooks/useQuestsApi.ts
// Хуки для работы с квестами через бэкенд API.
// Чистые адаптеры и типы вынесены в utils/questAdapters.ts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiQuestMeta, QuestReview } from '@/api/quests';
import {
    fetchQuestsByCity,
    fetchQuestsPreview,
    fetchQuestProgress,
    fetchQuestReviews,
} from '@/api/quests';
import { queryKeys } from '@/api/queryKeys';
import { writeCachedQuestBundle } from '@/api/questBundleCache';
import { useAuthStore } from '@/stores/authStore';
import { QUESTS_LIST_GC_TIME, QUESTS_LIST_STALE_TIME } from '@/hooks/questsListCachePolicy';
import { questsListQueryOptions } from '@/hooks/questsListQuery';
import { useQuestBundleQuery } from '@/hooks/questBundleQuery';
import { useQuestContentLocale } from '@/hooks/useQuestContentLocale';
import { useHydrationReady } from '@/hooks/useHydrationReady';
import { reconcilePublishedQuestRows } from '@/components/quests/runtime/questPublishedCatalogRows';
import { selectQuestHubMembers } from '@/utils/questLocaleHubs';
import type { QuestDiscoveryLocale } from '@/utils/questDiscovery';
import {
    adaptMeta,
    adaptBundle,
} from '@/utils/questAdapters';
import { selectPopularQuests } from '@/utils/questPopularity';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { getQuestProgressScopeKey, getNoQuestProgressScope, subscribeQuestProgressScope, tryCaptureQuestProgressScope } from '@/utils/questProgressScope';
import { createQuestProgressWriter, emptyQuestWriterView, type QuestWriterView, type PendingQuestProgressData } from '@/utils/questProgressWriterController';
import {
    currentQuestProgressWriteEpoch,
    deleteOrEnqueueQuestProgress,
    dequeueDeliveredQuestProgress,
    dequeueQuestProgress,
    deliverOrEnqueueQuestProgress,
    dropEndedQuestProgressRuns,
    enqueueQuestProgress,
    pushQuestProgressSnapshot,
    settleQuestProgressDeletions,
    subscribeQuestProgressWrites,
    syncCatalogCompletion,
} from '@/utils/questProgressQueue';
import { resetGuestQuestClaim } from '@/utils/guestQuestProgress';
import { devWarn } from '@/utils/logger';
import { questTagNames } from '@/utils/questTags';
import type { QuestMeta, FrontendQuestBundle } from '@/utils/questAdapters';
import { useQuestDiscovery } from '@/components/quests/runtime/QuestDiscoveryContext';
import { classifyQuestLoadFailure, type QuestLoadFailure } from '@/utils/questAddressState';
import { isUsableRouteSegment } from '@/utils/routePaths';


// Re-export types for backward compatibility
export type { QuestMeta, FrontendQuestBundle };
export { adaptBundle, adaptMeta };

// Полный список нужен каталогу и промо; metadata детали читается из bundle.
// #1393: и само определение запроса, и времена кеша живут в листовых модулях
// `questsListQuery` / `questsListCachePolicy`. Ре-экспорта отсюда намеренно
// НЕТ: он оставлял бы открытой ровно ту дверь, которую задача закрывала, —
// импорт двух констант из модуля, который тянет за собой адаптеры и таблицу
// контуров стран.

/**
 * #3227: адресное чтение (`by-quest-id`) отдаёт экрану классификацию сбоя, а не
 * текст бэкенда. Сегмент, из которого id не собрать (`/quests/undefined/undefined`,
 * #1185), отбивается до сети кодом 400: такого адреса нет, повтор его не починит.
 */
const addressedReadFailure = (questId: string | undefined, error: unknown): QuestLoadFailure | null => {
    if (!error) return null;
    return isUsableRouteSegment(questId) ? classifyQuestLoadFailure(error) : 'not_found';
};

// ===================== ХУКИ =====================

/** Хук для загрузки списка квестов */
export function useQuestsList(opts?: {
    enabled?: boolean;
    trackRefetching?: boolean;
    localeHub?: Exclude<QuestDiscoveryLocale, 'ru'> | null;
    preferPublishedCatalog?: boolean;
}) {
    const enabled = opts?.enabled ?? true;
    const activeLocale = useQuestContentLocale();
    const localeHub = opts?.localeHub;
    const locale = localeHub ?? activeLocale;
    const discovery = useQuestDiscovery();
    const matchingDiscovery = discovery?.locale === locale ? discovery : null;
    const published = opts?.preferPublishedCatalog && matchingDiscovery?.view === 'catalog' ? matchingDiscovery.quests : null;
    const initial = !published && !localeHub && matchingDiscovery && matchingDiscovery.view !== 'home'
        ? matchingDiscovery.quests : undefined;
    const query = useQuery<ApiQuestMeta[]>({
        ...questsListQueryOptions(locale),
        enabled,
        initialData: initial,
        initialDataUpdatedAt: initial ? 0 : undefined,
    });
    const { data, isPending, error, refetch } = query;

    const quests = useMemo<QuestMeta[]>(() => {
        const live = data ?? [];
        if (published) return (data ? reconcilePublishedQuestRows(published, live) : published).map(adaptMeta);
        const catalog = live.map(adaptMeta);
        return localeHub ? selectQuestHubMembers(catalog, localeHub) : catalog;
    }, [data, localeHub, published]);

    if (error) devWarn('Failed to load quests list:', error);

    // Повтор после ошибки — лендинги города и страны показывают её с «Повторить» (#2914).
    const retry = useCallback(() => { void refetch(); }, [refetch]);

    // `isPending` после ошибки остаётся false — повтор виден только по `isFetching`.
    // React Query подписывает на прочитанные поля, поэтому `isFetching` читают лишь
    // те, кто просил (лендинги с «Повторить»): остальным фоновое обновление каталога
    // не даёт лишних рендеров.
    const refetching = opts?.trackRefetching ? query.isFetching : false;
    // #3227: экран получает факт сбоя, а не текст ошибки — упавший каталог ничего
    // не говорит о существовании адреса и для всех лендингов означает `error`.
    return { quests, loading: !published && enabled && isPending, failed: !published && Boolean(error), refetch: retry, refetching };
}

/**
 * Первые N квестов каталога для промо-блоков (главная показывает два).
 * Ключ отдельный от queryKeys.questsCatalog(): полный каталог грузится страницами и
 * весит сотни килобайт, а промо-блоку хватает одного лёгкого запроса. Если
 * полный список уже в кеше (пришли с экрана квестов) — берём срез из него и в
 * сеть не идём.
 */
export function useQuestsPreview(limit: number, opts?: { enabled?: boolean }) {
    const enabled = opts?.enabled ?? true;
    const queryClient = useQueryClient();
    const locale = useQuestContentLocale();
    const discovery = useQuestDiscovery();
    const initial = discovery?.locale === locale ? discovery.quests : undefined;

    const { data, isPending, error, dataUpdatedAt } = useQuery<ApiQuestMeta[]>({
        queryKey: queryKeys.questsPreview(limit, locale),
        queryFn: ({ signal }) => fetchQuestsPreview(limit, { signal, locale }),
        enabled,
        staleTime: QUESTS_LIST_STALE_TIME,
        gcTime: QUESTS_LIST_GC_TIME,
        initialData: () => {
            // Полный каталог в кэше лежит в порядке id, а промо-блок показывает
            // популярные (#1798): без пересортировки блок мигал бы выборкой по
            // id всякий раз, когда главную открывают после экрана квестов.
            const fullList = queryClient.getQueryData<ApiQuestMeta[]>(queryKeys.questsCatalog(locale));
            return fullList?.length ? selectPopularQuests(fullList, limit)
                : initial?.length ? selectPopularQuests(initial, limit) : undefined;
        },
        // Возраст среза = возраст каталога, из которого он взят: иначе свежий
        // initialData вечно считался бы актуальным и промо-блок не обновлялся.
        initialDataUpdatedAt: () => queryClient.getQueryState(queryKeys.questsCatalog(locale))?.dataUpdatedAt ?? (initial ? 0 : undefined),
    });

    const quests = useMemo<QuestMeta[]>(
        () => (data ?? []).map(adaptMeta),
        [data],
    );

    if (error) devWarn('Failed to load quests preview:', error);

    // The timestamp-zero discovery seed omits square media. Keep its cards,
    // but let a successful API/cache result choose their first image URL.
    return { quests, loading: enabled && isPending, failed: Boolean(error), mediaReady: dataUpdatedAt > 0 || Boolean(error) };
}

/** Хук для загрузки полного бандла квеста по quest_id */
export function useQuestBundle(questId: string | undefined, routeLocale?: string) {
    const activeLocale = useQuestContentLocale();
    const locale = routeLocale ?? activeLocale;
    const { data, isPending, isFetching, error, refetch } = useQuestBundleQuery(questId, routeLocale);
    // #1562/#418: маршрут по `loading` делает ранний return LoadingState, и на
    // кадре гидратации статического HTML визард (clientOnly-раскладка) не
    // должен монтироваться. `isPending` этого не гарантирует: посадочная города
    // (`useQuestCityWalk`) прогревает тот же ключ бандла, и на тёплом кэше
    // первый кадр уже нёс бы данные. Первый web-кадр держится «загрузкой»
    // явно; после гидратации и на native тёплый кэш отдаёт бандл сразу.
    const hydrationReady = useHydrationReady();
    const cityId = data?.city?.id;
    const { data: classification, isPending: classificationPending, isError: classificationFailed } = useQuery({
        queryKey: queryKeys.questCityClassification(cityId, locale),
        queryFn: async () => (await fetchQuestsByCity(cityId!, locale)).map((meta) => {
            const adapted = adaptMeta(meta);
            return { questId: meta.quest_id, tags: adapted.tags ?? [], cover: adapted.cover, durationMin: adapted.durationMin, difficulty: adapted.difficulty };
        }),
        enabled: Boolean(data && cityId && (Platform.OS === 'web' || data.tags === undefined || !data.cover_url)),
        networkMode: 'always',
        staleTime: QUESTS_LIST_STALE_TIME,
        gcTime: QUESTS_LIST_GC_TIME,
        retry: false,
    });

    // City notes can prefill the same raw query without persisting it. Opening
    // the route is what adds that quest to the offline catalog.
    useEffect(() => {
        if (questId && data) void writeCachedQuestBundle(questId, data);
    }, [questId, data]);

    const bundle = useMemo(() => {
        if (!data || !questId) return null;
        const adapted = adaptBundle(data);
        const meta = classification?.find((item) => item.questId === questId);
        adapted.tags = data.tags !== undefined
            ? questTagNames(data.tags) ?? []
            : meta?.tags ?? ((!classificationPending || classificationFailed || !cityId) ? [] : undefined);
        adapted.coverUrl ||= meta?.cover;
        adapted.durationMin = meta?.durationMin;
        adapted.difficulty = meta?.difficulty;
        adapted.summaryMetaLoading = Boolean(cityId && classificationPending && !classificationFailed);
        return adapted;
    }, [data, questId, classification, classificationPending, classificationFailed, cityId]);

    return {
        bundle,
        // `isFetching && !data` — это повтор после ошибки: у запроса в статусе
        // error `isPending` уже false, и без этого слагаемого кнопка «Повторить»
        // на ErrorState до 60 с (LONG_TIMEOUT × 2 попытки) не давала бы никакой
        // обратной связи — до рефактора её давал setLoading(true) в refetch.
        loading: Boolean(questId) && (isPending || (isFetching && !data) || !hydrationReady),
        failure: addressedReadFailure(questId, error),
        refetch,
    };
}

/**
 * Существует ли квест с таким id — то же адресное чтение, что у `useQuestBundle`
 * (общий ключ кеша), но без адаптации бандла и без записи в офлайн-каталог.
 * Нужен адресу с языковым префиксом: публикация не различает «перевода нет» и
 * «квеста нет», это решает `by-quest-id` (#3227).
 */
export function useQuestExistence(questId: string | undefined, routeLocale?: string) {
    const { data, isPending, isFetching, error, refetch } = useQuestBundleQuery(questId, routeLocale);
    return {
        // Как у `useQuestBundle`: `isFetching && !data` — это повтор после сбоя.
        pending: Boolean(questId) && (isPending || (isFetching && !data)),
        failure: addressedReadFailure(questId, error),
        refetch,
    };
}

/** Хук для загрузки публичных отзывов о квесте (читалка чужих отзывов) */
export function useQuestReviews(questId: string | undefined, enabled = true) {
    return useQuery<QuestReview[]>({
        queryKey: queryKeys.questReviews(questId),
        queryFn: () => fetchQuestReviews(questId!),
        enabled: enabled && !!questId,
        staleTime: 60 * 1000,
    });
}

/** React owns only the committed activation/subscription and network trigger.
 * The reducer + writer runner own the private progress and transport lifetime. */
export function useQuestProgressSync(questId: string | undefined, isAuthenticated: boolean) {
    const scopeKey = useSyncExternalStore(subscribeQuestProgressScope, getQuestProgressScopeKey, getNoQuestProgressScope);
    const owner = useAuthStore.getState().userId;
    const key = isAuthenticated && questId && scopeKey ? JSON.stringify([questId, scopeKey]) : null;
    const { isConnected } = useNetworkStatus();
    const connectedRef = useRef(isConnected);
    connectedRef.current = isConnected;
    const [active, setActive] = useState<{ key: string; writer: ReturnType<typeof createQuestProgressWriter> } | null>(null);
    const [published, setPublished] = useState<{ key: string; view: QuestWriterView } | null>(null);
    useLayoutEffect(() => {
        if (!key || !questId) { setActive(null); return; }
        const scope = tryCaptureQuestProgressScope(owner, scopeKey);
        if (!scope) { setActive(null); return; }
        const writer = createQuestProgressWriter(questId, scope, {
            read: fetchQuestProgress,
            push: pushQuestProgressSnapshot,
            settleDeletions: settleQuestProgressDeletions,
            subscribeWrites: subscribeQuestProgressWrites,
            dequeue: dequeueQuestProgress,
            dequeueDelivered: dequeueDeliveredQuestProgress,
            dropEnded: dropEndedQuestProgressRuns,
            enqueue: enqueueQuestProgress,
            deliverOrEnqueue: deliverOrEnqueueQuestProgress,
            deleteOrEnqueue: deleteOrEnqueueQuestProgress,
            syncCompletion: syncCatalogCompletion,
            currentWriteEpoch: currentQuestProgressWriteEpoch,
            resetGuestClaim: resetGuestQuestClaim,
            clock: { set: (run, delay) => setTimeout(run, delay), clear: id => clearTimeout(id) },
            online: () => connectedRef.current,
            warn: devWarn,
        }, view => setPublished({ key, view }));
        setPublished({ key, view: emptyQuestWriterView(true) });
        setActive({ key, writer });
        writer.start();
        return writer.stop;
    }, [key, owner, questId, scopeKey]);
    const writer = active && active.key === key ? active.writer : null;
    useEffect(() => {
        if (!writer) return;
        const subscription = AppState.addEventListener('change', next => {
            if (next === 'active') writer.flushPendingNow();
        });
        return () => subscription?.remove?.();
    }, [writer]);
    const wasConnected = useRef(isConnected);
    useEffect(() => {
        const recovered = isConnected && !wasConnected.current;
        wasConnected.current = isConnected;
        if (recovered) writer?.flushPendingNow();
    }, [isConnected, writer]);
    const saveProgress = useCallback((data: PendingQuestProgressData) => writer?.saveProgress(data), [writer]);
    const resetProgress = useCallback((id?: number) => writer?.resetProgress(id) ?? Promise.resolve(false), [writer]);
    // Never return the previous account's or previous quest's state even for
    // the render before its activation is retired by the layout effect. An
    // authenticated quest remains gated while identity is unverified, so its
    // wizard cannot open the stale owner's local storage.
    const view = writer && published?.key === key ? published.view : emptyQuestWriterView(Boolean(isAuthenticated && questId));
    return { ...view, saveProgress, resetProgress };
}
