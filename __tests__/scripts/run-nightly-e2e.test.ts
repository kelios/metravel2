import fs from 'fs';
import path from 'path';
import { makeTempDir, runNodeCli } from './cli-test-utils';

/**
 * #3478 (RED-TEST-ON-MAIN-OUTSIDE-GATE-001, подключ «e2e-слой»): e2e на снимке
 * `origin/main`. Здесь — разбор отчёта Playwright, сигнал планировщика чанков и
 * сравнение с прошлым прогоном; сама сборка и браузеры в тестах не запускаются.
 */

const {
  WORKTREE_PATH,
  REPORT_DIR,
  ENVIRONMENT_ONLY,
  EXIT_RED_SIGNAL,
  EXIT_NOT_RUN,
  MIN_CATALOG_TRAVELS,
  parseArgs,
  parseCatalogProbe,
  lastGreenShaFor,
  isLocalStand,
  ensureStand,
  suitePasses,
  summarizePlaywrightJson,
  summarizePasses,
  mergeSummaries,
  extractPlannerWarnings,
  compareWarnings,
  plannerSignal,
  reportDirFor,
  exitCodeFor,
  formatReport,
} = require('@/scripts/run-nightly-e2e');
const { compareWithPrevious, splitEnvironmentRed } = require('@/scripts/lib/nightlySnapshot');

const repoRoot = process.cwd();
const ROOT = '/snapshot';
const test = (projectName: string, status: string) => ({ projectName, status });
const spec = (title: string, tests: Array<{ projectName: string; status: string }>, file?: string) => ({ title, tests, ...(file ? { file } : {}) });
const playwrightJson = (suites: unknown[], errors: unknown[] = []) => ({ config: { rootDir: `${ROOT}/e2e` }, suites, errors });

describe('nightly full run integrity (#4304)', () => {
  const pass = (name: string, outcome = 'expected', result = 'passed') => ({
    name, status: outcome === 'unexpected' ? 1 : 0,
    json: {
      ...playwrightJson([{ title: name + '.spec.ts', specs: [
        { title: 'case', tests: [{ ...test('chromium', outcome), results: [{ status: result }] }] },
      ] }]),
      stats: { expected: 0, unexpected: 0, skipped: 0, flaky: 0, [outcome]: 1 },
    },
  });
  const fast = pass('fast');
  const perf = pass('perf');

  it.each([
    { ...perf, status: 1, json: null },
    { ...perf, status: null },
    { ...perf, status: 1 },
    { ...perf, json: { ...perf.json, errors: [{ message: 'worker crashed' }] } },
    { ...perf, json: { ...perf.json, stats: { ...perf.json.stats, expected: 2 } } },
    { ...perf, json: { ...perf.json, suites: [] } },
    pass('perf', 'skipped', 'skipped'),
    pass('perf', 'expected', 'interrupted'),
    pass('perf', 'unknown'),
  ])('does not publish an incomplete perf pass after a successful fast pass (case %#)', (partial) => {
    expect(() => summarizePasses([fast, partial], ROOT, true)).toThrow(/perf/);
  });

  it('keeps real spec failures red and accepts completed runs with flaky tests', () => {
    expect(summarizePasses([fast, pass('perf', 'unexpected', 'failed')], ROOT, true))
      .toMatchObject({ tests: 2, passed: 1, failed: 1 });
    expect(summarizePasses([fast, perf], ROOT, true)).toMatchObject({ tests: 2, passed: 2 });
    expect(summarizePasses([fast, pass('perf', 'flaky')], ROOT, true)).toMatchObject({ tests: 2, flaky: 1 });
  });

  it('leaves a missing build on the build-failure path', () => {
    expect(summarizePasses([{ name: 'fast', status: 1, json: null }], ROOT, false)).toMatchObject({ tests: 0 });
  });
});

