import { questBundleQueryOptions } from '@/hooks/questBundleQuery';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useGlobalSearchParams, useLocalSearchParams, usePathname } from 'expo-router';
import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Travel } from '@/types/types';
import { HEADER_NAV_ITEMS } from '@/constants/headerNavigation';
import { COLLECTION_PATHS, hasListFilterQuery, needsGlobalBackAffordance } from '@/components/layout/topLevelSections';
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
import { getFirstSearchParamValue, normalizeInternalReturnPath } from '@/utils/navigationReturnPath';
import { isLoginRecoveryMode, loginRecoveryBreadcrumbHref, loginScreenHref } from '@/utils/loginRecoveryRoute';
import { splitInternalReturnTarget } from '@/utils/catalogResultsHref';
import { parseQuestLocaleRoute } from '@/utils/questLocalePath';
import { localizeQuestCatalogHref } from '@/utils/questLocaleHubs';
import type { SupportedLocale } from '@/i18n/config';
import { getActiveLocale, translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider';
import { pageTranslations, STANDALONE_NESTED_ROUTE_LABELS } from '@/hooks/breadcrumbRouteLabels';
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

export type BreadcrumbModelItem = {
  label: string;
  path: string;
  /** Optional contextual destination; path stays canonical for structured data. */
  navigationPath?: string;
  navigationAccessibilityLabel?: string;
};

export type BreadcrumbModel = {
  items: BreadcrumbModelItem[];
  depth: number;
  currentTitle: string;
  pageContextTitle: string;
  backToPath: string | null;
  showBreadcrumbs: boolean;
  /** The screen publishes this page's `BreadcrumbList` itself (#2466). */
  structuredDataOwnedByScreen?: boolean;
};

const MAX_BREADCRUMB_LENGTH = 50;

const PROFILE_CRUMB: BreadcrumbModelItem = { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.profil_6d96d80b') }, path: '/profile' };
const SETTINGS_CRUMB: BreadcrumbModelItem = { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.nastroyki_ef971c38') }, path: '/settings' };

// Одноуровневые страницы личного кабинета БЕЗ собственной шапки — крошки строятся
// через «Профиль» (при необходимости — ещё и через «Настройки»).
// Экраны с собственной шапкой (ProfileCollectionHeader): /favorites, /history,
// /calendar — здесь НЕ перечислены, чтобы не было двойной шапки
// (на desktop их бар подавляется через COLLECTION_PATHS в
// components/layout/topLevelSections.ts, на телефоне «←» и заголовок — у бара).
// /userpoints свою шапку убрал — крошки «Профиль › Мои точки» показывает бар.
const CABINET_ROUTE_CRUMBS: Record<string, BreadcrumbModelItem[]> = {
  '/profile': [PROFILE_CRUMB],
  '/userpoints': [PROFILE_CRUMB, { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.moi_tochki_c4f7a9e4') }, path: '/userpoints' }],
  '/settings': [PROFILE_CRUMB, SETTINGS_CRUMB],
  '/messages': [PROFILE_CRUMB, { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.soobscheniya_3dee5716') }, path: '/messages' }],
  '/subscriptions': [PROFILE_CRUMB, { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.podpiski_81e9f04b') }, path: '/subscriptions' }],
  '/export': [PROFILE_CRUMB, { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.eksport_33d30a64') }, path: '/export' }],
  '/security-journal': [
    PROFILE_CRUMB,
    SETTINGS_CRUMB,
    { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.zhurnal_bezopasnosti_c75b6d48') }, path: '/security-journal' },
  ],
  '/privacy-settings': [
    PROFILE_CRUMB,
    SETTINGS_CRUMB,
    { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.nastroyki_privatnosti_b8161b9e') }, path: '/privacy-settings' },
  ],
  '/blocked-users': [PROFILE_CRUMB, SETTINGS_CRUMB, { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.blockedUsers') }, path: '/blocked-users' }],
};

// Информационные/правовые одноуровневые страницы — одна крошка под «Главная».
const INFO_ROUTES = new Set<string>([
  '/app',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/cookies',
  '/disclaimer',
  '/community-rules',
  '/trip-rules',
]);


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

type QuestDetailRoute = { questSlug: string; locale: string | null; path: string };

// #2466: a quest detail lives under two URL contracts — RU `/quests/<city>/<slug>`
// and `/{be|uk|pl|en}/quests/<city>/<slug>` (#2364). The prefixed one is parsed
// by the shared route helper, so both reach the same crumb branch instead of
// the generic segment titleizer («Pl › Questy › 12 › Brest Fortress»).
function resolveQuestDetailRoute(pathname: string | null | undefined): QuestDetailRoute | null {
  const localeRoute = parseQuestLocaleRoute(pathname);
  if (localeRoute) return { questSlug: localeRoute.questSlug, locale: localeRoute.locale, path: localeRoute.path };
  if (!pathname || !pathname.startsWith('/quests/')) return null;
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 3 || parts[1] === 'country') return null;
  return { questSlug: parts[2], locale: null, path: pathname };
}

function toTitleFromSegment(segment: string, path?: string) {
  const cleanedSegment = String(segment ?? '').split('?')[0].split('#')[0];
  const translated = (path ? pageTranslations[path] : undefined) ?? pageTranslations[cleanedSegment];
  const base = typeof translated === 'string'
    ? translated
    : cleanedSegment
        .split('-')
        .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
        .join(' ');

  if (base.length > MAX_BREADCRUMB_LENGTH) {
    return base.slice(0, MAX_BREADCRUMB_LENGTH).trim() + '...';
  }

  return base;
}

function truncateLabel(label: string) {
  const base = String(label ?? '').trim();
  if (!base) return '';
  if (base.length > MAX_BREADCRUMB_LENGTH) {
    return base.slice(0, MAX_BREADCRUMB_LENGTH).trim() + '...';
  }
  return base;
}

function getRootTitle(pathname: string) {
  const root = HEADER_NAV_ITEMS.find((i) => i.path === pathname);
  if (root?.label) return root.label;
  const segment = pathname.replace(/^\//, '').split('/').filter(Boolean)[0] || '';
  if (segment) return toTitleFromSegment(segment);
  return i18nT('shared:hooks.useBreadcrumbModel.puteshestviya_7be089c0');
}

function isBelarusCountryName(value: unknown) {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized.includes('беларус') || normalized.includes('belarus');
}

function getTravelReturnContext(normalizedReturnTo: string, travelData: Travel | null | undefined) {
  const target = splitInternalReturnTarget(normalizedReturnTo);
  // Крошка «Маршруты» остаётся входом в общий каталог. Полный адрес выдачи
  // (страна, спутник, город, текст, сортировка) уходит в «Назад» и в ссылку
  // «К результатам» на статье (#3625).
  if (target.pathname === '/travelsby' && travelData?.countryName && !isBelarusCountryName(travelData.countryName)) {
    return {
      label: truncateLabel(travelData.countryName),
      path: '/search',
      backHref: '/search',
    };
  }

  const rootContext = HEADER_NAV_ITEMS.find((i) => i.path === target.pathname);
  return {
    label: rootContext?.label || toTitleFromSegment(target.pathname.replace(/^\//, '')),
    path: target.pathname || normalizedReturnTo,
    backHref: target.href,
  };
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
  const profileNavigationTitle = PROFILE_CRUMB.label;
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
  const normalizedReturnToParam = returnPath
    ? normalizeInternalReturnPath(returnPath.startsWith('/') ? returnPath : `/${returnPath}`)
    : null;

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

  return useMemo(() => {
    const p = resolvedPathname;
    const isHome = p === '/';

    if (isHome) {
      const pageContextTitle = getRootTitle('/');
      return {
        items: [],
        depth: 1,
        currentTitle: pageContextTitle,
        pageContextTitle,
        backToPath: null,
        showBreadcrumbs: false,
      };
    }

    const parts = p.split('/').filter(Boolean);

    if (parts.length === 2 && parts[0] === 'book-exports') {
      const items = [
        { label: profileNavigationTitle, path: '/profile' },
        { label: exportNavigationTitle, path: '/export' },
        { label: bookJobTitle, path: p },
      ];
      return {
        items,
        depth: items.length + 1,
        currentTitle: bookJobTitle,
        pageContextTitle: profileNavigationTitle,
        backToPath: '/export',
        showBreadcrumbs: true,
      };
    }

    const standaloneLabel = STANDALONE_NESTED_ROUTE_LABELS[p];
    if (standaloneLabel) {
      const label = standaloneLabel();
      return {
        items: [{ label, path: p }],
        depth: 2,
        currentTitle: label,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.glavnaya_6804642b'),
        backToPath: '/',
        showBreadcrumbs: true,
      };
    }

    if (parts.length === 1) {
      const pageContextTitle = getRootTitle(p);

      // Личный кабинет: вложенность через «Профиль» (при необходимости — «Настройки»).
      const cabinetCrumbs = CABINET_ROUTE_CRUMBS[p];
      if (cabinetCrumbs) {
        const currentLabel = cabinetCrumbs[cabinetCrumbs.length - 1]?.label || pageContextTitle;
        const backToPath = cabinetCrumbs.length >= 2 ? cabinetCrumbs[cabinetCrumbs.length - 2].path : '/';

        return {
          items: cabinetCrumbs,
          depth: cabinetCrumbs.length + 1,
          currentTitle: currentLabel,
          pageContextTitle: cabinetCrumbs.length >= 2 ? cabinetCrumbs[0].label : getRootTitle('/'),
          backToPath,
          showBreadcrumbs: true,
        };
      }

      // Одна крошка под «Главная» — информационным/правовым страницам и любому
      // одноуровневому экрану, которого нет в навигации: попасть туда можно
      // только переходом, значит вернуться должно быть куда (#1725). Кабинетные
      // коллекции со своей шапкой сюда не попадают — у них свой «Назад».
      if (INFO_ROUTES.has(p) || needsGlobalBackAffordance(p, hasFilterQuery)) {
        let items: BreadcrumbModelItem[] = [{ label: pageContextTitle, path: p }];
        // #4007: /login?mode=recover is its own named step. /login returns here,
        // before the generic multi-segment trail.
        if (
          p === '/login'
          && Platform.OS === 'web'
          && recoveryShellReady
          && isLoginRecoveryMode(loginModeParam)
        ) {
          const preserved = {
            redirect: loginRedirectParam,
            intent: loginIntentParam,
            subject: loginSubjectParam,
            choose: loginChooseParam,
          };
          items = [
            { ...items[0], path: loginRecoveryBreadcrumbHref(loginRawRecoverySearch, false) ?? loginScreenHref(preserved, false) },
            {
              label: i18nT('authStatic:passwordRecovery.title'),
              path: loginRecoveryBreadcrumbHref(loginRawRecoverySearch, true) ?? loginScreenHref(preserved, true),
            },
          ];
        }
        const currentTitle = items[items.length - 1]?.label || pageContextTitle;
        const parent = items.length >= 2 ? items[items.length - 2] : undefined;
        return {
          items,
          depth: items.length + 1,
          currentTitle,
          pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.glavnaya_6804642b'),
          backToPath: parent?.path ?? '/',
          showBreadcrumbs: true,
        };
      }

      // Кабинетные коллекции: крошек нет (на desktop свои у экрана), а «←» на
      // телефоне ведёт в «Профиль».
      if (COLLECTION_PATHS.has(p)) {
        return {
          items: [],
          depth: 1,
          currentTitle: pageContextTitle,
          pageContextTitle,
          backToPath: PROFILE_CRUMB.path ?? '/profile',
          showBreadcrumbs: false,
        };
      }

      // Разделы навигации без параметров крошек не показывают: их идентичность
      // уже несут меню и нижний док.
      return {
        items: [],
        depth: 1,
        currentTitle: pageContextTitle,
        pageContextTitle,
        backToPath: '/',
        showBreadcrumbs: false,
      };
    }

    const isTravelUpsert = parts[0] === 'travel' && parts.length === 2;
    if (isTravelUpsert) {
      const currentLabel = parts[1] === 'new'
        ? pageTranslations.new
        : i18nT('travel:components.travel.UpsertTravel.redaktirovat_puteshestvie_de5a1d0f');
      const items: BreadcrumbModelItem[] = [
        { label: pageTranslations.travel, path: '/metravel' },
        { label: currentLabel, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: currentLabel,
        pageContextTitle: pageTranslations.travel,
        backToPath: '/metravel',
        showBreadcrumbs: true,
      };
    }

    if (p.startsWith('/travels/') && normalizedReturnToParam) {
      const returnContext = getTravelReturnContext(normalizedReturnToParam, travelData);

      if (travelSlug && !travelData?.name) {
        return {
          items: [],
          depth: 1,
          currentTitle: returnContext.label,
          pageContextTitle: returnContext.label,
          backToPath: returnContext.backHref,
          showBreadcrumbs: false,
        };
      }
      const travelTitle = truncateLabel(String(travelData?.name || toTitleFromSegment(parts[parts.length - 1] || '')));

      const items: BreadcrumbModelItem[] = [
        { label: returnContext.label, path: returnContext.path },
        { label: travelTitle, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: travelTitle,
        pageContextTitle: returnContext.label,
        backToPath: returnContext.backHref,
        showBreadcrumbs: true,
      };
    }

    const isUserProfile = p.startsWith('/user/') && parts.length >= 2 && parts[0] === 'user';
    if (isUserProfile) {
      const userName = userProfileName || i18nT('sharedStatic:breadcrumb.profileFallback');
      const userTitle = truncateLabel(userName);

      const items: BreadcrumbModelItem[] = [
        { label: userTitle, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: userTitle,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.glavnaya_6804642b'),
        backToPath: '/',
        showBreadcrumbs: true,
      };
    }

    const isArticleDetails = parts[0] === 'article' && parts.length >= 2;
    if (isArticleDetails) {
      const currentLabel = articleTitle || i18nT('sharedStatic:breadcrumb.articleFallback');
      const items: BreadcrumbModelItem[] = [
        { label: i18nT('shared:hooks.useBreadcrumbModel.stati_ffeec651'), path: '/articles' },
        { label: currentLabel, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: currentLabel,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.stati_ffeec651'),
        backToPath: '/articles',
        showBreadcrumbs: true,
      };
    }

    if (p === '/trips/plan/create') {
      const myTripsLabel = i18nT('shared:hooks.useBreadcrumbModel.moi_poezdki_39aebae0');
      const currentTitle = i18nT('tripsStatic:seo.createTitle');
      const items = [
        { label: i18nT('shared:hooks.useBreadcrumbModel.poezdki_e2cdc063'), path: '/trips' },
        { label: myTripsLabel, path: '/trips/my' },
        { label: currentTitle, path: p },
      ];
      return {
        items,
        depth: items.length + 1,
        currentTitle,
        pageContextTitle: myTripsLabel,
        backToPath: '/trips/my',
        showBreadcrumbs: true,
      };
    }

    const isPlannedTripDetails =
      parts[0] === 'trips' && parts[1] === 'plan' && parts.length >= 3 && parts[2] !== 'create';
    if (isPlannedTripDetails) {
      const currentLabel = truncateLabel(plannedTripData?.title || i18nT('sharedStatic:breadcrumb.tripFallback'));
      const items: BreadcrumbModelItem[] = [
        PROFILE_CRUMB,
        { label: i18nT('shared:hooks.useBreadcrumbModel.moi_poezdki_39aebae0'), path: '/trips/my' },
        { label: currentLabel, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: currentLabel,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.profil_6d96d80b'),
        backToPath: '/trips/my',
        showBreadcrumbs: true,
      };
    }

    const isPublicTripDetails =
      parts[0] === 'trips' && parts.length >= 2 && Number.isFinite(Number(parts[1]));
    if (isPublicTripDetails) {
      const currentLabel = truncateLabel(publicTripData?.title || i18nT('sharedStatic:breadcrumb.tripFallback'));
      const items: BreadcrumbModelItem[] = [
        { label: i18nT('shared:hooks.useBreadcrumbModel.poezdki_e2cdc063'), path: '/trips' },
        { label: currentLabel, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: currentLabel,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.poezdki_e2cdc063'),
        backToPath: '/trips',
        showBreadcrumbs: true,
      };
    }

    if (p === '/trips/my') {
      const items: BreadcrumbModelItem[] = [
        { label: i18nT('shared:hooks.useBreadcrumbModel.poezdki_e2cdc063'), path: '/trips' },
        { label: i18nT('shared:hooks.useBreadcrumbModel.moi_poezdki_39aebae0'), path: '/trips/my' },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: i18nT('shared:hooks.useBreadcrumbModel.moi_poezdki_39aebae0'),
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.poezdki_e2cdc063'),
        backToPath: '/trips',
        showBreadcrumbs: true,
      };
    }

    // #4392: страница занятия — «Игры и викторины › <название>»; название не угадывается из
    // slug («Quiz Belarus»). Пока экран его не объявил (загрузка, «не найдено», серверный HTML),
    // остаётся одна крошка раздела.
    if (isGameActivityPath) {
      const gamesLabel = i18nT('gamesStatic:title');
      const title = gameActivityTitle && gameActivityTitle !== gamesLabel ? truncateLabel(gameActivityTitle) : '';
      const items: BreadcrumbModelItem[] = [
        { label: gamesLabel, path: '/games' },
        ...(title ? [{ label: title, path: p }] : []),
      ];
      return {
        items,
        depth: items.length + 1,
        currentTitle: title || gamesLabel,
        pageContextTitle: gamesLabel,
        backToPath: '/games',
        showBreadcrumbs: true,
      };
    }

    // Static /quests/<segment> landings that are not cities — without this the
    // city branch below titleizes the raw segment into «Scenario».
    if (p === '/quests/scenario') {
      const label = truncateLabel(i18nT('quests:screens.tabs.QuestScenarioScreen.breadcrumb'));
      const items = [
        { label: i18nT('shared:hooks.useBreadcrumbModel.kvesty_91edef10'), path: '/quests' },
        { label, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: label,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.kvesty_91edef10'),
        backToPath: '/quests',
        showBreadcrumbs: true,
      };
    }

    const isQuestCountryLanding =
      parts[0] === 'quests' && parts[1] === 'country' && parts.length === 3;
    if (isQuestCountryLanding) {
      const countryLabel = truncateLabel(questCountryName || toTitleFromSegment(parts[2]));
      const items = [
        { label: i18nT('shared:hooks.useBreadcrumbModel.kvesty_91edef10'), path: '/quests' },
        { label: countryLabel, path: p },
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: countryLabel,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.kvesty_91edef10'),
        backToPath: '/quests',
        showBreadcrumbs: true,
      };
    }

    const isQuestCityLanding = p.startsWith('/quests/') && parts.length === 2;
    if (isQuestCityLanding) {
      // No real city name yet (SSG, pending or uncached offline): omit the whole
      // city segment instead of rendering an empty crumb or a raw URL alias.
      const cityLabel = truncateLabel(questCityName);
      const questsLabel = i18nT('shared:hooks.useBreadcrumbModel.kvesty_91edef10');
      const items = [
        {
          label: questsLabel,
          path: '/quests',
          ...(activeLocale === 'pl' ? {
            navigationAccessibilityLabel: t('navigation:components.layout.HeaderContextBar.goToQuestCatalog'),
          } : {}),
        },
        ...(cityLabel ? [{ label: cityLabel, path: p }] : []),
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: cityLabel || questsLabel,
        pageContextTitle: i18nT('shared:hooks.useBreadcrumbModel.kvesty_91edef10'),
        backToPath: '/quests',
        showBreadcrumbs: true,
      };
    }

    if (questDetailRoute) {
      // Only the real title: until the bundle arrives the quest crumb is omitted,
      // never guessed from the slug («Minsk Cmok»), as on the city landing.
      const questTitle = truncateLabel(questApiTitle);
      const questsLabel = i18nT('shared:hooks.useBreadcrumbModel.kvesty_91edef10');
      // #3217: «Quests» and «Back» of a translated detail lead to its locale hub.
      const catalogPath = questDetailRoute.locale
        ? localizeQuestCatalogHref('/quests', questDetailRoute.locale as SupportedLocale)
        : '/quests';
      const items = [
        { label: questsLabel, path: catalogPath },
        ...(questTitle ? [{ label: questTitle, path: questDetailRoute.path }] : []),
      ];

      return {
        items,
        depth: items.length + 1,
        currentTitle: questTitle || questsLabel,
        pageContextTitle: questsLabel,
        backToPath: catalogPath,
        showBreadcrumbs: true,
        // The quest screen's graph carries the page's one BreadcrumbList with
        // its canonical locale URL and replaces the SSG copy on hand-over.
        structuredDataOwnedByScreen: true,
      };
    }

    const computed: BreadcrumbModelItem[] = [];
    parts.forEach((part, index) => {
      if (part === 'travels') return;

      const path = part === 'travel' ? '/metravel' : '/' + parts.slice(0, index + 1).join('/');
      const label = toTitleFromSegment(part, path);
      computed.push({ label, path });
    });

    // #2948: название книги не угадывается из слага («Poland Castles») — как у квестов (#2466).
    // Оно стоит в h1 страницы; каталог в шапку не тянем ради стартового бюджета JS, поэтому
    // последняя крошка — нейтральная «Книга»: «Книги» остаются ссылкой, «назад» ведёт в каталог.
    if (p.startsWith('/books/') && computed.length > 1) {
      if (booksBackHref !== '/books') computed[0].navigationPath = booksBackHref;
      computed.splice(1, computed.length - 1, { label: i18nT('sharedStatic:breadcrumb.bookFallback'), path: p });
    }

    // Заголовок статьи в шапке — только реальное название. Пока данных нет
    // (загрузка) или путешествие не найдено, слаг-сегмент показывать нельзя:
    // на 404-ветке в шапке оставалась транслитерация вида «Gde Kupatsia Pod...».
    const isTravelDetails = p.startsWith('/travels/');
    if (isTravelDetails && computed.length > 0) {
      const lastIdx = computed.length - 1;
      computed[lastIdx] = {
        ...computed[lastIdx],
        label: travelData?.name
          ? truncateLabel(String(travelData.name))
          : i18nT('sharedStatic:breadcrumb.travelFallback'),
      };
    }

    if (computed.length === 0) {
      const pageContextTitle = getRootTitle('/');
      return {
        items: [],
        depth: 1,
        currentTitle: pageContextTitle,
        pageContextTitle,
        backToPath: null,
        showBreadcrumbs: false,
      };
    }

    const currentTitle = computed[computed.length - 1].label;
    const parent = computed[computed.length - 2];
    const backToPath = parent?.navigationPath ?? parent?.path ?? '/';

    const rootContext = HEADER_NAV_ITEMS.find((i) => i.path === '/' + (parts[0] || ''));
    const pageContextTitle = rootContext?.label || getRootTitle('/');

    return {
      items: computed,
      depth: computed.length + 1,
      currentTitle,
      pageContextTitle,
      backToPath,
      showBreadcrumbs: computed.length >= 1,
    };
  }, [activeLocale, t, booksBackHref, bookJobTitle, exportNavigationTitle, profileNavigationTitle, resolvedPathname, hasFilterQuery, normalizedReturnToParam, travelData, travelSlug, questApiTitle, questDetailRoute, questCityName, isGameActivityPath, gameActivityTitle, questCountryName, userProfileName, articleTitle, plannedTripData, publicTripData, recoveryShellReady, loginRedirectParam, loginIntentParam, loginSubjectParam, loginChooseParam, loginModeParam, loginRawRecoverySearch]);
}

export default useBreadcrumbModel;
