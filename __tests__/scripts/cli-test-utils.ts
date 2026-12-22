import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';

const { spawnSyncWithStdin } = require('../../scripts/lib/runSyncWithStdin');

export type CliRunResult = {
  status: number;
  stdout: string;
  stderr: string;
};

export const runNodeCli = (
  args: string[],
  env: Record<string, string> = {},
  options: { cwd?: string; input?: string; timeoutMs?: number; maxBufferBytes?: number } = {},
): CliRunResult => {
  // Legacy CLI regression servers use ephemeral loopback ports. Inject the
  // explicit isolated token fixture through a test-only preload; production
  // binaries keep their exact origin allowlist and never consume this hook.
  const target = args.map((arg, index) => arg.startsWith('--api-url=') ? arg.slice(10) : arg === '--api-url' ? args[index + 1] : '').find(Boolean) || env.METRAVEL_API;
  if (!target || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+(?:\/api)?\/?$/.test(target)) {
    return runCli(process.execPath, args, { env, ...options });
  }
  const homeDir = makeTempDir('metravel-cli-auth-fixture-');
  const preload = path.join(homeDir, 'token-fixture.cjs');
  const helper = path.resolve(process.cwd(), 'scripts/lib/metravel-tool-session.js');
  const kernel = path.resolve(process.cwd(), 'scripts/lib/metravel-token.js');
  const transport = path.resolve(process.cwd(), 'scripts/lib/metravel-token-transport.js');
  writeTextFile(preload, `
    process.env.NODE_ENV = 'test';
    const helper = require(${JSON.stringify(helper)});
    const {createTokenSession} = require(${JSON.stringify(kernel)});
    const {trustedRequest} = require(${JSON.stringify(transport)});
    const homeDir = ${JSON.stringify(homeDir)};
    const declared = new URL(${JSON.stringify(target)}).origin;
    helper.createToolSession = (options = {}) => {
      const origin = new URL(options.origin || declared).origin;
      if (origin !== declared) throw new Error('fixture target mismatch');
      const profile = options.profile || 'qa104', expectedUserId = options.expectedUserId || 104;
      const fixture = {origin, homeDir, fetchImpl: async (url, init) =>
        new URL(url).pathname === '/api/user/me/'
          ? new Response(JSON.stringify({id: expectedUserId}), {status: 200})
          : fetch(url, init)};
      return createTokenSession({...options, origin, profile, expectedUserId, homeDir, fixture,
        sources: [{kind:'value', value: options.explicit || process.env.METRAVEL_TOKEN || 'test'}], refreshPolicy: 'never'});
    };
    helper.bodyMaintenanceSession = (options = {}) => helper.createToolSession({...options, profile:'owner', expectedUserId:1});
    helper.publicRequest = (base, endpoint, init) => trustedRequest(declared, endpoint, init, {fixture: {origin:declared, homeDir, fetchImpl:fetch}, allowRedirectStatus:true});
  `);
  try {
    return runCli(process.execPath, ['--require', preload, ...args], { env, ...options });
  } finally { removeDir(homeDir); }
};

// Без потолка висящий дочерний CLI стоит вечно при 0% CPU, а `--runInBand`
// замораживает вместе с ним весь test:run: spawnSync блокирует event loop, и
// jest-таймаут теста сработать не может. Долгие CLI передают свой `timeoutMs`.
export const DEFAULT_CLI_TIMEOUT_MS = 120_000;

export const runCli = (
  command: string,
  args: string[],
  options: { cwd?: string; env?: Record<string, string>; input?: string; timeoutMs?: number; maxBufferBytes?: number } = {},
): CliRunResult => {
  if (options.maxBufferBytes !== undefined && (!Number.isSafeInteger(options.maxBufferBytes) || options.maxBufferBytes <= 0 || options.maxBufferBytes > 32 * 1024 * 1024)) {
    throw new RangeError('maxBufferBytes must be a positive integer no greater than 32 MiB');
  }
  if (command === process.execPath && !args.includes('--require') && options.env?.METRAVEL_API && /^http:\/\/(?:127\.0\.0\.1|localhost):\d+/.test(options.env.METRAVEL_API)) {
    return runNodeCli(args, options.env, { cwd: options.cwd, input: options.input, timeoutMs: options.timeoutMs, maxBufferBytes: options.maxBufferBytes });
  }
  const result = spawnSyncWithStdin(command, args, {
    encoding: 'utf8',
    cwd: options.cwd,
    env: { ...process.env, ...(options.env ?? {}) },
    input: options.input,
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: options.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS,
    ...(options.maxBufferBytes === undefined ? {} : { maxBuffer: options.maxBufferBytes }),
    // SIGKILL: процесс, перехвативший SIGTERM, иначе пережил бы таймаут.
    killSignal: 'SIGKILL',
  });
  const stderr = String(result.stderr ?? '');
  // Причина падения самого запуска (ETIMEDOUT, ENOENT) — в stderr, иначе тест
  // видит только status 1 без объяснения.
  const failure = result.error as NodeJS.ErrnoException | undefined;
  const reason = failure?.code === 'ETIMEDOUT'
    ? `runCli: ${command} убит по таймауту ${options.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS} мс (ETIMEDOUT)`
    : failure ? `runCli: ${command} не запустился: ${failure.message}` : '';
  return {
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ''),
    stderr: reason ? `${stderr}${stderr && !stderr.endsWith('\n') ? '\n' : ''}${reason}\n` : stderr,
  };
};