describe('nightly e2e result', () => {
  it('counts a spec as red only when a test stays failed after its retry', () => {
    const summary = summarizePlaywrightJson(
      playwrightJson([
        {
          title: 'ai-assistant-plan.spec.ts',
          file: 'ai-assistant-plan.spec.ts',
          specs: [spec('opens the plan', [test('chromium', 'unexpected')])],
          suites: [
            {
              title: 'planner source',
              specs: [
                spec('keeps the source in the link', [test('chromium', 'unexpected'), test('chromium-mobile', 'expected')]),
                spec('reads the day list', [test('chromium', 'flaky')]),
              ],
            },
          ],
        },
        {
          title: 'map-page.spec.ts',
          file: 'map-page.spec.ts',
          specs: [spec('pans the map', [test('chromium', 'flaky')]), spec('needs a token', [test('chromium', 'skipped')])],
        },
      ]),
      ROOT
    );

    expect(summary).toMatchObject({ tests: 6, passed: 1, failed: 2, flaky: 2, skipped: 1 });
    expect(summary.specs).toEqual([
      {
        file: 'e2e/ai-assistant-plan.spec.ts',
        failedTests: ['chromium › opens the plan', 'chromium › planner source › keeps the source in the link'],
        flakyTests: ['chromium › planner source › reads the day list'],
      },
      { file: 'e2e/map-page.spec.ts', failedTests: [], flakyTests: ['chromium › pans the map'] },
    ]);
  });

  it('keeps the first line of a run-level error and merges the passes of one run', () => {
    const fast = summarizePlaywrightJson(
      playwrightJson([{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [spec('works', [test('chromium', 'expected')])] }], [{ message: 'Error: global setup failed\n    at setup' }]),
      ROOT
    );
    const perf = summarizePlaywrightJson(
      playwrightJson([{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [spec('fits the budget @perf', [test('chromium', 'unexpected')])] }]),
      ROOT
    );

    expect(fast.errors).toEqual(['Error: global setup failed']);
    expect(mergeSummaries([fast, perf])).toMatchObject({
      tests: 2,
      passed: 1,
      failed: 1,
      errors: ['Error: global setup failed'],
      specs: [{ file: 'e2e/a.spec.ts', failedTests: ['chromium › fits the budget @perf'], flakyTests: [] }],
    });
  });

  it('calls the stand catalog ready only when the API answers with a full page of travels', () => {
    const body = (count: number) => `${JSON.stringify({ count, results: [] })}\n200`;

    expect(parseCatalogProbe(body(MIN_CATALOG_TRAVELS))).toEqual({ answers: true, travels: MIN_CATALOG_TRAVELS, ready: true });
    // Стенд с одним синтетическим путешествием отвечает 200, но живого каталога в нём нет.
    expect(parseCatalogProbe(body(1))).toEqual({ answers: true, travels: 1, ready: false });
    expect(parseCatalogProbe(`${JSON.stringify({ count: 500 })}\n502`)).toEqual({ answers: false, travels: 0, ready: false });
    expect(parseCatalogProbe('\n000')).toEqual({ answers: false, travels: 0, ready: false });
    expect(parseCatalogProbe('<html>proxy error</html>\n200')).toEqual({ answers: true, travels: 0, ready: false });
  });

  it('forgives the live-catalog specs only while the stand catalog is not ready', () => {
    const red = [
      { file: 'e2e/web-scroll-delegation.spec.ts', failedTests: ['chromium › scrolls the catalog'] },
      { file: 'e2e/quests-catalog-real-data-cls.spec.ts', failedTests: ['chromium › /quests ru'] },
      { file: 'e2e/map-page.spec.ts', failedTests: ['chromium › pans the map'] },
    ];

    const empty = splitEnvironmentRed(red, ENVIRONMENT_ONLY, { catalog: false });
    expect(empty.real.map((item: { file: string }) => item.file)).toEqual(['e2e/map-page.spec.ts']);
    expect(empty.environment.map((item: { file: string }) => item.file)).toEqual(['e2e/web-scroll-delegation.spec.ts', 'e2e/quests-catalog-real-data-cls.spec.ts']);
    expect(empty.environment[0].why).toContain('E2E_API_URL');

    const populated = splitEnvironmentRed(red, ENVIRONMENT_ONLY, { catalog: true });
    expect(populated.environment).toEqual([]);
    expect(populated.real).toHaveLength(3);
  });

  it('forgives the stand-data specs of 2026-12-17 with the exact names the report carries', () => {
    const red = [
      { file: 'e2e/auth-header-login-return.spec.ts', failedTests: ['chromium › header login keeps the create-travel return (#3623) › signing in returns to the selected place'] },
      { file: 'e2e/profile-next-page-retry-3441.spec.ts', failedTests: ['chromium › #3441 mobile › persistent footer, repeated 503, same-page retry appends 20 → 40 cards'] },
      { file: 'e2e/mobile-screen-budget.spec.ts', failedTests: ['chromium › Mobile screen budget (#2094) › guest › quest-run-intro', 'chromium › Mobile screen budget (#2094) › guest › quest-run-finale'] },
      { file: 'e2e/quest-email-subscribe.spec.ts', failedTests: ['chromium › quest email subscribe @ 390 › sends the quest canonical as page_url and asks to confirm the e-mail'] },
      { file: 'e2e/belarus-catalog-first-frame.spec.ts', failedTests: ['chromium › Belarus catalog at 1440×768 › keeps its heading in place from the first frame'] },
      { file: 'e2e/travelsby-intro-scroll-survives-results.spec.ts', failedTests: ['chromium › /travelsby: прокрутка интро переживает приход карточек (#2179) › mobile 390x844'] },
      { file: 'e2e/cls-audit.spec.ts', failedTests: ['chromium › @map-mobile-cls390 five fresh guest frames stay <=0.05'] },
    ];

    const empty = splitEnvironmentRed(red, ENVIRONMENT_ONLY, { catalog: false });
    expect(empty.real).toEqual([]);
    expect(empty.environment.map((item: { why: string }) => item.why).every((why: string) => why.includes('E2E_API_URL'))).toBe(true);

    expect(splitEnvironmentRed(red, ENVIRONMENT_ONLY, { catalog: true }).real).toHaveLength(red.length);
  });

  it('forgives the quest media transfer only on a stand without production media', () => {
    const red = [
      { file: 'e2e/quest-detail-media-loading.spec.ts', failedTests: [
        'chromium › quest detail media mobile › defers only the below-fold intro map, then reveals it without shifting its slot @perf',
        'chromium › quest detail media desktop › defers only the below-fold intro map, then reveals it without shifting its slot @perf',
      ] },
    ];

    const local = splitEnvironmentRed(red, ENVIRONMENT_ONLY, { catalog: true, prodMedia: false });
    expect(local.real).toEqual([]);
    expect(local.environment[0].why).toContain('404');
    expect(splitEnvironmentRed(red, ENVIRONMENT_ONLY, { catalog: true, prodMedia: true }).real).toHaveLength(1);

    // Юнит-проверки того же файла от медиа не зависят: их падение остаётся красным.
    const unit = [{ file: 'e2e/quest-detail-media-loading.spec.ts', failedTests: [
      'chromium › read-only boundary permits only the exact public quest4 routing compute',
    ] }];
    expect(splitEnvironmentRed(unit, ENVIRONMENT_ONLY, { catalog: true, prodMedia: false }).real).toHaveLength(1);
  });

  it('keeps a file red when a failed test outside the stand-data tests shares it', () => {
    const red = [
      { file: 'e2e/auth-header-login-return.spec.ts', failedTests: [
        'chromium › header login keeps the create-travel return (#3623) › signing in returns to the selected place',
        'chromium › header login keeps the create-travel return (#3623) › phone auth form has no header login to nest',
      ] },
      { file: 'e2e/mobile-screen-budget.spec.ts', failedTests: ['chromium › Mobile screen budget (#2094) › guest › home'] },
      { file: 'e2e/belarus-catalog-first-frame.spec.ts', failedTests: ['chromium › @smoke Belarus catalog controls at 1440×768 (#3866) › fits the upper controls in the short window and keeps them operable'] },
      { file: 'e2e/mobile-screen-budget.spec.ts', failedTests: [] },
    ];

    const split = splitEnvironmentRed(red, ENVIRONMENT_ONLY, { catalog: false });
    expect(split.environment).toEqual([]);
    expect(split.real).toHaveLength(4);
  });
});

