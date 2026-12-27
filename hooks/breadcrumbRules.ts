import type { Travel } from '@/types/types';
import { COLLECTION_PATHS, needsGlobalBackAffordance } from '@/components/layout/topLevelSections';
import { normalizeInternalReturnPath } from '@/utils/navigationReturnPath';
import { isLoginRecoveryMode, loginRecoveryBreadcrumbHref, loginScreenHref } from '@/utils/loginRecoveryRoute';
import { splitInternalReturnTarget } from '@/utils/catalogResultsHref';
import { parseQuestLocaleRoute } from '@/utils/questLocalePath';
import { localizeQuestCatalogHref } from '@/utils/questLocaleHubs';
import type { SupportedLocale } from '@/i18n/config';
import { getFixedTranslator } from '@/i18n';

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

const cabinetRouteCrumbs = (locale: SupportedLocale): Record<string, BreadcrumbModelItem[]> => {
  const i18nT = getFixedTranslator(locale);
  const PROFILE_CRUMB: BreadcrumbModelItem = { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.profil_6d96d80b') }, path: '/profile' };
  const SETTINGS_CRUMB: BreadcrumbModelItem = { get label() { return i18nT('sharedStatic:hooks.useBreadcrumbModel.nastroyki_ef971c38') }, path: '/settings' };

  // Одноуровневые страницы личного кабинета БЕЗ собственной шапки — крошки строятся
  // через «Профиль» (при необходимости — ещё и через «Настройки»).
  // Экраны с собственной шапкой (ProfileCollectionHeader): /favorites, /history,
  // /calendar — здесь НЕ перечислены, чтобы не было двойной шапки
  // (на desktop их бар подавляется через COLLECTION_PATHS в
  // components/layout/topLevelSections.ts, на телефоне «←» и заголовок — у бара).
  // /userpoints свою шапку убрал — крошки «Профиль › Мои точки» показывает бар.
  return {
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


type QuestDetailRoute = { questSlug: string; locale: string | null; path: string };

// #2466: a quest detail lives under two URL contracts — RU `/quests/<city>/<slug>`
// and `/{be|uk|pl|en}/quests/<city>/<slug>` (#2364). The prefixed one is parsed
// by the shared route helper, so both reach the same crumb branch instead of
// the generic segment titleizer («Pl › Questy › 12 › Brest Fortress»).
export function resolveQuestDetailRoute(pathname: string | null | undefined): QuestDetailRoute | null {
  const localeRoute = parseQuestLocaleRoute(pathname);
  if (localeRoute) return { questSlug: localeRoute.questSlug, locale: localeRoute.locale, path: localeRoute.path };
  if (!pathname || !pathname.startsWith('/quests/')) return null;
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 3 || parts[1] === 'country') return null;
  return { questSlug: parts[2], locale: null, path: pathname };
}

function toTitleFromSegment(context: BreadcrumbContext, segment: string, path?: string) {
  const cleanedSegment = String(segment ?? '').split('?')[0].split('#')[0];
  const translated = (path ? context.pageLabels[path] : undefined) ?? context.pageLabels[cleanedSegment];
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

export function truncateLabel(label: string) {
  const base = String(label ?? '').trim();
  if (!base) return '';
  if (base.length > MAX_BREADCRUMB_LENGTH) {
    return base.slice(0, MAX_BREADCRUMB_LENGTH).trim() + '...';
  }
  return base;
}

function getRootTitle(context: BreadcrumbContext, pathname: string) {
  const i18nT = getFixedTranslator(context.activeLocale);
  const root = context.navigationLabels.find((i) => i.path === pathname);
  if (root?.label) return root.label;
  const segment = pathname.replace(/^\//, '').split('/').filter(Boolean)[0] || '';
  if (segment) return toTitleFromSegment(context, segment);
  return i18nT('shared:hooks.useBreadcrumbModel.puteshestviya_7be089c0');
}

function isBelarusCountryName(value: unknown) {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized.includes('беларус') || normalized.includes('belarus');
}

function getTravelReturnContext(context: BreadcrumbContext, normalizedReturnTo: string, travelData: Travel | null | undefined) {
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

  const rootContext = context.navigationLabels.find((i) => i.path === target.pathname);
  return {
    label: rootContext?.label || toTitleFromSegment(context, target.pathname.replace(/^\//, '')),
    path: target.pathname || normalizedReturnTo,
    backHref: target.href,
  };
}

export type BreadcrumbContext = {
  resolvedPathname: string;
  isWeb: boolean;
  activeLocale: SupportedLocale;
  // Translated label registries are caller inputs, not hidden global dependencies.
  navigationLabels: readonly { path: string; label: string }[];
  pageLabels: Readonly<Record<string, string>>;
  standaloneLabels: Readonly<Record<string, () => string>>;
  bookJobTitle: string;
  exportNavigationTitle: string;
  profileNavigationTitle: string;
  questCatalogAccessibilityLabel: () => string;
  booksBackHref: string;
  hasFilterQuery: boolean;
  returnPath: string;
  travelData: Travel | null;
  travelSlug: string | null;
  questApiTitle: string;
  questDetailRoute: QuestDetailRoute | null;
  questCityName: string;
  isGameActivityPath: boolean;
  gameActivityTitle: string;
  questCountryName: string;
  userProfileName: string;
  articleTitle: string;
  plannedTripData?: { title: string } | null;
  publicTripData?: { title: string } | null;
  recoveryShellReady: boolean;
  loginRedirectParam: string;
  loginIntentParam: string;
  loginSubjectParam: string;
  loginChooseParam: string;
  loginModeParam: string;
  loginRawRecoverySearch: string;
};

type RuleContext = BreadcrumbContext & { p: string; parts: string[]; normalizedReturnToParam: string | null }
type BreadcrumbRule = (context: RuleContext) => BreadcrumbModel | undefined;

const rootRules = (context: RuleContext): BreadcrumbModel | undefined => {
  const i18nT = getFixedTranslator(context.activeLocale);
  const { p, parts, profileNavigationTitle, exportNavigationTitle, bookJobTitle, hasFilterQuery, isWeb, recoveryShellReady, loginModeParam, loginRedirectParam, loginIntentParam, loginSubjectParam, loginChooseParam, loginRawRecoverySearch } = context;
  const isHome = p === '/';

  if (isHome) {
    const pageContextTitle = getRootTitle(context, '/');
    return {
      items: [],
      depth: 1,
      currentTitle: pageContextTitle,
      pageContextTitle,
      backToPath: null,
      showBreadcrumbs: false,
    };
  }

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

  const standaloneLabel = context.standaloneLabels[p];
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
    const pageContextTitle = getRootTitle(context, p);

    // Личный кабинет: вложенность через «Профиль» (при необходимости — «Настройки»).
    const cabinetCrumbs = cabinetRouteCrumbs(context.activeLocale)[p];
    if (cabinetCrumbs) {
      const currentLabel = cabinetCrumbs[cabinetCrumbs.length - 1]?.label || pageContextTitle;
      const backToPath = cabinetCrumbs.length >= 2 ? cabinetCrumbs[cabinetCrumbs.length - 2].path : '/';

      return {
        items: cabinetCrumbs,
        depth: cabinetCrumbs.length + 1,
        currentTitle: currentLabel,
        pageContextTitle: cabinetCrumbs.length >= 2 ? cabinetCrumbs[0].label : getRootTitle(context, '/'),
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
        && isWeb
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
        backToPath: '/profile',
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
  return undefined;
};

const detailRules = (context: RuleContext): BreadcrumbModel | undefined => {
  const i18nT = getFixedTranslator(context.activeLocale);
  const { p, parts, normalizedReturnToParam, travelData, travelSlug, userProfileName, articleTitle, plannedTripData, publicTripData } = context;
  const isTravelUpsert = parts[0] === 'travel' && parts.length === 2;
  if (isTravelUpsert) {
    const currentLabel = parts[1] === 'new'
      ? context.pageLabels.new
      : i18nT('travel:components.travel.UpsertTravel.redaktirovat_puteshestvie_de5a1d0f');
    const items: BreadcrumbModelItem[] = [
      { label: context.pageLabels.travel, path: '/metravel' },
      { label: currentLabel, path: p },
    ];

    return {
      items,
      depth: items.length + 1,
      currentTitle: currentLabel,
      pageContextTitle: context.pageLabels.travel,
      backToPath: '/metravel',
      showBreadcrumbs: true,
    };
  }

  if (p.startsWith('/travels/') && normalizedReturnToParam) {
    const returnContext = getTravelReturnContext(context, normalizedReturnToParam, travelData);

    if (travelSlug && !travelData?.name) {
      return {
        items: [],
        depth: 1,
        currentTitle: returnContext.label,
        pageContextTitle: returnContext.label,
        backToPath: returnContext.backHref,
        showBreadcrumbs: false,
        structuredDataOwnedByScreen: true,
      };
    }
    const travelTitle = truncateLabel(String(travelData?.name || toTitleFromSegment(context, parts[parts.length - 1] || '')));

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
      structuredDataOwnedByScreen: true,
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
      { label: i18nT('sharedStatic:hooks.useBreadcrumbModel.profil_6d96d80b'), path: '/profile' },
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
  return undefined;
};

const gameAndQuestRules = (context: RuleContext): BreadcrumbModel | undefined => {
  const i18nT = getFixedTranslator(context.activeLocale);
  const { p, parts, isGameActivityPath, gameActivityTitle, questCountryName, questCityName, activeLocale, questCatalogAccessibilityLabel, questDetailRoute, questApiTitle } = context;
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
    const countryLabel = truncateLabel(questCountryName || toTitleFromSegment(context, parts[2]));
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
          navigationAccessibilityLabel: questCatalogAccessibilityLabel(),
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
  return undefined;
};

const fallbackRule = (context: RuleContext): BreadcrumbModel => {
  const i18nT = getFixedTranslator(context.activeLocale);
  const { p, parts, booksBackHref, travelData } = context;
  const computed: BreadcrumbModelItem[] = [];
  parts.forEach((part, index) => {
    if (part === 'travels') return;

    const path = part === 'travel' ? '/metravel' : '/' + parts.slice(0, index + 1).join('/');
    const label = toTitleFromSegment(context, part, path);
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
    const pageContextTitle = getRootTitle(context, '/');
    return {
      items: [],
      depth: 1,
      currentTitle: pageContextTitle,
      pageContextTitle,
      backToPath: null,
      showBreadcrumbs: false,
      ...(isTravelDetails ? { structuredDataOwnedByScreen: true } : {}),
    };
  }

  const currentTitle = computed[computed.length - 1].label;
  const parent = computed[computed.length - 2];
  const backToPath = parent?.navigationPath ?? parent?.path ?? '/';

  const rootContext = context.navigationLabels.find((i) => i.path === '/' + (parts[0] || ''));
  const pageContextTitle = rootContext?.label || getRootTitle(context, '/');

  return {
    items: computed,
    depth: computed.length + 1,
    currentTitle,
    pageContextTitle,
    backToPath,
    showBreadcrumbs: computed.length >= 1,
    // Article breadcrumbs and their canonical country graph belong to the screen.
    ...(isTravelDetails ? { structuredDataOwnedByScreen: true } : {}),
  };
};

/** Ordered route groups, independent of React/router/query subscriptions. */
const RULE_GROUPS: readonly BreadcrumbRule[] = [rootRules, detailRules, gameAndQuestRules];

export function buildBreadcrumbModel(context: BreadcrumbContext): BreadcrumbModel {
  const p = context.resolvedPathname;
  const returnPath = context.returnPath.trim();
  const normalizedReturnToParam = returnPath
    ? normalizeInternalReturnPath(returnPath.startsWith('/') ? returnPath : `/${returnPath}`)
    : null;
  const input: RuleContext = { ...context, p, parts: p.split('/').filter(Boolean), normalizedReturnToParam };
  for (const rule of RULE_GROUPS) {
    const model = rule(input);
    if (model) return model;
  }
  return fallbackRule(input);
}
