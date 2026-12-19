import { expect, test, type Response } from '@playwright/test';
import { setTimeout as pace } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';

const ARTICLE_ID = 998;
const SLUG = 'rodniki-belarusi';
const PATH = '/travels/' + SLUG;
const COMMENTS = '[data-testid="travel-details-comments-transition"], [data-section-key="comments"]';
const SCROLL = '[data-testid="travel-details-scroll"]';
const STEP_PX = 1200;
const STEP_MS = 500;
const STEPS = 20;
const MOBILE_SESSION_LIMIT = 0.05;
const DESKTOP_SESSION_LIMIT = 0.004;
const COMMENT_SHIFT_LIMIT = 0.05;

type Source = { testId: string | null; comments: boolean; dy: number; heightBefore: number; heightAfter: number };
type Shift = { time: number; value: number; hadRecentInput: boolean; sources: Source[] };
type State = { supported: boolean; installed: boolean; entries: Shift[]; flush?: () => void };
type ProbeWindow = Window & { __travelCommentsCls?: State };

function trustedOrigin() {
  const raw = process.env.TRAVEL_COMMENTS_CLS_ORIGIN;
  if (!raw) throw new Error('Set TRAVEL_COMMENTS_CLS_ORIGIN to an existing artifact origin.');
  const url = new URL(raw);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    ['http:', 'https:'].includes(url.protocol);
  const publicOrigin = url.origin === 'https://metravel.by';
  if ((!local && !publicOrigin) || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash) {
    throw new Error('Expected only the HTTPS production origin or a loopback origin, without credentials or path.');
  }
  if (publicOrigin && process.env.E2E_ALLOW_PRODUCTION_API !== '1') {
    throw new Error('Set E2E_ALLOW_PRODUCTION_API=1 explicitly for this read-only public run.');
  }
  return url.origin;
}

async function assertSource(origin: string, sha: string, phase: string) {
  const marker = await fetch(origin + '/.build-source.json', {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'cache-control': 'no-cache' },
  });
  expect(marker.status, phase + ' artifact marker HTTP status').toBe(200);
  expect(await marker.json(), phase + ' exact clean artifact').toMatchObject({ sha, ok: true, dirty: false });
}

function sessionCls(shifts: Shift[]): number {
  let peak = 0, sum = 0, first = -Infinity, previous = -Infinity;
  for (const shift of shifts) {
    if (shift.hadRecentInput) continue;
    if (shift.time - previous >= 1000 || shift.time - first >= 5000) {
      first = shift.time;
      sum = 0;
    }
    previous = shift.time;
    sum += shift.value;
    peak = Math.max(peak, sum);
  }
  return peak;
}

const viewports = [
  { width: 390, height: 844, mobile: true, count: 20 },
  { width: 1440, height: 844, mobile: false, count: 5 },
];

