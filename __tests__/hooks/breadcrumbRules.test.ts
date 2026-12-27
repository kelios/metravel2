import { buildBreadcrumbModel, resolveQuestDetailRoute, type BreadcrumbContext } from '@/hooks/breadcrumbRules';
import { i18n, translate as i18nT, type SupportedLocale } from '@/i18n';
import { HEADER_NAV_ITEMS } from '@/constants/headerNavigation';
import { pageTranslations, STANDALONE_NESTED_ROUTE_LABELS } from '@/hooks/breadcrumbRouteLabels';
import type { Travel } from '@/types/types';

const context = (resolvedPathname: string, activeLocale: SupportedLocale, extra: Partial<BreadcrumbContext> = {}): BreadcrumbContext => ({
  resolvedPathname, activeLocale, isWeb: true, navigationLabels: HEADER_NAV_ITEMS, pageLabels: pageTranslations,
  standaloneLabels: STANDALONE_NESTED_ROUTE_LABELS,
  bookJobTitle: i18nT('export:components.export.BookJob.title'),
  exportNavigationTitle: i18nT('navigationStatic:breadcrumb.export'),
  profileNavigationTitle: i18nT('sharedStatic:hooks.useBreadcrumbModel.profil_6d96d80b'),
  questCatalogAccessibilityLabel: () => i18nT('navigation:components.layout.HeaderContextBar.goToQuestCatalog'),
  booksBackHref: '/books', hasFilterQuery: false, returnPath: '',
  travelData: null, travelSlug: null, questApiTitle: '', questDetailRoute: resolveQuestDetailRoute(resolvedPathname),
  questCityName: '', questCountryName: '', isGameActivityPath: false, gameActivityTitle: '',
  userProfileName: '', articleTitle: '', recoveryShellReady: false, loginRedirectParam: '',
  loginIntentParam: '', loginSubjectParam: '', loginChooseParam: '', loginModeParam: '', loginRawRecoverySearch: '',
  ...extra,
});

describe('ordered breadcrumb route rules independent of React/router', () => {
  afterAll(async () => { await i18n.changeLanguage('ru'); });

  it.each(['ru', 'be', 'uk', 'pl', 'en'] as const)('preserves canonical route precedence and localized labels (%s)', async locale => {
    await i18n.changeLanguage(locale);
    const home = buildBreadcrumbModel(context('/', locale));
    expect(home).toMatchObject({ items: [], backToPath: null, showBreadcrumbs: false });
    expect(buildBreadcrumbModel(context('/search', locale, { hasFilterQuery: true })).backToPath).toBe('/');
    const profile = buildBreadcrumbModel(context('/privacy-settings', locale));
    expect(profile.items.map(item => item.path)).toEqual(['/profile', '/settings', '/privacy-settings']);
    expect(profile.backToPath).toBe('/settings');
    const trip = buildBreadcrumbModel(context('/trips/plan/create', locale));
    expect(trip.items.map(item => item.path)).toEqual(['/trips', '/trips/my', '/trips/plan/create']);
    expect(trip.currentTitle).toBe(i18nT('tripsStatic:seo.createTitle'));
    expect(buildBreadcrumbModel(context('/trips/plan/59', locale, { plannedTripData: { title: 'Synthetic trip' } })).currentTitle)
      .toBe('Synthetic trip');
    const article = buildBreadcrumbModel(context('/article/123', locale));
    expect(article.currentTitle).toBe(i18nT('sharedStatic:breadcrumb.articleFallback'));
    expect(article.backToPath).toBe('/articles');
    const quest = buildBreadcrumbModel(context('/pl/quests/12/quest-slug', locale, { questApiTitle: 'Real quest title' }));
    expect(quest.items.at(-1)).toEqual({ label: 'Real quest title', path: '/pl/quests/12/quest-slug' });
    expect(quest.structuredDataOwnedByScreen).toBe(true);
    const game = buildBreadcrumbModel(context('/games/synthetic', locale, { isGameActivityPath: true }));
    expect(game.items).toEqual([{ path: '/games', label: i18nT('gamesStatic:title') }]);
  });

  it('keeps canonical travel crumb distinct from filtered Back; rejects external return targets', async () => {
    await i18n.changeLanguage('ru');
    const travelData = { name: 'Loaded travel', countryName: 'Polska' } as Travel;
    const good = buildBreadcrumbModel(context('/travels/sample', 'ru', {
      returnPath: '/search?categoryTravelAddress=33,43#results', travelSlug: 'sample', travelData,
    }));
    expect(good.items.map(item => item.path)).toEqual(['/search', '/travels/sample']);
    expect(good.backToPath).toBe('/search?categoryTravelAddress=33,43');
    expect(good.structuredDataOwnedByScreen).toBe(true);
    const bad = buildBreadcrumbModel(context('/travels/sample', 'ru', { returnPath: '//outside.test', travelSlug: 'sample' }));
    expect(bad.backToPath).toBe('/');
    expect(bad.structuredDataOwnedByScreen).toBe(true);
    expect(bad.currentTitle).toBe(i18nT('sharedStatic:breadcrumb.travelFallback'));
  });

  it('preserves direct and loading article Back context while leaving schema to the article', () => {
    const direct = buildBreadcrumbModel(context('/travels/sample', 'ru', { travelData: { name: 'Loaded travel' } as Travel }));
    expect(direct).toMatchObject({ currentTitle: 'Loaded travel', backToPath: '/', showBreadcrumbs: true, structuredDataOwnedByScreen: true });
    const loading = buildBreadcrumbModel(context('/travels/sample', 'ru', { travelSlug: 'sample', returnPath: '/search?countries=160' }));
    expect(loading).toMatchObject({ items: [], backToPath: '/search?countries=160', showBreadcrumbs: false, structuredDataOwnedByScreen: true });
    expect(buildBreadcrumbModel(context('/travel/42', 'ru')).structuredDataOwnedByScreen).toBeUndefined();
    expect(buildBreadcrumbModel(context('/article/123', 'ru')).structuredDataOwnedByScreen).toBeUndefined();
  });

  it('does not infer book/quest titles before the data owner loads', async () => {
    await i18n.changeLanguage('ru');
    const book = buildBreadcrumbModel(context('/books/synthetic-slug', 'ru', { booksBackHref: '/books?theme=castle' }));
    expect(book.currentTitle).toBe(i18nT('sharedStatic:breadcrumb.bookFallback'));
    expect(book.backToPath).toBe('/books?theme=castle');
    const city = buildBreadcrumbModel(context('/quests/minsk', 'ru'));
    expect(city.items.map(item => item.path)).toEqual(['/quests']);
  });
});
