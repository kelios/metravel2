/**
 * #2074: помощник прод-приёмки. Проверяются правила, которые не должны
 * сломаться молча: отказ на аккаунт владельца ДО входа, повторное
 * использование сессии только e2e-аккаунта 104 с живой cookie, формат согласия
 * `utils/consent.ts` и пресеты вьюпортов 320/390/1440.
 */
jest.mock('playwright', () => ({ chromium: {}, request: {} }));
jest.mock('@playwright/test', () => ({ request: {} }));
jest.mock('../../scripts/e2e-env-files', () => ({ applyEnvFile: jest.fn() }));
jest.mock('../../scripts/lib/prodBrowserRelay', () => ({ launchProdBrowser: jest.fn() }));

const probe = require('../../e2e/prod-probe/prodProbe');
const { identity } = require('../../e2e/prod-probe/travelEditorFixtures');

const BASE = 'https://metravel.by';
const NOW = Date.UTC(2026, 8, 23, 12, 0, 0);
const { launchProdBrowser } = require('../../scripts/lib/prodBrowserRelay');
const launchWith = (browser: unknown, refusal: Error | null = null) => launchProdBrowser.mockReset()
  .mockResolvedValue({ browser, relay: { stats: { forwarded: 1, fromCache: 2, viewsIntercepted: 0 }, refusal: () => refusal } });

describe('openProdProbe по умолчанию — гость (#3849)', () => {
  it('без опции auth не читает учётку, не входит и не подкладывает storageState', async () => {
    const page = { goto: jest.fn() };
    const context = { addInitScript: jest.fn(), newPage: jest.fn(async () => page) };
    const browser = { newContext: jest.fn(async () => context), close: jest.fn() };
    launchWith(browser);
    const saved = { ...process.env };
    // Учётки нет: если бы проба пошла входить, resolveProbeCredentials бросил бы до браузера.
    delete process.env.E2E_EMAIL;
    delete process.env.E2E_PASSWORD;
    try {
      const handle = await probe.openProdProbe({ viewport: 'mobile' });
      expect(handle.userId).toBeNull();
      expect(handle.reusedSession).toBe(false);
      expect(browser.newContext).toHaveBeenCalledTimes(1);
      expect(browser.newContext).toHaveBeenCalledWith(expect.not.objectContaining({ storageState: expect.anything() }));
      await handle.close();
    } finally {
      process.env = saved;
    }
  });

  it('каждый вызывающий, которому нужна сессия, просит её явно (auth: true)', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.resolve(__dirname, '..', '..');
    const callers = ['e2e/prod-probe/smoke.js', 'e2e/prod-probe/travelEditorFixtures.js', 'scripts/pdf-book-acceptance-benchmark.cjs'];
    for (const rel of callers) {
      const calls = fs.readFileSync(path.join(root, rel), 'utf8').match(/openProdProbe\(\{[^}]*\}/g) ?? [];
      expect([rel, calls.length > 0 && calls.every((call: string) => /\bauth: true\b/.test(call))]).toEqual([rel, true]);
    }
  });
});

describe('openProdProbe ходит на прод через ретранслятор (#5278)', () => {
  const open = async (options: object, refusal: Error | null = null) => {
    const context = { addInitScript: jest.fn(), newPage: jest.fn(async () => ({})) };
    const browser = { newContext: jest.fn(async () => context), close: jest.fn() };
    launchWith(browser, refusal);
    return { browser, handle: await probe.openProdProbe(options) };
  };

  it('по умолчанию берёт кэш и не пишет просмотры; оба отказа — только явные', async () => {
    const { handle } = await open({});
    expect(launchProdBrowser).toHaveBeenLastCalledWith({ headless: true, coldCache: false, recordViews: false });
    expect(handle.traffic()).toEqual({ forwarded: 1, fromCache: 2, viewsIntercepted: 0 });
    await open({ coldCache: true, recordViews: true });
    expect(launchProdBrowser).toHaveBeenLastCalledWith({ headless: true, coldCache: true, recordViews: true });
  });

  it('close() закрывает браузер и сообщает об отказе бюджета посреди пробы', async () => {
    const { browser, handle } = await open({}, new Error('места в общем бюджете нет'));
    await expect(handle.close()).rejects.toThrow('места в общем бюджете нет');
    expect(browser.close).toHaveBeenCalledTimes(1);
  });
});

