// hooks/useQuestsApi.ts
// Хуки для работы с квестами через бэкенд API.
// Чистые адаптеры и типы вынесены в utils/questAdapters.ts.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiQuestMeta, ApiQuestProgress, QuestReview } from '@/api/quests';
import {
    fetchQuestsByCity,
    fetchQuestsPreview,
    fetchQuestProgress,
    fetchQuestReviews,
} from '@/api/quests';
import { queryKeys } from '@/api/queryKeys';
import { isAuthoritativeQuestBundleDenial, QuestClientUpgradeRequiredError } from '@/api/questProtocol';
import { writeCachedQuestBundle } from '@/api/questBundleCache';
import { useAuthStore } from '@/stores/authStore';
import { getAuthPublicationRevision, getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition';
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
import { hasQuestProgressStarted, QuestProgressLineageMismatch } from '@/utils/questProgressMerge';
import {
    currentQuestProgressWriteEpoch,
    deleteOrEnqueueQuestProgress,
    dequeueDeliveredQuestProgress,
    dequeueQuestProgress,
    deliverOrEnqueueQuestProgress,
    dropEndedQuestProgressRuns,
    enqueueQuestProgress,
    pushQuestProgressSnapshot,
    pauseQuestProgressForUpgrade,
    questProgressUpgradeRequired,
    questProgressUpgradeRequirement,
    subscribeQuestProgressUpgrade,
    settleQuestProgressDeletions,
    subscribeQuestProgressWrites,
    syncCatalogCompletion,
} from '@/utils/questProgressQueue';
import { devWarn } from '@/utils/logger';
import { normalizeQuestTags, questTagNames, resolveQuestAdmission } from '@/utils/questTags';
import type { QuestMeta, FrontendQuestBundle } from '@/utils/questAdapters';
import { useQuestDiscovery } from '@/components/quests/runtime/QuestDiscoveryContext';
import { classifyQuestLoadFailure, type QuestLoadFailure } from '@/utils/questAddressState';
import { isUsableRouteSegment } from '@/utils/routePaths';
import { recordQuestBundleDenial } from '@/services/offline/questBundleDenial';


// Re-export types for backward compatibility
export type { QuestMeta, FrontendQuestBundle };
export { adaptBundle, adaptMeta };

type PendingQuestProgressData = {
    currentIndex: number;
    unlockedIndex: number;
    answers: Record<string, string>;
    attempts: Record<string, number>;
    hints: Record<string, boolean>;
    showMap: boolean;
    completed?: boolean;
    skipped?: Record<string, boolean>;
    earlyFinish?: boolean;
    /** Клиентские времена для слияния с параллельным устройством (на сервер не уходят) */
    updatedAt?: number;
    answeredAt?: Record<string, number>;
    /** Поколение: `id` строки, с которой снапшот согласован (#2033). На сервер не уходит. */
    serverId?: number;
};

/**
 * Отложенная отправка адресная: снапшот помнит квест, из которого собран.
 * Голый снапшот в очереди уезжал в PATCH следующего квеста, и тот получал чужие
 * ответы вместе с «Пройден» (#1906).
 */
type PendingQuestProgress = {
    questId: string;
    ownerId: string | null;
    publicationRevision: number;
    generation: object;
    startedProgressId: number | null;
    data: PendingQuestProgressData;
};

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
    const authoritativeDenial = isAuthoritativeQuestBundleDenial(error);
    const cityId = authoritativeDenial ? undefined : data?.city?.id;
    const { data: classification, isPending: classificationPending, isError: classificationFailed } = useQuery({
        queryKey: queryKeys.questCityClassification(cityId, locale),
        queryFn: async () => (await fetchQuestsByCity(cityId!, locale)).map((meta) => {
            const adapted = adaptMeta(meta);
            // adaptMeta also returns [] for malformed tags. That fallback cannot confirm free admission.
            const tags = adapted.tags?.length === 0 && normalizeQuestTags(meta.tags) === null ? undefined : adapted.tags;
            return { questId: meta.quest_id, tags, cover: adapted.cover, durationMin: adapted.durationMin, difficulty: adapted.difficulty };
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
        if (questId && data && !authoritativeDenial) void writeCachedQuestBundle(questId, data);
    }, [questId, data, authoritativeDenial]);

    const bundle = useMemo(() => {
        if (!data || !questId || authoritativeDenial) return null;
        const adapted = adaptBundle(data);
        const meta = classification?.find((item) => item.questId === questId);
        adapted.tags = data.tags !== undefined
            ? questTagNames(data.tags) ?? []
            : meta?.tags ?? ((!classificationPending || classificationFailed || !cityId) ? [] : undefined);
        adapted.coverUrl ||= meta?.cover;
        adapted.durationMin = meta?.durationMin;
        adapted.difficulty = meta?.difficulty;
        adapted.summaryMetaLoading = Boolean(cityId && classificationPending && !classificationFailed);
        adapted.admission = resolveQuestAdmission({
            tags: data.tags, cityTags: meta?.tags, steps: adapted.steps,
            classificationIncomplete: adapted.summaryMetaLoading || classificationFailed,
        });
        return adapted;
    }, [data, questId, classification, classificationPending, classificationFailed, cityId, authoritativeDenial]);

    return {
        bundle,
        authoritativeDenial,
        // An authoritative 426 hides stale content but still identifies the
        // public local storage namespace so the exact owner's draft can flush.
        upgradeDraftStorageBase: data?.storage_key ?? (error instanceof QuestClientUpgradeRequiredError ? error.draftStorageBase : undefined),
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

const PROGRESS_SYNC_DEBOUNCE_MS = 2000;
// Ретрай отложенного прогресса при офлайне: первый повтор через 2 сек, дальше
// удвоение до минуты. Число попыток не ограничено, пока экран квеста открыт —
// потерять часовое прохождение дороже нескольких лишних запросов.
const PROGRESS_RETRY_BASE_MS = 2000;
const PROGRESS_RETRY_MAX_MS = 60 * 1000;

/** Хук для синхронизации прогресса квеста с бэкендом (для авторизованных) */
export function useQuestProgressSync(questId: string | undefined, isAuthenticated: boolean) {
    const [progress, setProgress] = useState<ApiQuestProgress | null>(null);
    const [syncing, setSyncing] = useState(false);
    const [progressLoading, setProgressLoading] = useState(isAuthenticated && !!questId);
    // Сервер ПОДТВЕРДИЛ, что строки прохождения нет (#2033): чтение вернуло 404,
    // удаление прошло или отправка узнала о сбросе на другом устройстве.
    // Упавшее чтение подтверждением не является: по нему визард копию не стирает.
    const [progressMissing, setProgressMissing] = useState(false);
    const progressIdRef = useRef<number | null>(null);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const retryAttemptRef = useRef(0);
    const inFlightRef = useRef<PendingQuestProgress | null>(null);
    const flushQueuedRef = useRef(false);
    const mountedRef = useRef(true);
    const pendingDataRef = useRef<PendingQuestProgress | null>(null);
    const ownerId = useAuthStore.getState().userId ?? null;
    const authTransitionRevision = useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, getAuthTransitionRevision);
    const publicationRevision = getAuthPublicationRevision();
    const scope = useMemo(() => ({ questId, ownerId, publicationRevision }), [questId, ownerId, publicationRevision]);
    const scopeRef = useRef(scope);
    const ownerQuestKey = JSON.stringify([ownerId, questId]);
    const sessionMatches = useCallback(() => scope.ownerId === (useAuthStore.getState().userId ?? null)
        && scope.publicationRevision === getAuthPublicationRevision(), [scope]);
    const scopeMatches = useCallback(() => scopeRef.current === scope && sessionMatches(), [scope, sessionMatches]);
    const subscribeUpgrade = useCallback((listener: () => void) => subscribeQuestProgressUpgrade(ownerId, listener), [ownerId]);
    const readUpgrade = useCallback(() => questProgressUpgradeRequired(ownerId), [ownerId]);
    const progressUpgradeRequired = useSyncExternalStore(subscribeUpgrade, readUpgrade, readUpgrade);
    useEffect(() => {
        if (!questId || !progressUpgradeRequired || !scopeMatches()) return;
        const requirement = questProgressUpgradeRequirement(ownerId);
        if (requirement) void recordQuestBundleDenial(questId, new QuestClientUpgradeRequiredError(requirement), scopeMatches).catch(() => undefined);
    }, [questId, ownerId, scopeMatches, progressUpgradeRequired]);
    // Сбросы по квестам за этот маунт. Флаш, стартовавший до «Сбросить», везёт
    // стёртое прохождение: его ответ не становится состоянием экрана, а снапшот
    // не возвращается ни в отложенные, ни в очередь на диске (#2043).
    const resetCountsRef = useRef<Record<string, number>>({});
    // `id` строк, стёртых «Сбросить» за этот маунт: запись, начатая до сброса,
    // может подтвердиться уже после него и не возвращает стёртое на экран (#2092).
    const resetRowIdsRef = useRef<Record<string, number>>({});
    // «Сбросить», пока id строки неизвестен. Номер последней начатой записи:
    // миграция, стартовавшая не позже него, на экран не возвращается (#2098).
    const resetWriteEpochRef = useRef<Record<string, number>>({});
    // Сколько записей других писателей экран принял: ответ чтения, начатого до
    // такой записи, старше её (#2092).
    const acceptedWritesRef = useRef(0);
    const isAuthenticatedRef = useRef(isAuthenticated);
    isAuthenticatedRef.current = isAuthenticated;
    // Актуальный questId для асинхронных веток: ответ запроса может прийти,
    // когда игрок уже на другом квесте.
    const questIdRef = useRef(questId);
    questIdRef.current = questId;
    // flushSync и планировщик ретраев ссылаются друг на друга: держим актуальный
    // флаш в ref, чтобы таймеры и слушатели не вызывали стейл-замыкание.
    const flushSyncRef = useRef<(() => Promise<void>) | null>(null);
    const { isConnected } = useNetworkStatus();
    const isConnectedRef = useRef(isConnected);
    isConnectedRef.current = isConnected;

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    // Смена квеста в живой сессии: серверная запись предыдущего квеста обязана
    // исчезнуть из состояния ТЕМ ЖЕ рендером. Иначе экран отдаёт визарду
    // `initialProgress` прошлого квеста, тот засевает им новый и возвращает
    // чужие ответы обратно на сервер (#1906). Ссылки и очередь чистит эффект
    // прощания ниже — ему нужны прежние значения.
    if (scopeRef.current !== scope) {
        scopeRef.current = scope;
        // Clear only the screen state; the old pending snapshot keeps its own
        // immutable owner and is handed off by the old scope's cleanup.
        progressIdRef.current = null;
        inFlightRef.current = null;
        flushQueuedRef.current = false;
        retryAttemptRef.current = 0;
        setSyncing(false);
        setProgress(null);
        setProgressMissing(false);
        setProgressLoading(isAuthenticated && !!questId);
    }

    // Немедленный флаш отложенного прогресса (возврат сети/приложения, появление
    // progress id). Сбрасывает бэкофф, чтобы не ждать следующий шаг ретрая.
    const flushPendingNow = useCallback(() => {
        if (!pendingDataRef.current) return;
        retryAttemptRef.current = 0;
        void flushSyncRef.current?.();
    }, []);

    // Чтение прогресса при маунте. Именно чтение: создавать строку здесь нельзя —
    // открытие экрана прохождением не является (#1803). Пока игрок ничего не
    // сделал, `progressIdRef` остаётся пустым, и на сервере записи нет.
    useEffect(() => {
        if (!questId || !isAuthenticated || progressUpgradeRequired || isAuthTransitionBlocked()) {
            setProgressLoading(false);
            return;
        }

        let cancelled = false;
        setProgressLoading(true);
        // Новое чтение — прежнее «строки нет» больше не подтверждено: оно могло
        // принадлежать прошлому аккаунту, и упавшее чтение его не продлевает (#2033).
        setProgressMissing(false);
        const readOwnerId = scope.ownerId;
        const resetCountAtRead = resetCountsRef.current[ownerQuestKey] ?? 0;
        const acceptedWritesAtRead = acceptedWritesRef.current;
        // «Сбросить» без сети ещё не дошло до сервера: строка там — стёртое
        // прохождение, и визард слил бы с ним новое. Пока удаление не
        // подтверждено, состояние сервера неизвестно — как при упавшем чтении (#2043).
        settleQuestProgressDeletions(questId, readOwnerId)
            .then((settled) => (settled && scopeMatches() && !isAuthTransitionBlocked() ? fetchQuestProgress(questId) : undefined))
            .then((data) => {
                // Ответ на чтение, отправленное до «Сбросить», описывает стёртое
                // прохождение: состояние экрана уже задал сам сброс (#2043).
                const resetDuringRead = (resetCountsRef.current[ownerQuestKey] ?? 0) !== resetCountAtRead;
                // Строку, записанную во время чтения, экран уже принял — она новее (#2092).
                const writtenDuringRead = acceptedWritesRef.current !== acceptedWritesAtRead;
                if (!cancelled && scopeMatches() && data !== undefined && !resetDuringRead && !writtenDuringRead) {
                    // #1803: пустое чтение не должно затирать то, что уже создал
                    // параллельный флаш. Иначе `resetProgress` молча пропускает
                    // серверный DELETE (он выходит на пустом `progressIdRef`), и
                    // «Начать заново» на сервере не срабатывает. Прошлый квест
                    // так уцелеть не может: его id снят при уходе с квеста
                    // (#1906), сохраняется только id этого же квеста.
                    if (data) setProgress(data);
                    progressIdRef.current = data?.id ?? progressIdRef.current ?? null;
                    const missing = !progressIdRef.current;
                    setProgressMissing(missing);
                    // Сервер подтвердил, что квест не пройден, а отметка «Пройден»
                    // в кэше этого устройства могла остаться от прохождения,
                    // сброшенного на другом (#2033).
                    if (missing || data?.completed === false) syncCatalogCompletion(questId, readOwnerId, false);
                    // Визард по этому же ответу стирает копию закончившегося
                    // поколения — её запись в очереди уходит тем же шагом (#2043).
                    void dropEndedQuestProgressRuns(questId, readOwnerId, progressIdRef.current);
                    // Ответы, сделанные пока запрос был в полёте, ждут отправки —
                    // дожимаем. Строку создаст сам флаш, если игрок уже начал.
                    flushPendingNow();
                }
            })
            .catch((err) => {
                if (pauseQuestProgressForUpgrade(readOwnerId, err, questId)) {
                    return;
                }
                if (!cancelled && scopeMatches()) console.warn('Could not load quest progress from server:', err);
            })
            .finally(() => {
                if (!cancelled && scopeMatches()) setProgressLoading(false);
            });

        return () => { cancelled = true; };
    }, [flushPendingNow, questId, isAuthenticated, scope, scopeMatches, ownerQuestKey, progressUpgradeRequired, authTransitionRevision]);

    // Строку записал другой писатель — миграция гостя после входа, доставка
    // очереди: экран узнаёт её без повторного маунта (#2092). Визард сливает её
    // с живым состоянием, как эхо своего сейва, и несинхронизированные ответы
    // остаются. Ответ своего флаша разбирает `flushSync` — со сбросом в полёте.
    // Известный id отсекает `resetRowIdsRef`. Миграция без id — номер старта (#2098).
    useEffect(() => subscribeQuestProgressWrites((writtenQuestId, written, writeEpoch) => {
        if (!mountedRef.current || inFlightRef.current || !isAuthenticatedRef.current || !scopeMatches() || progressUpgradeRequired) return;
        if (writtenQuestId !== questIdRef.current) return;
        if (written.id <= (resetRowIdsRef.current[ownerQuestKey] ?? 0)) return;
        if (
            typeof writeEpoch === 'number' &&
            writeEpoch <= (resetWriteEpochRef.current[ownerQuestKey] ?? 0)
        ) return;
        acceptedWritesRef.current += 1;
        progressIdRef.current = written.id;
        setProgress(written);
        setProgressMissing(false);
    }), [scopeMatches, ownerQuestKey, progressUpgradeRequired]);

    const clearRetryTimer = useCallback(() => {
        if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
            retryTimerRef.current = null;
        }
    }, []);

    const scheduleRetry = useCallback(() => {
        clearRetryTimer();
        const attempt = retryAttemptRef.current;
        retryAttemptRef.current = attempt + 1;
        const delay = Math.min(PROGRESS_RETRY_BASE_MS * 2 ** attempt, PROGRESS_RETRY_MAX_MS);
        retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            void flushSyncRef.current?.();
        }, delay);
    }, [clearRetryTimer]);

    // Flush pending debounced save.
    // Отложенные данные НЕ выбрасываются до успешного ответа: раньше
    // pendingDataRef обнулялся до запроса, и при офлайне ответы игрока пропадали
    // навсегда (баг: после полного прохождения без сети на сервере оставался
    // только intro). Теперь падение запроса оставляет данные в очереди и
    // планирует ретрай с бэкоффом.
    const flushSync = useCallback(async () => {
        if (!scopeMatches()) return;
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        clearRetryTimer();

        const pending = pendingDataRef.current;
        if (!pending || !isAuthenticatedRef.current || !questId) return;
        // Очередь адресная: снапшот другого квеста сюда попасть не должен, а
        // если попал — он уходит только своему квесту, не этому (#1906).
        if (pending.questId !== questId) return;
        const data = pending.data;
        const pendingOwnerId = pending.ownerId;
        // The pending snapshot was captured before asynchronous delivery. Never
        // rebind it to whichever owner saved the next snapshot.
        if (pending.generation !== scope || !scopeMatches() || isAuthTransitionBlocked() || progressUpgradeRequired) {
            if (pendingDataRef.current === pending) pendingDataRef.current = null;
            if (pending.startedProgressId || hasQuestProgressStarted(data)) void enqueueQuestProgress(pending.questId, data, pendingOwnerId);
            return;
        }
        // Нет id и игрок ещё ничего не сделал — отправлять нечего, а создавать
        // строку под пустой снапшот нельзя (#1803).
        if (!progressIdRef.current && !hasQuestProgressStarted(data)) return;

        // Параллельный флаш (дебаунс + ретрай/AppState) не должен слать дубль:
        // дожмём очередь после текущего запроса.
        if (inFlightRef.current) {
            flushQueuedRef.current = true;
            return;
        }

        inFlightRef.current = pending;
        setSyncing(true);
        let saved = false;
        const resetCountAtStart = resetCountsRef.current[ownerQuestKey] ?? 0;
        const resetSinceStart = () => (resetCountsRef.current[ownerQuestKey] ?? 0) !== resetCountAtStart;
        try {
            const updated = await pushQuestProgressSnapshot(questId, data, pendingOwnerId);
            saved = true;
            // Строка стёртого прохождения экрану больше не принадлежит, а очередь
            // квеста теперь — нового прохождения.
            if (resetSinceStart()) return;
            // Снапшот доехал: запись очереди, которую покрывает ответ сервера,
            // больше не нужна. Непокрытая (упавшая миграция гостя, #2048) остаётся.
            void dequeueDeliveredQuestProgress(questId, updated, pendingOwnerId);
            // Снимаем с очереди только то, что реально отправили: изменения,
            // сделанные во время запроса, остаются pending и уйдут своим флашем.
            if (pendingDataRef.current === pending) pendingDataRef.current = null;
            if (scopeMatches()) retryAttemptRef.current = 0;
            // Ответ мог прийти, когда игрок уже на другом квесте: ни id строки,
            // ни её содержимое текущему квесту не принадлежат (#1906).
            if (scopeMatches() && questIdRef.current === questId) {
                progressIdRef.current = updated.id;
                if (mountedRef.current) {
                    setProgress(updated);
                    setProgressMissing(false);
                }
            }
        } catch (err) {
            if (err instanceof QuestProgressLineageMismatch) {
                // Прохождение, из которого собран снапшот, сброшено на другом
                // устройстве (#2033). Доставлять его некуда: ни ретрая, ни очереди.
                // Отложенное того же поколения — туда же; снапшот, собранный уже
                // после сброса, остаётся и уйдёт своим флашем.
                const queued = pendingDataRef.current;
                if (queued?.ownerId === pendingOwnerId && queued.questId === pending.questId && (queued === pending || queued.data.serverId === err.lineageId)) {
                    pendingDataRef.current = null;
                }
                void dequeueQuestProgress(questId, pendingOwnerId, err.lineageId);
                if (scopeMatches()) retryAttemptRef.current = 0;
                // Экран переходит на то, что есть на сервере: визард по этому
                // состоянию стирает копию закончившегося прохождения. После
                // «Сбросить» здесь стирать уже нечего, а копию нового — нельзя.
                if (scopeMatches() && questIdRef.current === questId && !resetSinceStart()) {
                    progressIdRef.current = err.current?.id ?? null;
                    if (mountedRef.current) {
                        setProgress(err.current);
                        setProgressMissing(!err.current);
                    }
                }
                return;
            }
            // Снапшот прохождения, стёртого «Сбросить», пока запрос летел, не
            // возвращается никуда: иначе он доехал бы следом за удалением.
            if (!resetSinceStart()) {
                // Вернуть в очередь можно только на своём квесте: на чужом снапшот
                // уже не отправится, а местом в очереди перекроет актуальный.
                // Потерянным он не будет — локальная копия дольёт его при следующем
                // открытии квеста (см. useQuestWizardProgress).
                if (!pendingDataRef.current && scopeMatches()) pendingDataRef.current = pending;
                // Ретрай живёт в памяти экрана и умирает вместе с приложением —
                // поэтому снапшот сразу ложится в очередь на диске (#1922). Два
                // планировщика тут намеренно: экранный дожимает, пока игрок ещё на
                // квесте, дисковый переживает выгрузку. Дубля записи это не даёт —
                // оба идут через `withQuestProgress`, и второму нечего добавить.
                void enqueueQuestProgress(questId, data, pendingOwnerId);
            }
            if (pauseQuestProgressForUpgrade(pendingOwnerId, err, questId)) {
                return;
            }
            if (scopeMatches()) {
                devWarn('Could not save quest progress to server, will retry:', err);
                scheduleRetry();
            }
        } finally {
            // The old A completion must not clear B's spinner, retry or in-flight marker.
            if (inFlightRef.current === pending) {
                inFlightRef.current = null;
                if (scopeMatches()) {
                    if (mountedRef.current) setSyncing(false);
                    const shouldFlushAgain = saved && flushQueuedRef.current && !!pendingDataRef.current;
                    flushQueuedRef.current = false;
                    if (shouldFlushAgain) void flushSyncRef.current?.();
                }
            }
        }
    }, [clearRetryTimer, scope, scopeMatches, questId, ownerQuestKey, scheduleRetry, progressUpgradeRequired]);
    flushSyncRef.current = flushSync;

    // Возврат в приложение и восстановление сети — сразу дожимаем отложенный
    // прогресс, не дожидаясь следующего шага бэкоффа.
    useEffect(() => {
        const subscription = AppState.addEventListener('change', (nextState) => {
            if (nextState === 'active') flushPendingNow();
        });
        return () => subscription?.remove?.();
    }, [flushPendingNow]);

    const wasConnectedRef = useRef(isConnected);
    useEffect(() => {
        const wasOffline = !wasConnectedRef.current;
        wasConnectedRef.current = isConnected;
        if (isConnected && wasOffline) flushPendingNow();
    }, [flushPendingNow, isConnected]);

    // Прощание с квестом — размонтирование ИЛИ смена questId в живой сессии.
    // Оба случая одинаковы: квест закончился, и всё, что к нему привязано (id
    // строки, очередь, таймеры), обязано умереть вместе с ним. Пока этого не
    // было, id и очередь предыдущего квеста открывали гейт «прохождение ещё не
    // начато» и уезжали в PATCH следующего (#1906).
    // Отложенное при этом не теряется: изменение, сделанное за <2 сек до ухода,
    // уходит state-free запросом СВОЕМУ квесту. Если он упадёт (офлайн),
    // локальная копия в AsyncStorage дольёт прогресс при следующем открытии
    // квеста (см. useQuestWizardProgress).
    useEffect(() => {
        return () => {
            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
                debounceTimerRef.current = null;
            }
            if (retryTimerRef.current) {
                clearTimeout(retryTimerRef.current);
                retryTimerRef.current = null;
            }
            retryAttemptRef.current = 0;
            flushQueuedRef.current = false;
            const pending = pendingDataRef.current;
            if (!pending || pending.generation !== scope) return;
            const startedProgressId = pending.startedProgressId;
            pendingDataRef.current = null;
            if (!startedProgressId && !hasQuestProgressStarted(pending.data)) return;
            const sessionAlive = sessionMatches() && !isAuthTransitionBlocked()
                && (isAuthenticatedRef.current || Boolean(useAuthStore.getState().isAuthenticated));
            // An old generation (including A→B→A) can persist locally for A,
            // but must never initiate a new transport with the current credentials.
            if (!sessionAlive || !isConnectedRef.current || progressUpgradeRequired || (inFlightRef.current && !startedProgressId)) {
                void enqueueQuestProgress(pending.questId, pending.data, pending.ownerId);
                return;
            }
            void deliverOrEnqueueQuestProgress(pending.questId, pending.data, pending.ownerId);
        };
    }, [scope, sessionMatches, progressUpgradeRequired]);

    // Сохранение прогресса на сервер (с дебаунсом 2 сек)
    const saveProgress = useCallback((data: PendingQuestProgressData) => {
        if (!isAuthenticated || !questId || !scopeMatches() || progressUpgradeRequired) return;

        // Ставим в очередь даже до получения progress id: если чтение прогресса
        // ещё в полёте, ответ игрока не должен пропасть — флаш уйдёт, как только
        // id появится (см. загрузку прогресса выше). Вместе со снапшотом кладём
        // его квест: отправить его другому нельзя (#1906).
        const previous = pendingDataRef.current;
        if (previous && previous.generation !== scope && (previous.startedProgressId || hasQuestProgressStarted(previous.data))) {
            void enqueueQuestProgress(previous.questId, previous.data, previous.ownerId);
        }
        pendingDataRef.current = { questId, ownerId: scope.ownerId, publicationRevision: scope.publicationRevision, generation: scope, startedProgressId: progressIdRef.current, data: {
            ...data, answers: { ...data.answers }, attempts: { ...data.attempts }, hints: { ...data.hints },
            skipped: data.skipped ? { ...data.skipped } : undefined,
            answeredAt: data.answeredAt ? { ...data.answeredAt } : undefined,
        } };
        // Пока прохождение не начато, ждём первого действия: строка на сервере
        // создаётся первым же значимым снапшотом, а не открытием экрана (#1803).
        if (!progressIdRef.current && !hasQuestProgressStarted(data)) return;

        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
            flushSync();
        }, PROGRESS_SYNC_DEBOUNCE_MS);
    }, [isAuthenticated, flushSync, questId, scope, scopeMatches, progressUpgradeRequired]);

    // Сброс прогресса. `runServerId` — поколение копии, которую стёр визард:
    // экран, открытый без сети, свою строку не прочитал и знает её только от
    // визарда. `true` — сервер удаление ещё не подтвердил, и намерение ждёт
    // сети в очереди (#2043).
    const resetProgress = useCallback(async (runServerId = 0): Promise<boolean> => {
        if (!scopeMatches() || progressUpgradeRequired) return true;
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        clearRetryTimer();
        retryAttemptRef.current = 0;
        flushQueuedRef.current = false;
        const pending = pendingDataRef.current;
        if (pending && pending.generation !== scope && (pending.startedProgressId || hasQuestProgressStarted(pending.data))) {
            void enqueueQuestProgress(pending.questId, pending.data, pending.ownerId);
        }
        pendingDataRef.current = null;
        if (questId) resetCountsRef.current[ownerQuestKey] = (resetCountsRef.current[ownerQuestKey] ?? 0) + 1;
        // Очередь на диске переживает экран, поэтому «Начать заново» обязано
        // снять запись и с неё: иначе удалённое прохождение воскресло бы при
        // следующем пробуждении очереди.
        void dequeueQuestProgress(questId ?? '', scope.ownerId);

        const progressId = progressIdRef.current ?? (runServerId > 0 ? runServerId : null);
        // Удалять нечего, но миграция уже в пути и позже принесёт строку.
        // Её номер не id: запись, начатая не позже этого сброса, отбрасывается (#2098).
        if (questId && !progressId) {
            resetWriteEpochRef.current[ownerQuestKey] = Math.max(
                resetWriteEpochRef.current[ownerQuestKey] ?? 0,
                currentQuestProgressWriteEpoch(),
            );
        }
        if (!isAuthenticated || !questId || !progressId) return false;
        resetRowIdsRef.current[ownerQuestKey] = Math.max(resetRowIdsRef.current[ownerQuestKey] ?? 0, progressId);
        // Строку удаляет тот, чья сессия сейчас: владелец последнего сейва этого
        // маунта мог уже выйти, и в чужой сессии намерение не ушло бы никогда.
        const ownerId = scope.ownerId;
        // Строка сброшенного прохождения больше не прохождение игрока, дошёл
        // DELETE или нет: ни флаш, ни визард её не получают (#2043).
        progressIdRef.current = null;
        setProgress(null);
        syncCatalogCompletion(questId, ownerId, false);
        const deleted = await deleteOrEnqueueQuestProgress(questId, progressId, ownerId);
        // DELETE мог дойти, когда игрок уже на другом квесте: «строки нет»
        // о нём неправда, и визард стёр бы копию живого прохождения (#1906, #2033).
        if (deleted && scopeMatches() && questIdRef.current === questId) setProgressMissing(true);
        return !deleted;
    }, [clearRetryTimer, isAuthenticated, scope, scopeMatches, questId, ownerQuestKey, progressUpgradeRequired]);

    return { progress, progressLoading, progressMissing, syncing, saveProgress, resetProgress, progressUpgradeRequired };
}
