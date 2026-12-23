import { questBundleQueryOptions } from '@/hooks/questBundleQuery';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useGlobalSearchParams, useLocalSearchParams, usePathname } from 'expo-router';
import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Travel } from '@/types/types';
import { HEADER_NAV_ITEMS } from '@/constants/headerNavigation';
import { hasListFilterQuery } from '@/components/layout/topLevelSections';
import { useActiveScreenHeader } from '@/components/layout/ScreenHeaderContext';
import { articleQueryOptions } from '@/api/articleQueries';
import { consumePreloadedTravel } from '@/hooks/useTravelDetails';
// #1552: крошки живут в шапке КАЖДОГО маршрута, поэтому статический импорт
// их route-специфичных фетчеров держал в стартовом графе всего сайта слои
// квестов и поездок. На travel-детали покрытие прода показывало `__shared-7`
// (145 КБ, слой поездок + xmldom/GPX) как использованный на 0%.
// Фетчер нужен только внутри `queryFn`, а он выполняется лишь при `enabled`,
// поэтому `await import(...)` — настоящая async-граница, а не условный require.
import type { ApiQuestMeta } from '@/api/quests';
import { questsListQueryOptions } from '@/hooks/questsListQuery';
import { resolveQuestCitySegment } from '@/utils/questCityAlias';
import { resolveQuestCountryAlias } from '@/utils/questCountryLanding';
import { fetchUserProfile, resolveProfileFullName, type UserProfileDto } from '@/api/user';
import type { PlannedTrip } from '@/api/plannedTrips';
import type { PublicTrip } from '@/api/publicTrips';
import { queryKeys } from '@/api/queryKeys';
import { normalizeTravelRouteSegment } from '@/utils/travelRouteSegment';
import { getFirstSearchParamValue } from '@/utils/navigationReturnPath';
import { getActiveLocale, translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider';
import { pageTranslations, STANDALONE_NESTED_ROUTE_LABELS } from '@/hooks/breadcrumbRouteLabels';
import { buildBreadcrumbModel, resolveQuestDetailRoute, truncateLabel, type BreadcrumbModel } from '@/hooks/breadcrumbRules';
export type { BreadcrumbModel, BreadcrumbModelItem } from '@/hooks/breadcrumbRules';
import { useHydrationReady } from '@/hooks/useHydrationReady';
import { catalogueReturnHref, type CatalogueRouteParams } from '@/components/books/catalog/catalogueLocation';


type SearchParamsWithReturnTo = { returnTo?: string | string[] } & CatalogueRouteParams;

const readGlobalSearchParams =
  typeof useGlobalSearchParams === 'function'
    ? useGlobalSearchParams
    : (<T extends SearchParamsWithReturnTo>() => ({} as T));

const readLocalSearchParams =
  typeof useLocalSearchParams === 'function'
    ? useLocalSearchParams
    : (<T extends SearchParamsWithReturnTo>() => ({} as T));

function useGlobalSearchParamsSafe(): SearchParamsWithReturnTo {
  return readGlobalSearchParams<SearchParamsWithReturnTo>() ?? {};
}

function useLocalSearchParamsSafe(): SearchParamsWithReturnTo {
  return readLocalSearchParams<SearchParamsWithReturnTo>() ?? {};
}

function normalizePathname(pathname: string | null | undefined) {
  if (!pathname) return '/';
  if (pathname === '/index') return '/';
  return pathname;
}

function normalizeSlugPart(value: string | null) {
  if (!value) return null;
  return String(value).trim().split('#')[0].split('%23')[0] || null;
}

function readLoginQueryValue(globalParams: object, localParams: object, key: string): string {
  const fromGlobal = getFirstSearchParamValue((globalParams as Record<string, unknown>)[key]).trim();
  if (fromGlobal) return fromGlobal;
  return getFirstSearchParamValue((localParams as Record<string, unknown>)[key]).trim();
}

function getResolvedPathname(pathname: string | null | undefined) {
  const normalized = normalizePathname(pathname);
  // Предпочитаем значение из роутера; к window обращаемся только если pathname пуст
  if (normalized && normalized !== undefined) {
    return normalized;
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return normalizePathname(window.location.pathname);
  }
  return normalized;
}

/**
 * #1801: подписка на кэш travel-деталей БЕЗ создания наблюдателя запроса.
 *
 * `useQuery` на чужом ключе — это не только чтение: наблюдатель пишет свои
 * опции в сам запрос и может первым запустить загрузку. Крошкам достаточно
 * значения, поэтому подписка идёт напрямую на кэш.
 */
function useCachedTravelData(cacheKey: number | string | null): Travel | undefined {
  const queryClient = useQueryClient();
  const queryHash = useMemo(
    () => (cacheKey != null ? hashKey(queryKeys.travel(cacheKey)) : null),
    [cacheKey],
  );
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (queryHash == null) return () => {};
      return queryClient.getQueryCache().subscribe((event) => {
        if (event.query.queryHash === queryHash) onStoreChange();
      });
    },
    [queryClient, queryHash],
  );
  const getSnapshot = useCallback(
    () => (queryHash == null
      ? undefined
      : queryClient.getQueryCache().get<Travel>(queryHash)?.state.data),
    [queryClient, queryHash],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useBreadcrumbModel(): BreadcrumbModel {
  const pathname = usePathname();
  const resolvedPathname = getResolvedPathname(pathname);
  const { t } = useTranslation();
  const bookJobTitle = t('export:components.export.BookJob.title');
  const exportNavigationTitle = pageTranslations.export;
  const profileNavigationTitle = i18nT('sharedStatic:hooks.useBreadcrumbModel.profil_6d96d80b');
  // expo-router mocks in unit tests often provide only useLocalSearchParams.
  // Prefer global search params when available; otherwise fall back to local params.
  const globalParams = useGlobalSearchParamsSafe();
  const localParams = useLocalSearchParamsSafe();
  const returnTo = globalParams.returnTo ?? localParams.returnTo;
  const isBookDetail = Platform.OS === 'web' && resolvedPathname.startsWith('/books/');
  const hydrated = useHydrationReady({clientOnly: !isBookDetail});
  // Static /login HTML has no query. The recovery crumb waits out hydration (#418).
  const recoveryShellReady = useHydrationReady();
  const loginRedirectParam = readLoginQueryValue(globalParams, localParams, 'redirect');
  const loginIntentParam = readLoginQueryValue(globalParams, localParams, 'intent');
  const loginSubjectParam = readLoginQueryValue(globalParams, localParams, 'subject');
  const loginChooseParam = readLoginQueryValue(globalParams, localParams, 'choose');
  const loginModeParam = readLoginQueryValue(globalParams, localParams, 'mode');
  const loginRawRecoverySearch = Platform.OS === 'web' && recoveryShellReady && resolvedPathname === '/login'
    && typeof window !== 'undefined' && window.location.pathname === '/login'
    ? window.location.search
    : '';
  const booksBackHref = isBookDetail && hydrated
    ? catalogueReturnHref({theme: globalParams.theme ?? localParams.theme, country: globalParams.country ?? localParams.country})
    : '/books';

  // #1725: `/search?categoryTravelAddress=33,43` — это подборка, открытая
  // переходом, а не раздел «Маршруты»: ей нужна крошка «Главная › Маршруты».
  const hasFilterQuery = hasListFilterQuery(globalParams as Record<string, unknown>)
    || hasListFilterQuery(localParams as Record<string, unknown>);

  const returnPath = getFirstSearchParamValue(returnTo).trim();

  const travelSlug = useMemo(() => {
    const p = resolvedPathname;
    if (!p || !p.startsWith('/travels/')) return null;
    const parts = p.split('/').filter(Boolean);
    const idx = parts.indexOf('travels');
    const raw = idx >= 0 && parts[idx + 1] ? String(parts[idx + 1]) : null;
    // #1801: ключ обязан совпасть с ключом владельца — экрана деталей, поэтому
    // сегмент считается тем же хелпером, включая однократное декодирование.
    return raw ? (normalizeTravelRouteSegment(raw) || null) : null;
  }, [resolvedPathname]);

  const travelCacheKey = useMemo(() => {
    if (!travelSlug) return null;
    const idNum = Number(travelSlug);
    const isId = Number.isFinite(idNum) && idNum > 0;
    return isId ? idNum : travelSlug;
  }, [travelSlug]);

  const initialTravelData = useMemo(() => {
    if (!travelSlug) return undefined;
    const idNum = Number(travelSlug);
    const isId = Number.isFinite(idNum) && idNum > 0;
    return consumePreloadedTravel(travelSlug, isId, idNum, { consume: false });
  }, [travelSlug]);

  // #1801: ключом `travel:<id|slug>` владеет экран деталей — он один умеет
  // читать локальный офлайн-пакет (`networkMode: 'always'` + офлайн-ветка в
  // `queryFn`). Крошки держали на ТОМ ЖЕ ключе второго наблюдателя со своим
  // сетевым `queryFn` и дефолтным `networkMode: 'online'`. Шапка монтируется
  // раньше содержимого маршрута, поэтому офлайн-переход стартовал загрузку
  // именно её опциями: query-core парковал retryer в `fetchStatus: 'paused'`,
  // а `queryFn` экрана деталей после этого не исполнялся уже никогда — страница
  // висела на skeleton до возврата сети.
  //
  // Крошкам данные нужны только ради подписи, поэтому здесь остаётся ЧТЕНИЕ
  // кэша без собственного наблюдателя: своих опций у ключа больше нет, а
  // заголовок появляется ровно тогда, когда экран деталей положил данные.
  const cachedTravel = useCachedTravelData(travelCacheKey);
  const travelData = cachedTravel ?? initialTravelData ?? null;

  // Quest title from API (for breadcrumbs on quest detail pages)
  const questDetailRoute = useMemo(() => resolveQuestDetailRoute(resolvedPathname), [resolvedPathname]);
  const questBundleOptions = questBundleQueryOptions(
    questDetailRoute?.questSlug ?? null,
    questDetailRoute?.locale ?? undefined,
  );
  // A prefixed detail loads its `?lang=` bundle only after the serving gate
  // proves the translation (#2364); the crumb reads that same key and never
  // starts a request of its own, so a translated page costs no extra fetch.
  const { data: questApiData } = useQuery(
    questDetailRoute?.locale ? { ...questBundleOptions, enabled: false } : questBundleOptions,
  );
  // A prefixed detail names only the translation it shows: the screen rejects a
  // bundle in another content language (API fallback), and so does the crumb.
  const questApiTitle = questDetailRoute?.locale
    && (questApiData?.content_locale || 'ru') !== questDetailRoute.locale
    ? ''
    : questApiData?.title || '';

  // City landing /quests/<cityId|alias>: the crumb must show the localized city
  // name («Минск»), not the titleized URL segment («Minsk»). Shares the quests
  // list query with the screen itself, so this costs no extra request.
  const questCitySegment = useMemo(() => {
    const p = resolvedPathname;
    if (!p || !p.startsWith('/quests/')) return null;
    const parts = p.split('/').filter(Boolean);
    return parts.length === 2 ? parts[1] : null;
  }, [resolvedPathname]);

  const questCountryAlias = useMemo(() => {
    const p = resolvedPathname;
    if (!p || !p.startsWith('/quests/country/')) return null;
    const parts = p.split('/').filter(Boolean);
    return parts.length === 3 ? parts[2] : null;
  }, [resolvedPathname]);

  // #1393: крошка читает СЫРОЙ ответ `/quests/`, а не адаптированный список из
  // `useQuestsList`. Крошки живут в шапке каждого маршрута, поэтому импорт
  // `useQuestsApi` тянул в стартовый граф всего сайта `utils/questAdapters` →
  // `utils/geoCountry` → таблицу контуров стран (47 КБ raw) — ради двух полей,
  // `city_id` и `city_name`, которые есть в ответе как есть.
  //
  // Ключ, queryFn и времена кеша совпадают с `useQuestsList`, поэтому экран
  // квестов и крошка по-прежнему дедуплицируются в один запрос `/quests/`.
  const { data: questsForLocationCrumb } = useQuery<ApiQuestMeta[]>({
    ...questsListQueryOptions(),
    enabled: !!questCitySegment || !!questCountryAlias,
  });

  const questCityName = useMemo(() => {
    if (!questCitySegment) return '';
    const quests = questsForLocationCrumb ?? [];
    // `resolveQuestCitySegment` читает `city_id ?? cityId`, поэтому сырой список
    // ему подходит так же, как адаптированный.
    const resolved = resolveQuestCitySegment(questCitySegment, quests);
    if (!resolved) return '';
    return quests.find((q) => String(q.city_id) === resolved.cityId)?.city_name || '';
  }, [questCitySegment, questsForLocationCrumb]);

  const activeLocale = getActiveLocale();
  const questCountryName = useMemo(() => {
    if (!questCountryAlias) return '';
    return resolveQuestCountryAlias(questCountryAlias, questsForLocationCrumb ?? [], {
      locale: activeLocale,
    })?.countryName || '';
  }, [activeLocale, questCountryAlias, questsForLocationCrumb]);

  // #4392: название занятия на `/games/<slug>` — заголовок, который объявил экран занятия
  // (`GameActivityScreen` → `useScreenHeader`, тот же текст, что в его h1). Экран собирает его
  // из загруженного `GameActivity` на языке интерфейса, а крошка игровой код и каталог в чанк
  // шапки не тянет. Сервер и первый клиентский рендер видят `null` (`getServerSnapshot`), поэтому
  // до объявления крошка — нейтральный раздел «Игры и викторины» (`gamesStatic:title`), как и
  // пока данных нет или занятие не найдено.
  const activeScreenHeader = useActiveScreenHeader();
  const isGameActivityPath = useMemo(() => {
    const parts = resolvedPathname ? resolvedPathname.split('/').filter(Boolean) : [];
    return parts.length === 2 && parts[0] === 'games';
  }, [resolvedPathname]);
  const gameActivityTitle = isGameActivityPath ? activeScreenHeader?.title ?? '' : '';

  // Article title from API (for header/breadcrumbs on /article/[id] pages — F-19)
  const articleParamForBreadcrumb = useMemo(() => {
    const p = resolvedPathname;
    if (!p || !p.startsWith('/article/')) return null;
    const parts = p.split('/').filter(Boolean);
    return parts.length >= 2 ? normalizeSlugPart(parts[1]) : null;
  }, [resolvedPathname]);

  const { data: articleData } = useQuery(articleQueryOptions(articleParamForBreadcrumb));
  const articleTitle = articleData?.name ? truncateLabel(String(articleData.name)) : '';

  // User profile name (for breadcrumbs on /user/[id] pages)
  const userIdForBreadcrumb = useMemo(() => {
    const p = resolvedPathname;
    if (!p || !p.startsWith('/user/')) return null;
    const parts = p.split('/').filter(Boolean);
    if (parts.length < 2 || parts[0] !== 'user') return null;
    const raw = parts[1];
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? raw : null;
  }, [resolvedPathname]);

  const { data: userProfileData } = useQuery<UserProfileDto | null>({
    queryKey: queryKeys.userProfile(userIdForBreadcrumb),
    queryFn: () => userIdForBreadcrumb ? fetchUserProfile(userIdForBreadcrumb) : null,
    enabled: !!userIdForBreadcrumb,
    staleTime: 600_000,
    gcTime: 10 * 60 * 1000,
  });
  const userProfileName = useMemo(() => {
    return resolveProfileFullName(userProfileData);
  }, [userProfileData]);

  const plannedTripIdForBreadcrumb = useMemo(() => {
    const p = resolvedPathname;
    if (!p || !p.startsWith('/trips/plan/')) return null;
    const parts = p.split('/').filter(Boolean);
    if (parts.length < 3 || parts[0] !== 'trips' || parts[1] !== 'plan') return null;
    const n = Number(parts[2]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [resolvedPathname]);

  const { data: plannedTripData } = useQuery<PlannedTrip | null>({
    queryKey: queryKeys.plannedTrip(plannedTripIdForBreadcrumb),
    queryFn: async () => {
      if (plannedTripIdForBreadcrumb == null) return null;
      const { fetchPlannedTrip } = await import('@/api/plannedTrips');
      return fetchPlannedTrip(plannedTripIdForBreadcrumb);
    },
    enabled: plannedTripIdForBreadcrumb != null,
    staleTime: 600_000,
    gcTime: 10 * 60 * 1000,
  });

  const publicTripIdForBreadcrumb = useMemo(() => {
    const p = resolvedPathname;
    if (!p || !p.startsWith('/trips/')) return null;
    const parts = p.split('/').filter(Boolean);
    if (parts.length < 2 || parts[0] !== 'trips' || parts[1] === 'plan') return null;
    const n = Number(parts[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [resolvedPathname]);

  const { data: publicTripData } = useQuery<PublicTrip | null>({
    queryKey: queryKeys.publicTrip(publicTripIdForBreadcrumb),
    queryFn: async () => {
      if (publicTripIdForBreadcrumb == null) return null;
      const { fetchPublicTrip } = await import('@/api/publicTrips');
      return fetchPublicTrip(publicTripIdForBreadcrumb);
    },
    enabled: publicTripIdForBreadcrumb != null,
    staleTime: 600_000,
    gcTime: 10 * 60 * 1000,
  });

  const isWeb = Platform.OS === 'web';
  return useMemo(() => buildBreadcrumbModel({
    resolvedPathname, isWeb, activeLocale, navigationLabels: HEADER_NAV_ITEMS, pageLabels: pageTranslations,
    standaloneLabels: STANDALONE_NESTED_ROUTE_LABELS, booksBackHref, bookJobTitle, exportNavigationTitle, profileNavigationTitle,
    questCatalogAccessibilityLabel: () => t('navigation:components.layout.HeaderContextBar.goToQuestCatalog'),
    hasFilterQuery, returnPath, travelData, travelSlug, questApiTitle, questDetailRoute, questCityName,
    isGameActivityPath, gameActivityTitle, questCountryName, userProfileName, articleTitle, plannedTripData, publicTripData,
    recoveryShellReady, loginRedirectParam, loginIntentParam, loginSubjectParam, loginChooseParam, loginModeParam, loginRawRecoverySearch,
  }), [activeLocale, t, isWeb, booksBackHref, bookJobTitle, exportNavigationTitle, profileNavigationTitle, resolvedPathname, hasFilterQuery, returnPath, travelData, travelSlug, questApiTitle, questDetailRoute, questCityName, isGameActivityPath, gameActivityTitle, questCountryName, userProfileName, articleTitle, plannedTripData, publicTripData, recoveryShellReady, loginRedirectParam, loginIntentParam, loginSubjectParam, loginChooseParam, loginModeParam, loginRawRecoverySearch]);
}

export default useBreadcrumbModel;
