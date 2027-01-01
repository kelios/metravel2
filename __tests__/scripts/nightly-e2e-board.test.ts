import fs from 'fs';
import path from 'path';

import { validateBoardTask } from '../../scripts/lib/boardTaskContract.mjs';
import { makeTempDir } from './cli-test-utils';

/**
 * #4239: итог ночного e2e фронта уходит на борд. Красная ночь — одна карточка
 * `[FE-E2E-NIGHTLY]` на test-author, которая проходит тот же контракт, что гейт
 * карточек; следующие ночи дописываются в неё же; несостоявшаяся ночь тоже видна.
 */

const board = require('@/scripts/lib/nightlyE2eBoard');
const { buildPlist, RUN_ARGS, LABEL } = require('@/scripts/nightly-e2e-launchd');

const AT = '2026-12-16T03:52:00.000Z';

const redReport = (overrides: Record<string, unknown> = {}) => ({
  sha: 'abcdef1234567890abcdef1234567890abcdef12',
  date: '2026-12-16',
  suite: 'full',
  workers: 4,
  durationSeconds: 1240,
  distBuilt: true,
  buildError: '',
  apiUrl: 'http://127.0.0.1:8000',
  catalogTravels: 431,
  tests: 878,
  passed: 860,
  failed: 3,
  flakyTests: 2,
  skipped: 13,
  redCount: 2,
  red: [
    { file: 'e2e/footer-navigation.spec.ts', failedTests: ['chromium › footer › opens about'], flakyTests: [] },
    { file: 'e2e/map-page.spec.ts', failedTests: ['chromium › map › clusters', 'chromium › map › popup'], flakyTests: [] },
  ],
  newRed: ['e2e/footer-navigation.spec.ts'],
  fixed: [],
  lastGreenSha: '1111111222222233333334444444555555566666',
  ...overrides,
});

const fakeClient = (tasks: Array<Record<string, unknown>>) => {
  const store = new Map(tasks.map((task) => [task.id, { ...task }]));
  let nextId = 5000;
  return {
    store,
    listTasks: jest.fn(async () => [...store.values()].map(({ description: _description, ...rest }) => rest)),
    getTask: jest.fn(async (id: number) => store.get(id)),
    createTask: jest.fn(async (body: Record<string, unknown>) => {
      const created = { id: nextId++, ...body };
      store.set(created.id, created);
      return created;
    }),
    updateTask: jest.fn(async (id: number, body: Record<string, unknown>) => {
      const updated = { ...store.get(id), ...body };
      store.set(id, updated);
      return updated;
    }),
  };
};