describe('nightly e2e chunk planner signal', () => {
  const LOG = [
    '[WebServer] \u001b[33m[granular-chunks] eager request pins exceeded by the planned chunks, refinement skipped: /snapshot/app/(tabs)/assistant.tsx (22 > 19), /snapshot/app/(tabs)/travels/[param].tsx (19 > 18)\u001b[39m',
    '  ✓  12 [chromium] › e2e/map-page.spec.ts:10:5 › pans the map (1.2s)',
    '[WebServer] [granular-chunks] eager request pins exceeded by the planned chunks, refinement skipped: /snapshot/app/(tabs)/assistant.tsx (22 > 19), /snapshot/app/(tabs)/travels/[param].tsx (19 > 18)',
  ].join('\n');
  const WARNING = '[granular-chunks] eager request pins exceeded by the planned chunks, refinement skipped: app/(tabs)/assistant.tsx (22 > 19), app/(tabs)/travels/[param].tsx (19 > 18)';

  it('takes each planner warning once, without colours and snapshot paths', () => {
    expect(extractPlannerWarnings(LOG, ROOT)).toEqual([WARNING]);
    expect(extractPlannerWarnings('  ✓  1 [chromium] › e2e/map-page.spec.ts › pans the map', ROOT)).toEqual([]);
  });

  it('treats a warning as new until a previous report carries the same text', () => {
    expect(compareWarnings([WARNING], null)).toEqual([WARNING]);
    expect(compareWarnings([WARNING], { plannerWarnings: [WARNING] })).toEqual([]);
    expect(compareWarnings([WARNING], { plannerWarnings: [WARNING.replace('19 > 18', '20 > 18')] })).toEqual([WARNING]);
  });

  it('keeps the previous planner line as the base when the e2e dist was not built', () => {
    const previous = { plannerWarnings: [WARNING] };
    // Экспорт оборвался до планировщика: журнал пуст, а известное предупреждение завтра не должно стать «новым».
    expect(plannerSignal({ distBuilt: false, warnings: [], previous })).toEqual({ plannerWarnings: [WARNING], newPlannerWarnings: [] });
    expect(plannerSignal({ distBuilt: true, warnings: [WARNING], previous })).toEqual({ plannerWarnings: [WARNING], newPlannerWarnings: [] });
    expect(plannerSignal({ distBuilt: true, warnings: [WARNING], previous: { plannerWarnings: [] } })).toEqual({ plannerWarnings: [WARNING], newPlannerWarnings: [WARNING] });
  });
});

