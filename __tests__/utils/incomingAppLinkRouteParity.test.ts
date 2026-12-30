import fs from 'fs';
import path from 'path';

import {
  classifyIncomingAppLink,
  mapIncomingAppLinkToHref,
  mapNotificationPayloadToHref,
} from '@/utils/incomingAppLinks';
import { ANDROID_APP_LINK_PATHS, isAndroidAppLinkPath } from '@/utils/incomingAppLinkPolicy';

const { AASA_ROUTE_POLICY_CASES } = require('../../scripts/ios-release-guard-lib') as {
  AASA_ROUTE_POLICY_CASES: ReadonlyArray<{ id: string; path: string; allowed: boolean }>;
};

type IntentFilter = {
  action: string;
  autoVerify?: boolean;
  data: Array<{ scheme: string; host: string; path?: string; pathPrefix?: string; pathPattern?: string }>;
};

const appJson = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'app.json'), 'utf8'),
) as { expo: { android: { intentFilters: IntentFilter[] } } };

const SITE = 'https://metravel.by';

/**
 * #3104. Три списка описывают одно множество путей, которые ОС отдаёт приложению:
 * серверный AASA (ожидания в `AASA_ROUTE_POLICY_CASES`), Android-фильтр в
 * `app.json` и таблица политики `utils/incomingAppLinkPolicy.js`. Пока фильтр был
 * `pathPrefix: "/"`, любая страница сайта без экрана (`/places/help`) открывала
 * приложение и терялась на главной.
 */