describe('nightly e2e board card', () => {
  it.each([
    ['red night', 'red', redReport(), ''],
    ['e2e dist not built', 'red', redReport({ distBuilt: false, buildError: 'Metro export failed', red: [], redCount: 0 }), ''],
    ['night without a run', 'not-run', null, 'стенд не готов: API http://127.0.0.1:8000 не отвечает'],
  ])('a new card for a %s passes the task contract of the card gate', (_name, outcome, report, reason) => {
    const task = {
      title: board.cardTitle({ outcome, report, reason }),
      description: board.cardDescription({ outcome, report, reason, reportPath: '.codex-temp/nightly-e2e/full/2026-12-16-abcdef123.txt', at: AT }),
      area: 'front',
      kind: 'bug',
      status: 'todo',
      urgency: 'high',
      sprint: 35,
      assignee: 'test-author',
    };
    const { errors, warnings } = validateBoardTask(task, { creating: true });
    expect(errors).toEqual([]);
    expect(warnings.map((warning: { code: string }) => warning.code)).not.toContain('english-body');
    expect(task.title.startsWith(board.CARD_PREFIX)).toBe(true);
    expect(task.title.length).toBeLessThanOrEqual(255);
  });

  it('keeps long English test titles out of the prose check of the card gate', () => {
    // Первая настоящая ночь 15.12.2026 (#4243): 31 имя теста без кавычек дало предупреждение `english-body`.
    const title = 'chromium › Accessibility — keyboard › first Tab reveals a working skip link to the main content `x`';
    const report = redReport({ red: [{ file: 'e2e/site-accessibility.spec.ts', failedTests: [title], flakyTests: [] }], redCount: 1 });
    const description = board.cardDescription({ outcome: 'red', report, reportPath: 'r.txt', at: AT });
    expect(description).toContain("✕ `chromium › Accessibility — keyboard › first Tab reveals a working skip link to the main content 'x'`");
    const { warnings } = validateBoardTask({ description, area: 'front', kind: 'bug', status: 'todo', sprint: 35, assignee: 'test-author', urgency: 'high' });
    expect(warnings.map((warning: { code: string }) => warning.code)).not.toContain('english-body');
    expect(board.nightNote({ outcome: 'red', report, reportPath: 'r.txt', at: AT })).toContain('✕ `chromium › Accessibility');
  });

  it('names every red spec, marks the new one and gives the suspect range', () => {
    const description = board.cardDescription({ outcome: 'red', report: redReport(), reportPath: 'r.txt', at: AT });
    expect(description).toContain('`e2e/footer-navigation.spec.ts` — НОВЫЙ');
    expect(description).toContain('`e2e/map-page.spec.ts`');
    expect(description).toContain('✕ `chromium › map › popup`');
    expect(description).toContain('git log 111111122..abcdef123');
  });

  it('green with no open card writes nothing', async () => {
    const client = fakeClient([{ id: 1, title: `${board.CARD_PREFIX} old`, status: 'done', description: '' }]);
    const result = await board.reportToBoard({ client, outcome: 'green', report: redReport({ redCount: 0, red: [] }), at: AT });
    expect(result).toEqual({ action: 'none', id: null });
    expect(client.createTask).not.toHaveBeenCalled();
    expect(client.updateTask).not.toHaveBeenCalled();
  });

  it('a red night without an open card creates one todo card for test-author in the sprint', async () => {
    const client = fakeClient([]);
    const validate = jest.fn((task) => validateBoardTask(task, { creating: true }));
    const result = await board.reportToBoard({ client, validate, outcome: 'red', report: redReport(), reportPath: 'r.txt', sprintId: 35, at: AT });
    expect(result.action).toBe('created');
    expect(validate).toHaveBeenCalledTimes(1);
    expect(client.createTask).toHaveBeenCalledWith(expect.objectContaining({
      area: 'front', kind: 'bug', status: 'todo', assignee: 'test-author', reporter: 'nightly-e2e', sprint: 35,
    }));
  });

  it('refuses to create a card that breaks the contract', async () => {
    const client = fakeClient([]);
    const validate = () => ({ errors: [{ code: 'missing-sections' }], warnings: [] });
    await expect(board.reportToBoard({ client, validate, outcome: 'red', report: redReport(), at: AT })).rejects.toThrow('missing-sections');
    expect(client.createTask).not.toHaveBeenCalled();
  });

  it('later nights go into the work log of the open card, not into new cards', async () => {
    const description = board.cardDescription({ outcome: 'red', report: redReport(), reportPath: 'r.txt', at: '2026-12-15T03:50:00.000Z' });
    const client = fakeClient([{ id: 4300, title: `${board.CARD_PREFIX} red`, status: 'in_progress', description }]);
    const green = await board.reportToBoard({ client, outcome: 'green', report: redReport({ redCount: 0, red: [], tests: 878 }), reportPath: 'g.txt', at: AT });
    expect(green).toEqual({ action: 'appended', id: 4300 });
    const after = String(client.store.get(4300)?.description);
    const log = after.slice(after.indexOf('## Что уже сделано'), after.indexOf('## Что блокирует'));
    expect(log).toContain('2026-12-16 03:52Z: ночной e2e ЗЕЛЁНЫЙ на `abcdef123`');
    expect(client.createTask).not.toHaveBeenCalled();

    const notRun = await board.reportToBoard({ client, outcome: 'not-run', reason: 'локальный бэкенд не ответил', at: '2026-12-17T03:40:00.000Z' });
    expect(notRun.action).toBe('appended');
    expect(String(client.store.get(4300)?.description)).toContain('НЕ СОСТОЯЛСЯ — локальный бэкенд не ответил');
  });

  it('fails loudly when the board silently drops the description', async () => {
    const client = fakeClient([{ id: 7, title: `${board.CARD_PREFIX} red`, status: 'todo', description: '## Что блокирует\n' }]);
    client.updateTask.mockImplementation(async () => ({ id: 7, description: '' }));
    await expect(board.reportToBoard({ client, outcome: 'green', report: redReport({ redCount: 0, red: [] }), at: AT })).rejects.toThrow('did not keep');
  });

  it('keeps a night with many red specs inside the description limit of the card gate', async () => {
    const red = Array.from({ length: 30 }, (_, i) => ({
      file: `e2e/feature-${i}.spec.ts`,
      failedTests: Array.from({ length: 7 }, (_, j) => `chromium-mobile › home hero book layout › keeps the caption scrim readable on narrow screens ${j}`),
    }));
    const report = redReport({ red, redCount: red.length, newRed: red.map((item) => item.file) });
    const client = fakeClient([]);
    const result = await board.reportToBoard({ client, validate: validateBoardTask, outcome: 'red', report, reportPath: 'r.txt', sprintId: 35, at: AT });
    expect(result.action).toBe('created');
    const description = String(client.store.get(result.id)?.description);
    expect(description).toContain('`e2e/feature-0.spec.ts` — НОВЫЙ');
    expect(description).toMatch(/… и ещё \d+ спеков — в отчёте/);

    const note = board.nightNote({ outcome: 'red', report, reportPath: 'r.txt', at: AT });
    expect(note.length).toBeLessThan(2500);
    expect(note).toMatch(/… и ещё \d+ спеков — в отчёте/);
  });

  it('keeps all ten red specs and failure counts when their titles overflow the night note (#4304)', () => {
    const red = Array.from({ length: 10 }, (_, index) => ({
      file: 'e2e/travel-night-' + index + '.spec.ts',
      failedTests: Array.from({ length: index < 6 ? 2 : 1 }, () => 'chromium › ' + 'long title '.repeat(16)),
    }));
    const report = redReport({ red, redCount: 10, failed: 16, newRed: [red[9].file], errors: ['private raw error'] });
    const note = board.nightNote({ outcome: 'red', report, reportPath: 'r.txt', at: AT });
    for (const spec of red) {
      const row = note.split('\n').find((line: string) => line.includes(spec.file));
      expect(row).toContain('×' + spec.failedTests.length);
    }
    expect(note).toContain('travel-night-9.spec.ts` — НОВЫЙ');
    expect(note).not.toContain('private raw error');
    expect(note).not.toContain('спеков — в отчёте');
    expect(note.split('\n').slice(1).join('\n').length).toBeLessThanOrEqual(1500);
  });

  it('keeps a short final file when all the headers fit exactly (#4304)', () => {
    const red = Array.from({ length: 10 }, (_, index) => ({
      file: 'e2e/' + String(index).padEnd(index === 9 ? 3 : 142, 'x') + '.spec.ts',
      failedTests: ['chromium › a long title'],
    }));
    const headers = red.map(({ file }) => '  - `' + file + '` ×1').join('\n');
    expect(headers).toHaveLength(1500);
    const report = redReport({ red, redCount: 10, failed: 10, newRed: [] });
    const note = board.nightNote({ outcome: 'red', report, reportPath: 'r.txt', at: AT });
    expect(note.split('\n').slice(1).join('\n')).toBe(headers);
  });

  it('classifies the night: a planner warning alone is not red', () => {
    expect(board.outcomeOf(null)).toBe('not-run');
    expect(board.outcomeOf(redReport())).toBe('red');
    expect(board.outcomeOf(redReport({ distBuilt: false, redCount: 0 }))).toBe('red');
    expect(board.outcomeOf(redReport({ redCount: 0, newPlannerWarnings: ['[granular-chunks] x'] }))).toBe('green');
  });
});