for (const { width, height, mobile, count } of viewports) {
  for (let sample = 1; sample <= count; sample++) {
    test('#4310 article #998 ' + width + '×' + height + ' guest ' + sample + '/' + count,
      { tag: '@travel-comments-cls4310' }, async ({ browser }, testInfo) => {
        const origin = trustedOrigin();
        const sha = process.env.TRAVEL_COMMENTS_CLS_SHA ?? '';
        expect(sha, 'Set TRAVEL_COMMENTS_CLS_SHA to the reviewed artifact SHA').toMatch(/^[a-f0-9]{40}$/);
        await assertSource(origin, sha, 'before');
        const context = await browser.newContext({
          viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
          storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
        });
        try {
          await context.routeWebSocket('**/*', socket => socket.close());
          const page = await context.newPage();

          // Chromium's request-stage CDP interception applies on redirects too.
          // Continue the original HTTP request, without proxying or mocking its response.
          const cdp = await context.newCDPSession(page);
          const interceptionErrors: string[] = [];
          const blockedCounts: Record<string, number> = {};
          cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
            const url = new URL(request.url);
            const allowed = url.origin === origin && ['GET', 'HEAD'].includes(request.method) &&
              !/^\/(?:api\/)?(?:auth|login|logout|oauth|session|token|analytics|telemetry|metrics|tracking|collect|ym)(?:\/|$)/i.test(url.pathname) &&
              !/^\/api\/users?\/(?:me|login|logout|registration|confirm-registration|refresh|reset-password-link|set-password-after-reset|google-login|facebook-login|push-token)(?:\/|$)/i.test(url.pathname) &&
              !/\/view\/?$/i.test(url.pathname) &&
              !Object.keys(request.headers).some(header => header.toLowerCase() === 'authorization');
            if (!allowed) {
              const reason = url.origin !== origin ? 'foreign' : ['GET', 'HEAD'].includes(request.method) ? 'sensitive-read' : 'non-read';
              blockedCounts[reason] = (blockedCounts[reason] ?? 0) + 1;
            }
            const result = allowed
              ? cdp.send('Fetch.continueRequest', { requestId })
              : cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
            void result.catch(error => interceptionErrors.push(String(error)));
          });
          await cdp.send('Network.enable');
          await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
          await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });

          let commentsResponse: Response | undefined;
          let nearResponse: Response | undefined;
          page.on('response', response => {
            const url = new URL(response.url());
            if (response.request().method() !== 'GET' || url.origin !== origin) return;
            if (url.pathname === '/api/travel-comments/tree/' && url.searchParams.get('travel_id') === String(ARTICLE_ID)) {
              commentsResponse = response;
            }
            if (url.pathname === '/api/travels/998/near/' && url.searchParams.get('page') === '1' &&
                url.searchParams.get('perPage') === '6') {
              nearResponse = response;
            }
          });

          await page.addInitScript((commentsSelector: string) => {
            const state: State = {
              supported: typeof PerformanceObserver !== 'undefined' &&
                PerformanceObserver.supportedEntryTypes.includes('layout-shift'),
              installed: false, entries: [],
            };
            (window as ProbeWindow).__travelCommentsCls = state;
            if (!state.supported) return;
            type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: {
              node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly;
            }[] };
            const record = (entries: PerformanceEntry[]) => {
              for (const entry of entries as LayoutShift[]) {
                state.entries.push({
                  time: entry.startTime, value: entry.value, hadRecentInput: entry.hadRecentInput,
                  sources: (entry.sources ?? []).map(({ node, previousRect, currentRect }) => {
                    const el = node instanceof Element ? node : node?.parentElement;
                    return {
                      testId: el?.closest('[data-testid]')?.getAttribute('data-testid') ?? null,
                      comments: Boolean(el?.closest(commentsSelector)),
                      dy: currentRect.y - previousRect.y,
                      heightBefore: previousRect.height, heightAfter: currentRect.height,
                    };
                  }),
                });
              }
            };
            const observer = new PerformanceObserver(list => record(list.getEntries()));
            observer.observe({ type: 'layout-shift', buffered: true });
            state.installed = true;
            state.flush = () => record(observer.takeRecords());
          }, COMMENTS);

          const documentResponse = await page.goto(origin + PATH, { waitUntil: 'domcontentloaded', timeout: 30_000 });
          expect(documentResponse?.status(), 'real article document').toBe(200);
          expect(page.url(), 'article must not redirect').toBe(origin + PATH);

          // Do not wait for hydration or the comments request before the first
          // wheel tick. This is a fixed observation window, not UI readiness.
          await page.mouse.move(width / 2, 450);
          const wheelAt: number[] = [];
          for (let step = 0; step < STEPS; step++) {
            const before = performance.now();
            wheelAt.push(before);
            await page.mouse.wheel(0, STEP_PX);
            await pace(Math.max(0, STEP_MS - (performance.now() - before)));
          }

          const sampleResult = await page.evaluate(({ commentsSelector, scrollSelector }) => {
            const state = (window as ProbeWindow).__travelCommentsCls;
            state?.flush?.();
            const scopes = document.querySelectorAll(commentsSelector);
            const hasCommentNode = (id: string) => Array.from(scopes).some(scope =>
              scope.querySelector('[data-testid="' + id + '"]'));
            const owner = document.querySelector(scrollSelector);
            const scrollTop = owner?.scrollTop ?? 0;
            const footer = document.querySelector('[data-testid="travel-details-footer-transition"]');
            const mobileNavigation = document.querySelector('[data-testid="travel-details-mobile-navigation-end"] [role="navigation"]');
            const desktopNavigation = document.querySelector('[data-testid="travel-details-related-navigation-transition"] [role="navigation"]');
            return {
              supported: state?.supported, installed: state?.installed,
              entries: (state?.entries ?? []).sort((a, b) => a.time - b.time),
              viewport: { width: innerWidth, height: innerHeight },
              windowScroll: scrollY, articleScroll: scrollTop,
              nearMounted: Boolean(document.querySelector('[data-testid="travel-details-near-loaded"]')),
              mobileNavigation: Boolean(mobileNavigation),
              desktopNavigation: Boolean(desktopNavigation),
              mobileNavigationAfterCommentsAndFooter: Boolean(mobileNavigation && footer && scopes.length &&
                [footer, ...Array.from(scopes)].every(section =>
                  section.compareDocumentPosition(mobileNavigation) & Node.DOCUMENT_POSITION_FOLLOWING)),
              commentsMounted: scopes.length > 0,
              commentRendered: hasCommentNode('comment-item'),
              emptyCommentsRendered: hasCommentNode('comments-empty'),
              commentsError: hasCommentNode('comments-error'),
              commentsPending: hasCommentNode('comments-skeleton'),
              headings: document.querySelectorAll('h1').length,
            };
          }, { commentsSelector: COMMENTS, scrollSelector: SCROLL });
          const appHeaders = documentResponse!.headers();
          const docSha = appHeaders['x-build-commit'] ?? appHeaders['x-metravel-commit'];
          const score = sessionCls(sampleResult.entries);
          const sessionLimit = mobile ? MOBILE_SESSION_LIMIT : DESKTOP_SESSION_LIMIT;
          const highCommentShifts = sampleResult.entries.filter(shift => !shift.hadRecentInput &&
            shift.value >= COMMENT_SHIFT_LIMIT && shift.sources.some(source => source.comments));
          await testInfo.attach('raw-cls4310', { contentType: 'application/json', body: JSON.stringify({
            sha, docSha, article: ARTICLE_ID, width, height, sample,
            wheelIntervalsMs: wheelAt.slice(1).map((time, index) => time - wheelAt[index]),
            commentsStatus: commentsResponse?.status() ?? null, nearStatus: nearResponse?.status() ?? null, blockedCounts,
            score, sessionLimit, highCommentShifts, ...sampleResult,
          }, null, 2) });

          if (docSha !== undefined) expect(docSha, 'article response build header').toBe(sha);
          expect(interceptionErrors, 'read-only request interception stayed healthy').toEqual([]);
          expect(sampleResult.supported).toBe(true);
          expect(sampleResult.installed).toBe(true);
          expect(sampleResult.viewport).toEqual({ width, height });
          expect(sampleResult.headings).toBeGreaterThan(0);
          expect(Math.max(sampleResult.articleScroll, sampleResult.windowScroll), 'wheel moved the article').toBeGreaterThan(STEP_PX);
          expect(sampleResult.nearMounted, 'wheel reached the deferred Near section').toBe(true);
          expect(nearResponse?.status(), 'real first page of article #998 Near results').toBe(200);
          const nearData = await nearResponse!.json() as { results?: unknown[] };
          expect(Array.isArray(nearData.results)).toBe(true);
          expect(nearData.results?.length, 'Near data exercises the delayed navigation branch').toBeGreaterThan(0);
          expect(sampleResult.mobileNavigation, 'mobile controls mount in the terminal slot').toBe(mobile);
          expect(sampleResult.desktopNavigation, 'desktop controls mount in the sidebar').toBe(!mobile);
          if (mobile) expect(sampleResult.mobileNavigationAfterCommentsAndFooter, 'mobile controls follow comments and footer').toBe(true);
          expect(sampleResult.commentsMounted, 'real comments section mounted').toBe(true);
          expect(sampleResult.commentsError).toBe(false);
          expect(sampleResult.commentsPending).toBe(false);
          expect(commentsResponse?.status(), 'real article #998 comments HTTP status').toBe(200);
          const data = await commentsResponse!.json() as { travel_id?: number; top_level?: unknown[] };
          expect(data.travel_id).toBe(ARTICLE_ID);
          expect(Array.isArray(data.top_level), 'comments endpoint returned a valid top-level list').toBe(true);
          const hasComments = data.top_level!.length > 0;
          expect(sampleResult.commentRendered, 'real comments content matches the server response').toBe(hasComments);
          expect(sampleResult.emptyCommentsRendered, 'empty discussion matches the server response').toBe(!hasComments);
          expect(score, 'max standard CLS session window').toBeLessThanOrEqual(sessionLimit);
          expect(highCommentShifts, 'each non-input comment-attributed raw shift must be <0.05').toEqual([]);
        } finally {
          try {
            await context.close();
          } finally {
            await assertSource(origin, sha, 'after');
          }
        }
      });
  }
}