describe('OS link route parity (#3104)', () => {
  const httpsFilters = appJson.expo.android.intentFilters.filter((filter) =>
    filter.data.some((entry) => entry.scheme === 'https'),
  );

  it('declares exactly one verified https App Links filter for metravel.by', () => {
    expect(httpsFilters).toHaveLength(1);
    const [filter] = httpsFilters;
    expect(filter.action).toBe('VIEW');
    expect(filter.autoVerify).toBe(true);
    for (const entry of filter.data) {
      expect(entry.scheme).toBe('https');
      expect(entry.host).toBe('metravel.by');
      expect(entry.pathPattern).toBeUndefined();
    }
  });

  it('keeps the Android intent filter equal to the policy path families', () => {
    const [filter] = httpsFilters;
    const declared = filter.data.map(({ path: exact, pathPrefix }) =>
      exact !== undefined ? { path: exact } : { pathPrefix },
    );
    expect(declared).toEqual(ANDROID_APP_LINK_PATHS.map((entry) => ({ ...entry })));
  });

  it('never claims the whole domain', () => {
    expect(ANDROID_APP_LINK_PATHS.some((entry) => entry.pathPrefix === '/' || entry.path === '/')).toBe(false);
    for (const unsupported of ['/places/help', '/become-author', '/accountconfirmation', '/books', '/']) {
      expect(isAndroidAppLinkPath(unsupported)).toBe(false);
    }
  });

  it.each(AASA_ROUTE_POLICY_CASES.map((routeCase) => [routeCase.id, routeCase.path, routeCase.allowed]))(
    'agrees with the AASA expectation %s',
    (_id, routePath, allowed) => {
      const href = mapIncomingAppLinkToHref(`${SITE}${routePath}`);
      if (allowed) {
        // iOS SharedWebCredentials нормализует /map/. Android exact path
        // may not deliver /map/ on older builds, but ingress accepts it safely.
        if (routePath === '/map/') {
          expect(href).toBe('/map');
          return;
        }
        expect(href).toBe(routePath);
        expect(isAndroidAppLinkPath(routePath)).toBe(true);
      } else {
        expect(href).toBeNull();
      }
    },
  );

  it.each([
    ['/map/', '/map'],
    ['/trips/', '/trips'],
    ['/trips/my/', '/trips/my'],
    ['/quests/krakow/krakow-dragon/', '/quests/krakow/krakow-dragon'],
    ['/travels/example/', '/travels/example'],
  ])('normalizes exactly one trailing slash for accepted in-app route %s', (path, expected) => {
    expect(mapIncomingAppLinkToHref(`${SITE}${path}?source=qr`)).toBe(`${expected}?source=qr`);
    expect(mapIncomingAppLinkToHref(`metravel://${path}`)).toBe(expected);
  });

  it.each(['/map//', '/quests//krakow/', '/quests/krakow/dragon//', '/travels/../map/', '/travels/%2e%2e/map/', '/travels/name%2F/'])(
    'does not relax ambiguous or traversal routes %s', path => {
      expect(mapIncomingAppLinkToHref(`${SITE}${path}`)).toBeNull();
      expect(mapIncomingAppLinkToHref(`metravel://${path}`)).toBeNull();
    },
  );

  it.each(['%252e%252e', '%252fmap', '%255cmap', '%2500', '%25252e%25252e', '%2525252525252e%2525252525252e'])(
    'rejects nested escaped unsafe path segment %s before route or browser fallback',
    segment => {
      for (const suffix of ['', '/']) {
        const path = `/travels/${segment}${suffix}`
        expect(classifyIncomingAppLink(`${SITE}${path}`)).toEqual({ kind: 'ignore' })
        expect(classifyIncomingAppLink(`metravel://${path}`)).toEqual({ kind: 'ignore' })
        expect(mapNotificationPayloadToHref({ url: path })).toBeNull()
        expect(mapNotificationPayloadToHref({ screen: path })).toBeNull()
      }
      expect(mapNotificationPayloadToHref({ screen: 'quest', city: 'krakow', questId: segment })).toBeNull()
    },
  )

  it.each(['G%C3%B3ry%20Tatry', '%D0%9A%D1%80%D0%B0%D0%BA%D0%BE%D0%B2', '100%25', 'raw%2520space'])(
    'preserves ordinary encoded Unicode/space/literal percent in supported routes %s',
    segment => {
      const expected = `/travels/${segment}?from=share&nativeSection=map`
      for (const base of [SITE, 'metravel://']) {
        expect(mapIncomingAppLinkToHref(`${base}/travels/${segment}/?from=share#map`)).toBe(expected)
      }
      expect(mapNotificationPayloadToHref({ url: `/travels/${segment}/?from=share#map` })).toBe(expected)
    },
  )

  it('keeps safe unsupported external pathname and query intact', () => {
    const url = `${SITE}/places/G%C3%B3ry%20Tatry/?source=hello%20world`
    expect(classifyIncomingAppLink(url)).toEqual({ kind: 'external', url })
  })

  it('normalizes game slashes and hands unsupported Android family URLs back to the browser (#4276)', () => {
    expect(mapIncomingAppLinkToHref(`${SITE}/games/?quiz=poland#top`)).toBe('/games?quiz=poland');
    expect(mapIncomingAppLinkToHref(`${SITE}/games/print/`)).toBe('/games/print');
    expect(mapIncomingAppLinkToHref('metravel:///games/quiz-poland/')).toBe('/games/quiz-poland');
    for (const path of ['/games/quiz-poland/extra', '/games//print', '/games/for', '/games/Upper-case']) {
      expect(isAndroidAppLinkPath(path)).toBe(true);
      expect(classifyIncomingAppLink(`${SITE}${path}`)).toEqual({ kind: 'external', url: `${SITE}${path}` });
    }
  });

  it('routes a family path the policy rejects to the system browser instead of the home tab', () => {
    // Семейство `/trips/` поймано фильтром, но `/trips/plan/create` сознательно
    // не поддерживается — как и в AASA (`exclude`).
    expect(isAndroidAppLinkPath('/trips/plan/create')).toBe(true);
    expect(classifyIncomingAppLink(`${SITE}/trips/plan/create`)).toEqual({
      kind: 'external',
      url: `${SITE}/trips/plan/create`,
    });
  });

  it.each([
    [`${SITE}/places/help?utm_source=instagram&utm_campaign=belarus_place_stories`, `${SITE}/places/help?utm_source=instagram&utm_campaign=belarus_place_stories`],
    [`${SITE}/become-author`, `${SITE}/become-author`],
    [`${SITE}/places/help#top`, `${SITE}/places/help`],
  ])('classifies a safe unsupported site link %s as external', (url, expected) => {
    expect(classifyIncomingAppLink(url)).toEqual({ kind: 'external', url: expected });
    expect(mapIncomingAppLinkToHref(url)).toBeNull();
  });

  it.each([
    'metravel:///places/help',
    'https://evil.example/places/help',
    `${SITE}/../etc/passwd`,
    `${SITE}/places/%2e%2e/help`,
    `${SITE}:8443/places/help`,
    ` ${SITE}/places/help`,
    '',
    42,
    null,
  ])('ignores %s rather than opening it externally', (url) => {
    expect(classifyIncomingAppLink(url)).toEqual({ kind: 'ignore' });
  });
});