describe('nightly e2e board transport', () => {
  it('reads the token from .secrets and builds the tasks URL without a doubled /api', () => {
    const root = makeTempDir('nightly-board-');
    fs.mkdirSync(path.join(root, '.secrets'));
    fs.writeFileSync(path.join(root, '.secrets', 'metravel-task-board.env'), 'METRAVEL_TASK_BOARD_API_TOKEN="tok"\nMETRAVEL_TASK_BOARD_BASE_URL=https://metravel.by/api/\n');
    expect(board.readBoardConfig({ mainRoot: root, env: {} })).toEqual({ apiBase: 'https://metravel.by/api/tasks/', token: 'tok' });
    expect(board.readBoardConfig({ mainRoot: path.join(root, 'missing'), env: {} })).toBeNull();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('uses the Token scheme and retries a one-off 502', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce({ ok: false, status: 502, text: async () => 'bad gateway' })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ id: 1 }] });
    const client = board.createBoardClient({ apiBase: 'https://b/api/tasks/', token: 'tok', fetchImpl, retryDelayMs: 1 });
    await expect(client.listTasks()).resolves.toEqual([{ id: 1 }]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Token tok');
    // Только карточки ночного e2e фронта, а не весь борд.
    expect(fetchImpl.mock.calls[0][0]).toBe(`https://b/api/tasks/?area=front&query=${encodeURIComponent(board.CARD_PREFIX)}`);
  });

  it('does not retry a 4xx', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: false, status: 400, text: async () => '{"title":["too long"]}' });
    const client = board.createBoardClient({ apiBase: 'https://b/api/tasks/', token: 'tok', fetchImpl, retryDelayMs: 1 });
    await expect(client.createTask({ title: 'x' })).rejects.toThrow('HTTP 400');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('nightly e2e launchd agent', () => {
  it('runs the full suite with the board from the main checkout every night after the backend nightly', () => {
    const plist = buildPlist({ nodePath: '/n/bin/node', mainRoot: '/repo', logFile: '/repo/.codex-temp/nightly-e2e/launchd.log', home: '/h' });
    expect(plist).toContain(`<string>${LABEL}</string>`);
    expect(RUN_ARGS).toEqual(['--suite', 'full', '--board', '--skip-tested']);
    expect(plist).toContain('<string>/repo/scripts/run-nightly-e2e.js</string>');
    expect(plist).toContain('<key>Hour</key><integer>3</integer>');
    expect(plist).toContain('<key>Minute</key><integer>30</integer>');
    expect(plist).toMatch(/<key>PATH<\/key><string>\/n\/bin:\/opt\/homebrew\/bin/);
    expect(plist).toContain('<key>WorkingDirectory</key><string>/repo</string>');
    // Сироты прогона (веб-сервер e2e, браузеры) launchd добивает по группе процессов.
    expect(plist).not.toContain('AbandonProcessGroup');
  });
});