describe('nightly e2e verdict', () => {
  const quiet = { distBuilt: true, diff: compareWithPrevious(['e2e/a.spec.ts'], { redFiles: ['e2e/a.spec.ts'] }), newWarnings: [] };

  it('exits non-zero on a missing build, a new red spec or a new planner warning', () => {
    expect(exitCodeFor(quiet)).toBe(0);
    expect(exitCodeFor({ ...quiet, distBuilt: false })).toBe(EXIT_RED_SIGNAL);
    expect(exitCodeFor({ ...quiet, diff: compareWithPrevious(['e2e/a.spec.ts', 'e2e/b.spec.ts'], { redFiles: ['e2e/a.spec.ts'] }) })).toBe(EXIT_RED_SIGNAL);
    expect(exitCodeFor({ ...quiet, newWarnings: ['[granular-chunks] …'] })).toBe(EXIT_RED_SIGNAL);
    expect(EXIT_NOT_RUN).not.toBe(EXIT_RED_SIGNAL);
  });

  it('fails again on the same eager byte warning, while keeping the comparison accurate (#4258)', () => {
    const repeated = (message: string) => {
      const warnings = extractPlannerWarnings(`[WebServer] [granular-chunks] ${message}`);
      const { plannerWarnings, newPlannerWarnings } = plannerSignal({
        distBuilt: true, warnings, previous: { plannerWarnings: warnings },
      });
      expect(newPlannerWarnings).toEqual([]);
      return exitCodeFor({ ...quiet, plannerWarnings, newWarnings: newPlannerWarnings });
    };
    expect(repeated('eager byte ceilings still exceeded after one-cut refinement (no cut improved the plan): trips/plan/[id].html global 707266 > 706611 B')).toBe(EXIT_RED_SIGNAL);
    expect(repeated('eager request pins exceeded by the planned chunks, refinement skipped: profile.tsx (29 > 28)')).toBe(0);
  });

  it('names the build, the API, the comparison and the planner line in the text report', () => {
    const base = {
      ref: 'origin/main',
      sha: 'c6d2c95cfff9aaddd4a45bd85951c5762cdf349c',
      date: '2026-12-12',
      startedAt: '2026-12-12T17:00:00.000Z',
      durationSeconds: 540,
      suite: 'regression',
      workers: 4,
      distBuilt: true,
      buildError: '',
      apiUrl: 'http://127.0.0.1:8000',
      apiAnswers: true,
      catalogTravels: 1,
      catalogReady: false,
      tests: 410,
      passed: 400,
      failed: 3,
      flakyTests: 2,
      skipped: 5,
      redCount: 2,
      red: [{ file: 'e2e/new.spec.ts', failedTests: ['chromium › breaks'] }, { file: 'e2e/old.spec.ts', failedTests: ['chromium › still breaks'] }],
      newRed: ['e2e/new.spec.ts'],
      fixed: ['e2e/fixed.spec.ts'],
      stillRed: ['e2e/old.spec.ts'],
      flaky: ['e2e/map-page.spec.ts'],
      environmentRed: [{ file: 'e2e/web-scroll-delegation.spec.ts', why: 'API стенда не отвечает' }],
      plannerWarnings: ['[granular-chunks] eager request pins exceeded: app/(tabs)/travels/[param].tsx (19 > 18)'],
      newPlannerWarnings: [],
      previousSha: 'a120f78f10c05e3c007eaddb1ab52b4dce12ceac',
      previousDate: '2026-12-11',
      previousRedCount: 2,
      notes: ['yarn.lock основного чекаута отличается от снимка'],
    };

    const text = formatReport(base);
    expect(text).toContain('Ночной e2e на origin/main: c6d2c95cfff9aaddd4a45bd85951c5762cdf349c');
    expect(text).toContain('Сборка e2e-dist: собрана');
    expect(text).toContain('API стенда http://127.0.0.1:8000: отвечает, путешествий в каталоге 1 — каталог не наполнен (нужно ≥ 20)');
    expect(formatReport({ ...base, catalogTravels: 640, catalogReady: true })).toContain('API стенда http://127.0.0.1:8000: отвечает, путешествий в каталоге 640\n');
    expect(formatReport({ ...base, apiAnswers: false, catalogTravels: 0 })).toContain('API стенда http://127.0.0.1:8000: НЕ отвечает — каталог не наполнен');
    expect(text).toContain('Красных спеков: 2 (прошлый прогон 2026-12-11 @ a120f78f1: 2)');
    expect(text).toContain('НОВЫЕ красные: 1\n  - e2e/new.spec.ts');
    expect(text).toContain('Починенные с прошлого прогона: 1\n  - e2e/fixed.spec.ts');
    expect(text).toContain('Красные только из-за стенда (в счёт не идут): 1\n  - e2e/web-scroll-delegation.spec.ts — API стенда не отвечает');
    expect(text).toContain('Предупреждения планировщика чанков (новых 0): 1\n  - [granular-chunks] eager request pins exceeded: app/(tabs)/travels/[param].tsx (19 > 18)');
    expect(text).toContain('- e2e/new.spec.ts\n    ✕ chromium › breaks');
    expect(text).toContain('Заметка: yarn.lock основного чекаута отличается от снимка');

    const broken = formatReport({ ...base, distBuilt: false, buildError: '[e2e-webserver] Web export exited with code 1', red: [], newRed: [], fixed: [] });
    expect(broken).toContain('Сборка e2e-dist: НЕ СОБРАНА — [e2e-webserver] Web export exited with code 1');
    expect(broken).toContain('Красных спеков: 2 (сборки нет — список перенесён из прошлого отчёта)');
  });
});

