import { i18n, translate } from '@/i18n';
import { notFoundRouteMetadata, routeMetadata, staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata';

describe('utils/seoRoutes/routeMetadata (#2740)', () => {
  it('expands a static table route into absolute canonical, og:url and the default 1200×630 cover', () => {
    const metadata = staticRouteMetadata('/register');
    expect(metadata.robots).toBe('noindex, nofollow');
    expect(metadata.alternates?.canonical).toMatch(/^https:\/\/[^/]+\/registration$/);
    expect(metadata.openGraph.url).toBe(metadata.alternates?.canonical);
    expect(metadata.openGraph.images?.[0]).toMatchObject({ url: expect.stringMatching(/^https:\/\/[^/]+\/og\/default\.png$/), width: 1200, height: 630 });
    expect(metadata.openGraph.locale).toBeTruthy();
    expect(metadata.twitter.card).toBe('summary_large_image');
  });

  it('normalizes a relative image path the same way for ad-hoc routes', () => {
    const metadata = routeMetadata({ title: 'T | MeTravel', image: '/og-home.jpg', canonical: '/x' });
    expect(metadata.openGraph.images?.[0].url).toMatch(/^https:\/\/[^/]+\/og-home\.jpg/);
    expect(metadata.alternates?.canonical).toMatch(/^https:\/\/[^/]+\/x$/);
  });

  // Messengers read only the static head, so a page without its own image still
  // gets the branded card instead of an empty or logo-only preview (01.12.2026).
  it('falls back to the default cover when a route passes no image', () => {
    const metadata = routeMetadata({ title: 'T | MeTravel', canonical: '/books' });
    expect(metadata.openGraph.images?.[0]).toMatchObject({ url: 'https://metravel.by/og/default.png', width: 1200, height: 630 });
    expect(metadata.twitter.card).toBe('summary_large_image');
  });

  it('recognises the default cover passed as an absolute URL (travel SSR without photos)', () => {
    const metadata = routeMetadata({ title: 'T | MeTravel', image: 'https://metravel.by/og/default.png' });
    expect(metadata.openGraph.images?.[0]).toMatchObject({ width: 1200, height: 630 });
  });

  it('keeps an own image without inventing its dimensions', () => {
    const metadata = routeMetadata({ title: 'T | MeTravel', image: 'https://metravel.by/avatar/profile/1/a.webp' });
    expect(metadata.openGraph.images?.[0].width).toBeUndefined();
  });

  it('gives the not-found head no canonical, only the default cover', () => {
    const metadata = notFoundRouteMetadata();
    expect(metadata.robots).toBe('noindex, nofollow');
    expect(metadata.title.trim()).not.toBe('');
    expect(metadata.description?.trim()).toBeTruthy();
    expect(metadata.alternates).toBeUndefined();
    expect(metadata.openGraph.url).toBeUndefined();
    expect(metadata.openGraph.images?.[0].url).toBe('https://metravel.by/og/default.png');
    expect(metadata.twitter.card).toBe('summary_large_image');
  });

  // #3217: the locale hubs reuse the /quests entry; its head follows the request locale.
  it('localizes the /quests head for the locale hubs', async () => {
    try {
      await i18n.changeLanguage('en');
      const hub = staticRouteMetadata('/quests', { canonical: '/en/quests' });
      expect(hub.title).toBe('City quests and routes with tasks | MeTravel');
      expect(hub.description).toBe(translate('seoStatic:root.quests.description'));
      expect(hub.description).not.toMatch(/[а-яё]/i);
      expect(hub.alternates?.canonical).toMatch(/\/en\/quests$/);
    } finally {
      await i18n.changeLanguage('ru');
    }
    expect(staticRouteMetadata('/quests').title).toBe('Городские квесты и маршруты с заданиями | MeTravel');
  });

  it.each([
    ['ru', 'Новости и объявления'],
    ['be', 'Навіны і аб’явы'],
    ['uk', 'Новини й оголошення'],
    ['pl', 'Aktualności i ogłoszenia'],
    ['en', 'News and announcements'],
  ])('uses the localized news head and keeps /articles noindex (%s)', async (locale, title) => {
    try {
      await i18n.changeLanguage(locale);
      const metadata = staticRouteMetadata('/articles');
      expect(metadata.title).toBe(title + ' | MeTravel');
      expect(translate('navigationStatic:components.layout.bottomDockModel.stati_ad8e46b8')).toBe(title);
      expect(metadata.description).toBe(translate('seoStatic:root.articles.description'));
      expect(metadata.robots).toBe('noindex, nofollow');
      expect(metadata.alternates?.canonical).toBe('https://metravel.by/articles');
    } finally {
      await i18n.changeLanguage('ru');
    }
  });

  it('refuses a route that is not in the shared table', () => {
    expect(() => staticRouteMetadata('/nope')).toThrow(/not in utils\/seoRoutes\/staticRoutes\.js/);
  });
});
