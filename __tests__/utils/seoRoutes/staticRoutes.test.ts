import { GAME_CATEGORY_SLUGS } from '@/components/games/gameActivityAddress';
import { getMapSeoDescription, getMapSeoTitle } from '@/constants/mapSeo';
import { translate } from '@/i18n';
import { resources } from '@/i18n/resources';
import { ADVENT_OG_IMAGE_PATH } from '@/components/advent/adventOgImage';
import { MAP_OG_IMAGE_PATH, QUESTS_OG_IMAGE_PATH } from '@/utils/seo';
import { listStaticRouteSeo, listStaticRoutes, resolveStaticRouteSeo, STATIC_ROUTE_SEO } from '@/utils/seoRoutes/staticRoutes';

const t = (key: string) => `[${key}]`;

describe('utils/seoRoutes/staticRoutes (#2740)', () => {
  it('resolves every route with a non-empty title, description and image', () => {
    for (const seo of listStaticRouteSeo(t)) {
      expect(seo.title.trim()).not.toBe('');
      expect(seo.description.trim()).not.toBe('');
      expect(seo.imagePath.startsWith('/')).toBe(true);
      expect(seo.canonicalRoute.startsWith('/')).toBe(true);
    }
  });

  it('keeps routes unique and the historical STATIC_PAGES set', () => {
    const routes = listStaticRoutes();
    expect(new Set(routes).size).toBe(routes.length);
    expect(routes).toEqual([
      '/', '/about', '/become-author', '/contact', '/search', '/map', '/articles', '/places', '/article',
      '/roulette', '/advent', '/games', '/favorites', '/privacy', '/cookies', '/login', '/registration', '/register',
      '/accountconfirmation', '/set-password', '/subscribe/confirm', '/subscribe/unsubscribe', '/travelsby',
      '/quests', '/quests/scenario', '/history', '/messages', '/export', '/metravel', '/profile', '/settings',
      '/subscriptions', '/quests/map', '/userpoints', '/app-stats',
    ]);
  });

  it.each(GAME_CATEGORY_SLUGS)('resolves category %s without creating a root-derived static shell', category => {
    const route = `/games/${category}`;
    expect(listStaticRoutes()).not.toContain(route);
    expect(resolveStaticRouteSeo(route, t)).toMatchObject({
      title: `[gamesStatic:categories.${category}.title]`,
      description: `[gamesStatic:categories.${category}.description]`,
      canonicalRoute: route,
    });
  });

  it('reads i18n keys through the injected translator', () => {
    expect(resolveStaticRouteSeo('/', t)).toMatchObject({
      title: '[seoStatic:root.home.title]',
      description: '[seoStatic:root.home.description]',
      imagePath: '/og-home.jpg',
      imageWidth: 1200,
      imageHeight: 630,
    });
    expect(resolveStaticRouteSeo('/become-author', t)?.breadcrumb).toBe('[homeStatic:becomeAuthor.title]');
  });

  it('keeps the general catalog title aligned with the neutral heading in all locales', () => {
    expect(resolveStaticRouteSeo('/search', t)?.title).toBe('[seoStatic:root.search.title]');
    for (const { seoStatic } of Object.values(resources)) {
      const heading = seoStatic['search.heading'];
      expect(heading).not.toMatch(/Белару[сш]|Білорус|Białorus|Belarus/i);
      expect(seoStatic['root.search.title']).toBe(`${heading} | MeTravel`);
    }
    expect(resolveStaticRouteSeo('/travelsby', t)?.title).toContain('Беларуси');
  });

  it('throws when a required translation is empty', () => {
    expect(() => resolveStaticRouteSeo('/', () => '')).toThrow(/seoStatic:root.home.title/);
  });

  it('keeps /register canonical on /registration and private pages noindex', () => {
    expect(resolveStaticRouteSeo('/register', t)?.canonicalRoute).toBe('/registration');
    const noindex = STATIC_ROUTE_SEO.filter((entry) => entry.robots).map((entry) => `${entry.route}=${entry.robots}`);
    expect(noindex).toEqual([
      '/articles=noindex, nofollow', '/places=noindex, follow', '/article=noindex, nofollow',
      '/favorites=noindex, nofollow', '/cookies=noindex, nofollow', '/login=noindex, nofollow',
      '/registration=noindex, nofollow', '/register=noindex, nofollow', '/accountconfirmation=noindex, nofollow',
      '/set-password=noindex, nofollow', '/subscribe/confirm=noindex, nofollow',
      '/subscribe/unsubscribe=noindex, nofollow', '/history=noindex, nofollow', '/messages=noindex, nofollow',
      '/export=noindex, nofollow', '/metravel=noindex, nofollow', '/profile=noindex, nofollow',
      '/settings=noindex, nofollow', '/subscriptions=noindex, nofollow', '/quests/map=noindex, nofollow',
      '/userpoints=noindex, nofollow', '/app-stats=noindex, nofollow',
    ]);
  });

  // #2938: the static /map head and the runtime head read one pair of keys,
  // and the static H1 is the runtime MapPageHeading text.
  it('serves /map from the runtime map SEO keys', () => {
    const map = resolveStaticRouteSeo('/map', translate);
    expect(map).toMatchObject({ title: getMapSeoTitle(), description: getMapSeoDescription() });
    expect(map?.title).toContain('Беларуси');
    expect(map?.title).toMatch(/ \| MeTravel$/);
    expect(map?.h1).toBe(map?.title.replace(/ \| MeTravel$/, ''));
  });

  // Messengers read only the static head: a route whose runtime head has its own
  // cover must carry the same 1200×630 file here, or Telegram shows the square
  // logo stretched to full width (/advent, 01.12.2026).
  it.each([
    ['/map', MAP_OG_IMAGE_PATH],
    ['/advent', ADVENT_OG_IMAGE_PATH],
    ['/quests', QUESTS_OG_IMAGE_PATH],
    ['/quests/scenario', QUESTS_OG_IMAGE_PATH],
  ])('static head of %s uses the runtime social cover', (route, imagePath) => {
    expect(resolveStaticRouteSeo(route, t)).toMatchObject({ imagePath, imageWidth: 1200, imageHeight: 630 });
  });

  it('returns null for unknown routes', () => {
    expect(resolveStaticRouteSeo('/nope', t)).toBeNull();
  });
});