describe('nightly e2e command', () => {
  it('parses its arguments and rejects unknown ones', () => {
    expect(parseArgs([])).toMatchObject({ ref: 'origin/main', fetch: true, suite: 'regression', keepWorktree: false, dryRun: false });
    expect(parseArgs(['--ref', 'HEAD~1', '--no-fetch', '--suite', 'smoke', '--workers', '2', '--keep-worktree', '--dry-run'])).toEqual({
      ref: 'HEAD~1',
      fetch: false,
      suite: 'smoke',
      workers: 2,
      keepWorktree: true,
      dryRun: true,
      board: false,
      skipTested: false,
    });
    expect(parseArgs(['--suite', 'full', '--board', '--skip-tested'])).toMatchObject({ suite: 'full', board: true, skipTested: true });
    expect(() => parseArgs(['--only', 'x'])).toThrow('unknown argument: --only');
    expect(() => parseArgs(['--suite', 'live-contract'])).toThrow('--suite expects one of smoke, regression, full');
    expect(() => parseArgs(['--workers', '0'])).toThrow('--workers expects a positive integer');
  });

  it('never runs perf budgets in parallel and leaves them out of the default suite', () => {
    expect(suitePasses('regression', 4)).toEqual([{ name: 'fast', args: ['--grep-invert', '@perf', '--workers=4'], env: {} }]);
    expect(suitePasses('smoke', 4)).toEqual([{ name: 'smoke', args: ['--workers=4'], env: { E2E_SUITE: 'smoke' } }]);
    expect(suitePasses('full', 4).map((pass: { name: string; args: string[] }) => [pass.name, pass.args])).toEqual([
      ['fast', ['--grep-invert', '@perf', '--workers=4']],
      ['perf', ['--grep', '@perf', '--workers=1']],
    ]);
  });

  it('keeps the snapshot outside the checkout and the reports inside its ignored directory', () => {
    expect(path.relative(repoRoot, WORKTREE_PATH).startsWith('..')).toBe(true);
    expect(path.relative(repoRoot, REPORT_DIR)).toBe(path.join('.codex-temp', 'nightly-e2e'));
  });

  it('gives every non-default suite its own comparison base', () => {
    // Ручной `smoke` не подменяет `latest.json` регулярного `regression`.
    expect(reportDirFor('regression')).toBe(REPORT_DIR);
    expect(reportDirFor('smoke')).toBe(path.join(REPORT_DIR, 'smoke'));
    expect(reportDirFor('full')).toBe(path.join(REPORT_DIR, 'full'));
  });

  it('is wired as `npm run test:nightly:e2e` and prints its plan on --dry-run', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    expect(pkg.scripts['test:nightly:e2e']).toBe('node scripts/run-nightly-e2e.js');

    const dry = runNodeCli(['scripts/run-nightly-e2e.js', '--dry-run'], repoRoot);
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain('nightly-e2e: dry-run');
    expect(dry.stdout).toContain('набор regression');
    expect(dry.stdout).toContain('повторном превышении лимита байтов');

    const bad = runNodeCli(['scripts/run-nightly-e2e.js', '--bogus'], repoRoot);
    expect(bad.status).toBe(EXIT_NOT_RUN);
    expect(bad.stderr).toContain('unknown argument: --bogus');
  });
});