/**
 * Команда в чистом окружении (`env -i`): отрезает GIT_DIR/GIT_INDEX_FILE хука
 * pre-push, но сохраняет PATH и HOME — системный gitconfig может включать
 * `~/…`, и без HOME git падает с 128 (#3681, #2928). Единственный способ
 * собрать `env -i` в тестах: переменные теста идут поверх PATH и HOME.
 */
export const runIsolatedCli = (
  command: string,
  args: string[],
  cwd: string,
  env: Record<string, string> = {},
): CliRunResult => {
  const variables = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: process.env.HOME || '', ...env };
  return runCli('env', ['-i', ...Object.entries(variables).map(([name, value]) => `${name}=${value}`), command, ...args], { cwd });
};

export const runIsolatedGit = (args: string[], cwd: string): CliRunResult => runIsolatedCli('git', args, cwd);

export const writeJsonFile = (filePath: string, payload: unknown) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(payload), 'utf8');
};

export const writeTextFile = (filePath: string, content: string) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
};

export const makeTempDir = (prefix: string, options: { root?: string } = {}) => {
  const root = options.root ?? os.tmpdir();
  fs.mkdirSync(root, { recursive: true });
  return fs.mkdtempSync(path.join(root, prefix));
};

const LOCAL_REQUIRE = /require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;

const resolveLocalModule = (fromFile: string, specifier: string): string | null => {
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const candidate of [base, `${base}.js`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.js')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
};

/**
 * Копия скрипта в песочнице вместе со всем, что он подключает по относительному пути.
 * Список зависимостей читается из `require('./…')` самого скрипта и его модулей, а не
 * ведётся в тесте руками: новая зависимость скрипта (#5229 → #5289, `./lib/prodLoadGate`)
 * не ломает тест с `Cannot find module`. Пути сохраняются от корня репозитория.
 * Возвращает скопированные пути — тест может проверить, что замыкание не пустое.
 */
export const copyScriptWithLocalRequires = (
  sandboxDir: string,
  scriptPath: string,
  options: { repoRoot?: string } = {},
): string[] => {
  const repoRoot = options.repoRoot ?? process.cwd();
  const copied: string[] = [];
  const queue = [path.resolve(repoRoot, scriptPath)];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const relative = path.relative(repoRoot, file);
    if (relative.startsWith('..') || relative.split(path.sep).includes('node_modules')) continue;
    const target = path.join(sandboxDir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
    copied.push(relative.split(path.sep).join('/'));
    if (file.endsWith('.json')) continue;
    for (const match of fs.readFileSync(file, 'utf8').matchAll(LOCAL_REQUIRE)) {
      const resolved = resolveLocalModule(file, match[1]);
      if (resolved) queue.push(resolved);
    }
  }
  return copied.sort();
};

export const removeDir = (dirPath: string) => {
  fs.rmSync(dirPath, { recursive: true, force: true });
};

export type StubServer = {
  origin: string;
  stop: () => void;
};

/**
 * Поднимает HTTP-стаб отдельным процессом и ждёт от него строку `PORT=<порт>`
 * в stdout.
 *
 * Отдельный процесс здесь обязателен: CLI в этих тестах запускается через
 * `spawnSync` и блокирует event loop, поэтому сервер внутри Jest не успел бы
 * ответить ни на один запрос.
 *
 * stderr стаба копится и попадает в текст ошибки: без него падение самого
 * сервера (синтаксис в источнике, занятый порт) выглядит как молчаливый
 * таймаут без причины.
 */
export const startStubServer = async (
  source: string,
  dir: string,
  options: { timeoutMs?: number } = {},
): Promise<StubServer> => {
  // Меньше 5000: столько jest по умолчанию отводит хуку (`testTimeout` не задан
  // ни в jest.config.js, ни в пресете jest-expo). С бОльшим значением хук
  // умирал бы первым — по своему безличному сообщению, а собранный тут stderr
  // сервера в отчёт не попадал бы вовсе.
  const timeoutMs = options.timeoutMs ?? 4000;
  const serverFile = path.join(dir, 'server.js');
  writeTextFile(serverFile, source);

  const server = spawn(process.execPath, [serverFile], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  server.stderr.setEncoding('utf8');
  server.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });

  const failure = (reason: string) => {
    const details = stderr.trim();
    return new Error(`тестовый сервер не поднялся: ${reason}${details ? `\n${details}` : ''}`);
  };

  try {
    const port = await new Promise<string>((resolve, reject) => {
      // Порт печатается одной строкой, но stdout приходит чанками: копим весь
      // вывод, иначе `PORT=` может разъехаться по границе чанка.
      let stdout = '';
      const timer = setTimeout(() => reject(failure(`нет строки PORT= за ${timeoutMs} мс`)), timeoutMs);
      const settle = (finish: () => void) => {
        clearTimeout(timer);
        finish();
      };

      server.stdout.setEncoding('utf8');
      server.stdout.on('data', (chunk: string) => {
        stdout += chunk;
        const match = /PORT=(\d+)/.exec(stdout);
        if (!match) return;
        settle(() => resolve(match[1]));
      });
      server.on('error', (error) => settle(() => reject(error)));
      // Процесс, умерший до `PORT=`, — это ошибка сразу, а не через таймаут.
      // `close` вместо `exit`: к нему stderr уже дочитан целиком.
      server.on('close', (code) => settle(() => reject(failure(`процесс завершился с кодом ${code}`))));
    });

    return {
      origin: `http://127.0.0.1:${port}`,
      stop: () => {
        server.kill();
      },
    };
  } catch (error) {
    server.kill();
    throw error;
  }
};