describe('openProdProbe relative request consumers (#2702)', () => {
  it.each(['https://metravel.by', 'http://127.0.0.1:8085'])('binds browser-context requests to %s while preserving absolute URLs and context options', async baseUrl => {
    const requests: string[] = [];
    const response = { ok: () => true, status: () => 200, json: async () => ({ id: 104, is_superuser: true }) };
    const page = { goto: jest.fn(async () => response), waitForLoadState: jest.fn(async () => undefined) };
    const context = { request: { get: jest.fn() }, addInitScript: jest.fn(), newPage: jest.fn(async () => page) };
    const browser = { newContext: jest.fn(async (options: { baseURL?: string }) => {
      context.request.get.mockImplementation(async (url: string) => {
        requests.push(new URL(url, options.baseURL).href);
        return response;
      });
      return context;
    }), close: jest.fn() };
    launchWith(browser);
    const storageState = { cookies: [{ name: 'authToken', value: 'unit-cookie', domain: new URL(baseUrl).hostname }], origins: [] };
    // Constructor wiring only: no real session, browser or network is created.
    const handle = await probe.openProdProbe({ baseUrl, auth: false, viewport: 'mobile',
      contextOptions: { storageState, hasTouch: true, userAgent: 'unit-mobile-agent' } });
    try {
      await expect(identity(handle.context.request, 104, true)).resolves.toEqual({ id: 104, is_superuser: true });
      await handle.context.request.get('https://static.example.test/asset');
      expect(requests).toEqual([`${baseUrl}/api/user/me/`, 'https://static.example.test/asset']);
      expect(browser.newContext).toHaveBeenCalledWith({ baseURL: baseUrl, viewport: { width: 390, height: 844 },
        storageState, hasTouch: true, userAgent: 'unit-mobile-agent' });
      await handle.goto('/search');
      expect(page.goto).toHaveBeenCalledWith(`${baseUrl}/search`, { waitUntil: 'domcontentloaded' });
      expect(context.addInitScript).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({ key: probe.CONSENT_KEY }));
    } finally { await handle.close(); }
    expect(browser.close).toHaveBeenCalledTimes(1);
  });
});

const stateWith = (overrides: { expires?: number; userId?: string; domain?: string; origin?: string } = {}) => ({
  cookies: [
    {
      name: 'authToken',
      value: 'x'.repeat(40),
      domain: overrides.domain ?? 'metravel.by',
      path: '/',
      expires: overrides.expires ?? NOW / 1000 + 86_400,
    },
  ],
  origins: [
    {
      origin: overrides.origin ?? BASE,
      localStorage: [{ name: 'userId', value: overrides.userId ?? '104' }],
    },
  ],
});

describe('resolveProbeCredentials (#2074)', () => {
  it('отказывает, если E2E_EMAIL совпадает с E2E_EMAIL2 (владелец), без адреса в тексте ошибки', () => {
    const env = { E2E_EMAIL: 'Owner@Example.com', E2E_PASSWORD: 'p', E2E_EMAIL2: 'owner@example.com' };
    expect(() => probe.resolveProbeCredentials(env)).toThrow(probe.ProdProbeError);
    try {
      probe.resolveProbeCredentials(env);
    } catch (error) {
      expect(String((error as Error).message)).not.toMatch(/example\.com/i);
    }
  });

  it('требует E2E_EMAIL и E2E_PASSWORD', () => {
    expect(() => probe.resolveProbeCredentials({ E2E_EMAIL: 'a@b.c' })).toThrow(probe.ProdProbeError);
  });

  it('пропускает e2e-аккаунт', () => {
    expect(
      probe.resolveProbeCredentials({ E2E_EMAIL: 'e2e@b.c', E2E_PASSWORD: 'p', E2E_EMAIL2: 'owner@b.c' }),
    ).toEqual({ email: 'e2e@b.c', password: 'p' });
  });
});

describe('runWarmUnknownCityHydrationProbe (#2107)', () => {
  const fakePage = (cityError?: Error) => {
    const handlers: Array<(error: Error) => void> = []
    const urls: string[] = []
    return {
      urls,
      on(_event: string, handler: (error: Error) => void) {
        handlers.push(handler)
      },
      off() {
        handlers.length = 0
      },
      async goto(url: string) {
        urls.push(url)
        if (cityError && url.includes('/quests/no-such-city-x')) {
          handlers.forEach((handler) => handler(cityError))
        }
      },
      async goBack() {
        urls.push('back')
      },
      async evaluate() {
        return '/quests/minsk/some-quest'
      },
      async waitForTimeout() {},
    }
  }

  it('проходит тёплую цепочку и молчит, если pageerror нет', async () => {
    const page = fakePage()
    await expect(probe.runWarmUnknownCityHydrationProbe(page, { settleMs: 0, baseUrl: BASE })).resolves.toEqual({
      errors: [],
    })
    expect(page.urls.map((url) => url.replace(BASE, ''))).toEqual([
      '/quests/country/belarus',
      '/quests/minsk',
      '/quests/minsk/some-quest',
      'back',
      '/quests/country/no-such-country-x',
      '/quests/no-such-city-x',
    ])
  })

  it('падает, если неизвестный город бросает #418', async () => {
    const page = fakePage(new Error('Minified React error #418; visit https://react.dev/errors/418'))
    await expect(probe.runWarmUnknownCityHydrationProbe(page, { settleMs: 0, baseUrl: BASE })).rejects.toBeInstanceOf(
      probe.ProdProbeError,
    )
  })

  it('узнаёт #418 и не путает его с другими ошибками', () => {
    expect(probe.isHydrationPageError(new Error('Minified React error #418; visit https://react.dev/errors/418'))).toBe(
      true,
    )
    expect(probe.isHydrationPageError('Hydration failed because the server rendered HTML')).toBe(true)
    expect(probe.isHydrationPageError('ResizeObserver loop')).toBe(false)
  })
})

