import fs from 'node:fs';
import path from 'node:path';

import { copyScriptWithLocalRequires, makeTempDir, runCli, runNodeCli } from './cli-test-utils';

let dir: string;
let sandboxFiles: string[];

beforeEach(() => {
  dir = makeTempDir('quest-media-test-');
  // Копия скрипта читает свои модули рядом с собой; их список берётся из его же `require`
  // (#5289): выбор режима (#3304) и шлюз нагрузки на прод (#5229) приезжают без правки теста.
  sandboxFiles = copyScriptWithLocalRequires(dir, 'scripts/upload-quest-media.js');
  // Только IHDR: операторский гейт читает размер, содержимое файла не декодирует.
  const png = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(png);
  png.writeUInt32BE(13, 8);
  png.write('IHDR', 12);
  png.writeUInt32BE(1536, 16);
  png.writeUInt32BE(1024, 20);
  for (const name of ['krakowDragon', 'pakocim']) {
    const assets = path.join(dir, 'assets/quests', name);
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(assets, 'cover.png'), png);
  }
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

// Боевой путь — только с явным `--apply` (#3304); пробные прогоны передают свой набор флагов.
function run(mode: string, args: string[] = ['--apply']) {
  const preload = path.join(dir, 'fetch.cjs');
  // Подменяется только транспорт; запускается настоящий CLI, FormData и exit code.
  fs.writeFileSync(preload, `
    const fs = require('node:fs');
    const calls = [];
    const saved = new Map();
    const mode = ${JSON.stringify(mode)};
    process.on('exit', () => fs.writeFileSync(${JSON.stringify(path.join(dir, 'calls.json'))}, JSON.stringify(calls)));
    global.fetch = async (url, options = {}) => {
      const method = options.method || 'GET';
      const fields = options.body ? Array.from(options.body.keys()) : [];
      calls.push({ url, method, fields });
      const fail = (status) => ({ ok: false, status, text: async () => 'refused' });
      const ok = (data) => ({ ok: true, status: 200, json: async () => data });
      if (mode === 'bundle-fails') return fail(403);
      if (method === 'PATCH') {
        if (mode === 'patch-fails' && url.includes('/101/')) return fail(400);
        const id = url.includes('/101/') ? 101 : 102;
        // #5266: ответа не дождались. В одном случае сервер файл принял, в другом — нет.
        if (mode === 'timeout-lost') throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
        if (mode === 'gateway-written') { saved.set(id, true); return fail(504); }
        if (mode === 'timeout-written') {
          saved.set(id, true);
          throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_HEADERS_TIMEOUT' } });
        }
        if (fields.includes('cover_image') && mode !== 'ignored') saved.set(id, true);
        // Ответ PATCH намеренно не содержит cover_url — так устроен write serializer.
        return ok({ id, cover_image: '/stored.png' });
      }
      const id = url.includes('krakow-dragon') ? 101 : 102;
      if (saved.has(id) && mode === 'readback-fails') return fail(503);
      return ok({ id, cover_url: saved.has(id)
        ? (mode === 'empty' ? '' : '/new-' + id + '.webp')
        : '/old-' + id + '.webp', steps: [] });
    };
  `);
  const result = runNodeCli(['--require', preload, path.join(dir, 'scripts/upload-quest-media.js'),
    '--api-url=http://localhost:8000', ...args], { QUEST_MEDIA_CONFIRM_DELAY_MS: '0' });
  return { ...result, calls: JSON.parse(fs.readFileSync(path.join(dir, 'calls.json'), 'utf8')) };
}

it('отправляет cover_image и печатает успех только после повторного GET с новым cover_url', () => {
  const result = run('success');
  expect(result.status).toBe(0);
  expect(result.stdout.match(/✅ cover загружен/g)).toHaveLength(2);
  expect(result.calls.map((call: { method: string }) => call.method)).toEqual([
    'GET', 'PATCH', 'GET', 'GET', 'PATCH', 'GET',
  ]);
  expect(result.calls[1]).toEqual({
    url: 'http://localhost:8000/api/quests/101/', method: 'PATCH', fields: ['cover_image'],
  });
});

it.each(['ignored', 'empty', 'readback-fails'])('не выдаёт успех, когда PATCH 200, но чтение не подтверждает запись (%s)', (mode) => {
  const result = run(mode);
  expect(result.status).toBe(1);
  expect(result.stdout).not.toContain('✅ cover загружен');
  expect(result.stdout).not.toContain('альтернативный подход');
  expect(result.stderr).toContain('Не подтверждено загрузок: 2');
});

// #5266/#5302: an unacknowledged write is unknown; no replay.
it.each(['timeout-written', 'gateway-written'])('ambiguous response with changed cover URL stays unknown and never replays: %s', (mode) => {
  const result = run(mode);
  expect(result.status).toBe(1);
  expect(result.stdout).not.toContain('✅ cover загружен');
  const summaryHeading = "Не подтверждено загрузок: 2";
  const summaryIndex = result.stderr.indexOf(summaryHeading);
  expect(summaryIndex).toBeGreaterThan(-1);
  const perItem = result.stderr.slice(0, summaryIndex);
  const summary = result.stderr.slice(summaryIndex);
  for (const id of ["krakow-dragon", "pakocim-voices"]) {
    const detail = `${id}: cover: загрузка не подтверждена — ответ не получен, исход неизвестен: наблюдалась смена адресов (cover_url)`;
    expect(perItem).toContain(`  ❌ ${detail}`);
    expect(summary).toContain(`  - ${detail}`);
  }
  expect(result.stderr).toContain('Не подтверждено загрузок: 2');
  expect(result.stderr).toContain('Повторно не загружать без независимого подтверждения результата');
  expect(result.calls.map((call: { method: string }) => call.method)).toEqual([
    'GET', 'PATCH', 'GET', 'GET', 'PATCH', 'GET',
  ]);
});

it('ambiguous response with unchanged cover URL stays unknown after three reads and never replays', () => {
  const result = run('timeout-lost');
  expect(result.status).toBe(1);
  expect(result.stdout).not.toContain('✅ cover загружен');
  expect(result.stderr).toContain('ответ не получен, исход неизвестен: контрольных чтений: 3');
  expect(result.stderr).toContain('Повторно не загружать без независимого подтверждения результата');
  expect(result.stderr).not.toContain('запись не прошла');
  expect(result.stderr).toContain('Не подтверждено загрузок: 2');
  expect(result.calls.map((call: { method: string }) => call.method)).toEqual([
    'GET', 'PATCH', 'GET', 'GET', 'GET', 'GET', 'PATCH', 'GET', 'GET', 'GET',
  ]);
});

it('продолжает следующий квест после отказа PATCH, сохраняя ошибочный exit code', () => {
  const result = run('patch-fails');
  expect(result.status).toBe(1);
  expect(result.stdout.match(/✅ cover загружен/g)).toHaveLength(1);
  expect(result.stderr).toContain('HTTP 400');
  expect(result.calls.map((call: { method: string }) => call.method)).toEqual(['GET', 'PATCH', 'GET', 'PATCH', 'GET']);
});

it('возвращает ошибку при недоступности исходного bundle и не отправляет PATCH', () => {
  const result = run('bundle-fails');
  expect(result.status).toBe(1);
  expect(result.calls.every((call: { method: string }) => call.method === 'GET')).toBe(true);
  expect(result.stderr).toContain('HTTP 403');
});

it('явно отклоняет видео, постер и картинки шагов вместо PATCH неподдерживаемых полей', () => {
  const scriptPath = path.join(dir, 'scripts/upload-quest-media.js');
  fs.writeFileSync(scriptPath, fs.readFileSync(scriptPath, 'utf8')
    .replace('stepImages: {},', "stepImages: { first: '1.png' },")
    .replace('finalePoster: null,', "finalePoster: 'poster.png',"));
  for (const file of ['krakowDragon.mp4', '1.png', 'poster.png']) {
    fs.writeFileSync(path.join(dir, 'assets/quests/krakowDragon', file), 'fixture');
  }
  const result = run('success');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('/api/quest-finales/{id}/ с полем video');
  expect(result.stderr).toContain('/api/quest-finales/{id}/ с полем poster');
  expect(result.stderr).toContain('/api/quest-steps/{id}/ с полем image');
  expect(result.stderr).toContain('Не подтверждено загрузок: 3');
  expect(result.calls.filter((call: { method: string }) => call.method === 'PATCH')
    .every((call: { fields: string[] }) => call.fields.join() === 'cover_image')).toBe(true);
});

it.each([[['--dry-run']], [[]]])('пробный прогон %j сохраняет инвентаризацию и не выполняет сетевых запросов', (args) => {
  const result = run('success', args);
  expect(result.status).toBe(0);
  expect(result.calls).toEqual([]);
  expect(result.stdout).toContain('Режим: DRY RUN');
  expect(result.stdout).toContain('Файлов: 2');
  expect(result.stdout).toContain('1536');
});

it('песочница собрана из require скрипта и держит журнал бюджета прода у себя', () => {
  // #5289: шлюз нагрузки (#5229) приехал в копию без правки списка в тесте.
  expect(sandboxFiles).toEqual(expect.arrayContaining([
    'scripts/upload-quest-media.js',
    'scripts/lib/prodLoadGate.js',
    'scripts/lib/prodLoadBudget.js',
    'scripts/lib/prodLoadLedger.js',
    'scripts/build-lock.js',
  ]));
  // Корень журнала у копии — сама песочница (она вне git), а не общий `.codex-temp/ops` машины.
  const probe = runCli(process.execPath, ['-e',
    `process.stdout.write(require(${JSON.stringify(path.join(dir, 'scripts/build-lock.js'))}).resolveLockRoot())`]);
  expect(probe.status).toBe(0);
  expect(fs.realpathSync(probe.stdout)).toBe(fs.realpathSync(dir));
  // Прогон идёт на localhost: в бюджет прода он не записывает ничего даже у себя.
  const result = run('ok');
  expect(result.status).toBe(0);
  expect(fs.existsSync(path.join(dir, '.codex-temp/ops/prod-load.json'))).toBe(false);
});