describe('nightly e2e stand and history (#4239)', () => {
  it('carries the last green sha forward until the suite is green again', () => {
    expect(lastGreenShaFor({ sha: 'b', distBuilt: true, redCount: 0, previous: null })).toBe('b');
    expect(lastGreenShaFor({ sha: 'b', distBuilt: true, redCount: 2, previous: { sha: 'a', distBuilt: true, redCount: 0 } })).toBe('a');
    expect(lastGreenShaFor({ sha: 'c', distBuilt: false, redCount: 0, previous: { sha: 'b', redCount: 2, lastGreenSha: 'a' } })).toBe('a');
    expect(lastGreenShaFor({ sha: 'b', distBuilt: true, redCount: 1, previous: { sha: 'a', distBuilt: true, redCount: 3 } })).toBe('');
  });

  it('starts only the local :8000 stand', () => {
    expect(isLocalStand('http://127.0.0.1:8000')).toBe(true);
    expect(isLocalStand('http://localhost:8000/')).toBe(true);
    expect(isLocalStand('http://192.168.50.36:8000')).toBe(false);
    expect(isLocalStand('https://metravel.by')).toBe(false);
  });

  it('leaves a stand that answers untouched', async () => {
    const probe = jest.fn(() => ({ answers: true, travels: 431, ready: true }));
    const stand = await ensureStand({ apiUrl: 'http://127.0.0.1:8000', logFile: '/dev/null', notes: [], startScript: '/nonexistent', probe });
    expect(stand.catalog.ready).toBe(true);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('starts a dead local stand for the run and stops it afterwards', async () => {
    const dir = makeTempDir('nightly-stand-');
    const script = path.join(dir, 'run-backend.sh');
    const pidFile = path.join(dir, 'pid');
    fs.writeFileSync(script, `echo $$ > ${pidFile}\nexec sleep 30\n`);
    let calls = 0;
    const probe = jest.fn(() => {
      calls += 1;
      return calls < 3 ? { answers: false, travels: 0, ready: false } : { answers: true, travels: 431, ready: true };
    });
    const notes: string[] = [];
    const stand = await ensureStand({ apiUrl: 'http://127.0.0.1:8000', logFile: path.join(dir, 'backend.log'), notes, startScript: script, pollMs: 20, timeoutMs: 5000, probe });
    expect(stand.catalog.ready).toBe(true);
    expect(notes.join(' ')).toContain('раннер поднял');
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    expect(() => process.kill(pid, 0)).not.toThrow();
    await stand.stop();
    await stand.stop();
    expect(() => process.kill(pid, 0)).toThrow();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('gives up on a stand that never answers and leaves no process behind', async () => {
    const dir = makeTempDir('nightly-stand-');
    const script = path.join(dir, 'run-backend.sh');
    const pidFile = path.join(dir, 'pid');
    fs.writeFileSync(script, `echo $$ > ${pidFile}\nexec sleep 30\n`);
    const probe = () => ({ answers: false, travels: 0, ready: false });
    await expect(ensureStand({ apiUrl: 'http://127.0.0.1:8000', logFile: path.join(dir, 'backend.log'), notes: [], startScript: script, pollMs: 20, timeoutMs: 200, probe }))
      .rejects.toThrow('не ответил');
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    expect(() => process.kill(pid, 0)).toThrow();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