describe('isReusableState (#2074)', () => {
  it('переиспользует живую сессию аккаунта 104', () => {
    expect(probe.isReusableState(stateWith(), BASE, NOW)).toBe(true);
  });

  it('session-cookie (expires -1) считается живой', () => {
    expect(probe.isReusableState(stateWith({ expires: -1 }), BASE, NOW)).toBe(true);
  });

  it('протухшая или истекающая в ближайшие минуты cookie — новый вход', () => {
    expect(probe.isReusableState(stateWith({ expires: NOW / 1000 - 1 }), BASE, NOW)).toBe(false);
    expect(probe.isReusableState(stateWith({ expires: NOW / 1000 + 60 }), BASE, NOW)).toBe(false);
  });

  it('чужой user id в витрине не переиспользуется', () => {
    expect(probe.isReusableState(stateWith({ userId: '1' }), BASE, NOW)).toBe(false);
  });

  it('cookie другого хоста или витрина другого origin не годятся', () => {
    expect(probe.isReusableState(stateWith({ domain: 'example.com' }), BASE, NOW)).toBe(false);
    expect(probe.isReusableState(stateWith({ origin: 'http://127.0.0.1:8085' }), BASE, NOW)).toBe(false);
  });

  it('пустой или битый файл — новый вход', () => {
    expect(probe.isReusableState(null, BASE, NOW)).toBe(false);
    expect(probe.isReusableState({}, BASE, NOW)).toBe(false);
  });
});

describe('согласие и вьюпорты (#2074)', () => {
  it('buildConsentValue пишет формат utils/consent.ts', () => {
    const value = JSON.parse(probe.buildConsentValue(false, new Date(NOW)));
    expect(value).toEqual({ necessary: true, analytics: false, date: new Date(NOW).toISOString() });
    expect(probe.CONSENT_KEY).toBe('metravel_consent_v1');
    expect(JSON.parse(probe.buildConsentValue(true)).analytics).toBe(true);
  });

  it('пресеты 320/390/1440 и явный размер', () => {
    expect(probe.resolveViewport('narrow').width).toBe(320);
    expect(probe.resolveViewport('mobile').width).toBe(390);
    expect(probe.resolveViewport('desktop').width).toBe(1440);
    expect(probe.resolveViewport({ width: 500, height: 700 })).toEqual({ width: 500, height: 700 });
    expect(() => probe.resolveViewport('tablet')).toThrow(probe.ProdProbeError);
  });
});

describe('секреты в выводе (#2074, ревью P2/P3)', () => {
  it('formatProbeError отрезает Call log Playwright и маскирует cookie', () => {
    const error = new Error(
      'apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:1\nCall log:\n  - → GET http://127.0.0.1:1/\n    - cookie: authToken=FAKE_SECRET_TOKEN_123',
    );
    const text = probe.formatProbeError(error);
    expect(text).toBe('apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:1');
    expect(probe.formatProbeError(new Error('bad cookie: authToken=abc; set-cookie: authToken=def'))).not.toMatch(
      /abc|def/,
    );
  });

  it('redactSecrets вырезает токены из тел ответов на любой глубине', () => {
    expect(
      probe.redactSecrets({ id: 104, userToken: 't', data: [{ refreshToken: 'r', name: 'ok' }] }),
    ).toEqual({ id: 104, userToken: '[redacted]', data: [{ refreshToken: '[redacted]', name: 'ok' }] });
  });

  it.each([
    '/api/user/login/',
    '/api/user/google-login/',
    '/api/user/apple-login/',
    '/api/user/facebook-login/callback/',
    '/api/user/confirm-registration/',
    '/api/user/set-password-after-reset/',
    '/api/user/refresh/',
  ])('тело %s не отдаётся', (pathname) => {
    expect(probe.SECRET_BODY_URL_RE.test(`https://metravel.by${pathname}`)).toBe(true);
  });

  it('обычные эндпоинты читаются', () => {
    expect(probe.SECRET_BODY_URL_RE.test('https://metravel.by/api/trips/planned/59/')).toBe(false);
  });
});
