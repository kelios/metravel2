import { build } from 'esbuild';
import { resolve } from 'node:path';
import { test, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * Офлайн-хранилище web в двух вкладках (#5318): что переживает гонку, а что нет.
 *
 * Каталог настоящий, собран из исходников; вкладки открыты на перехваченном адресе, API не нужен.
 * Порядок шагов задаёт пауза на открытии IndexedDB, а не ожидание по времени.
 * Тесты с `test.fail()` описывают известные потери. Когда их исправят, Playwright потребует снять пометку.
 */
const ORIGIN = 'https://offline.test/';
const MANIFEST_KEY = 'offline-catalog:manifest:v1';
const SEPARATE_DATABASE = 'metravel-offline-v2';

type Bundle = typeof import('./fixtures/offlineCatalogTabs.browser') & typeof import('./fixtures/offlineLegacyEvict.browser');
type TabWindow = Window & { app: Bundle; pause: { reached: Promise<void>; resume: () => void }; result: Promise<unknown> };

let script: string;
test.beforeAll(async () => {
  const result = await build({
    absWorkingDir: process.cwd(),
    stdin: {
      contents: "export * from './e2e/fixtures/offlineCatalogTabs.browser'; export * from './e2e/fixtures/offlineLegacyEvict.browser';",
      resolveDir: resolve('.'), loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', globalName: 'app', platform: 'browser', jsx: 'automatic',
    resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.json'],
    alias: { 'react-native': 'react-native-web' },
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
  });
  script = result.outputFiles[0].text;
});
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });

async function openTabs(context: BrowserContext): Promise<[Page, Page]> {
  await context.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  const tabs: Page[] = [];
  for (let index = 0; index < 2; index += 1) {
    const page = await context.newPage();
    await page.goto(ORIGIN);
    await page.addScriptTag({ content: script });
    tabs.push(page);
  }
  return [tabs[0], tabs[1]];
}

const save = (page: Page, version: string, pinned?: boolean) => page.evaluate(([snapshot, pin]) =>
  (window as unknown as TabWindow).app.offlineCatalog.save({
    key: 'k', type: 'travel', sourceId: 1, route: '/', title: 'k', snapshot: { version: snapshot }, ...(pin === undefined ? {} : { pinned: pin }),
  }).then(() => undefined), [version, pinned] as const);

/** Останавливает n-е с этого момента открытие базы каталога, пока вкладку не отпустят. */
const pauseAtOpen = (page: Page, nth: number) => page.evaluate((target) => {
  const tab = window as unknown as TabWindow;
  const open = IDBFactory.prototype.open;
  let resume = () => {};
  let reach = () => {};
  const released = new Promise<void>((done) => { resume = done; });
  const reached = new Promise<void>((done) => { reach = done; });
  let count = 0;
  IDBFactory.prototype.open = function paused(this: IDBFactory, ...args: Parameters<IDBFactory['open']>) {
    count += 1;
    if (count !== target) return open.apply(this, args);
    const held = {} as { result?: IDBDatabase; onsuccess?: () => void };
    void released.then(() => {
      const request = open.apply(this, args);
      request.onsuccess = () => { held.result = request.result; held.onsuccess?.(); };
    });
    reach();
    return held as unknown as IDBOpenDBRequest;
  };
  tab.pause = { reached, resume };
}, nth);
const reachPause = (page: Page) => page.evaluate(() => (window as unknown as TabWindow).pause.reached);
const finish = (page: Page) => page.evaluate(async () => {
  const tab = window as unknown as TabWindow;
  tab.pause.resume();
  await tab.result;
});

const stored = (page: Page, key: string) => page.evaluate(async ([manifestKey, target]) => {
  const rows = JSON.parse(localStorage.getItem(manifestKey) ?? '[]') as Array<{ key: string; status: string; pinned: boolean }>;
  const row = rows.find((item) => item.key === target);
  const snapshot = await new Promise<unknown>((done, fail) => {
    const request = indexedDB.open('metravel-offline-v1', 1);
    request.onerror = () => fail(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const read = database.transaction('packages').objectStore('packages').get(target);
      read.onsuccess = () => { database.close(); done(read.result?.snapshot ?? null); };
      read.onerror = () => { database.close(); fail(read.error); };
    };
  });
  return { status: row?.status ?? null, pinned: row?.pinned ?? null, snapshot };
}, [MANIFEST_KEY, key] as const);

/** 20 недавних копий и одна закреплённая: ещё одна недавняя вытеснит самую старую, `travel:0`. */
const fillRecent = (page: Page) => page.evaluate(async () => {
  const { offlineCatalog } = (window as unknown as TabWindow).app;
  const now = Date.now();
  for (let index = 0; index <= 20; index += 1) {
    await offlineCatalog.save({
      key: `travel:${index}`, type: 'travel', sourceId: index, route: `/${index}`, title: `${index}`,
      pinned: index === 20, snapshot: { index }, now: now - 1000 * (40 - index),
    });
  }
});

async function pinDuringEviction(context: BrowserContext, legacy: boolean): Promise<Page> {
  const [evicting, current] = await openTabs(context);
  await fillRecent(current);
  if (legacy) {
    // Лишняя недавняя копия уже в манифесте; вкладка читает его и собирается вытеснять.
    await current.evaluate((manifestKey) => {
      const rows = JSON.parse(localStorage.getItem(manifestKey) ?? '[]') as Array<{ key: string; pinned: boolean }>;
      localStorage.setItem(manifestKey, JSON.stringify(rows.map((row) => row.key === 'travel:20' ? { ...row, pinned: false } : row)));
    }, MANIFEST_KEY);
  }
  await pauseAtOpen(evicting, 1);
  await evicting.evaluate((isLegacy) => {
    const tab = window as unknown as TabWindow;
    tab.result = isLegacy ? tab.app.legacyEvictRecent() : tab.app.offlineCatalog.setPinned('travel:20', false);
  }, legacy);
  await reachPause(evicting);
  await current.evaluate(() => (window as unknown as TabWindow).app.offlineCatalog.setPinned('travel:0', true).then(() => undefined));
  expect(await stored(current, 'travel:0')).toEqual({ status: 'ready', pinned: true, snapshot: { index: 0 } });
  await finish(evicting);
  return current;
}

test('вкладка со старым кодом уничтожает закреплённую копию, поэтому массовая очистка на web закрыта', async ({ context }) => {
  const current = await pinDuringEviction(context, true);
  expect(await stored(current, 'travel:0')).toEqual({ status: null, pinned: null, snapshot: null });
  expect(await current.evaluate(() => (window as unknown as TabWindow).app.canClearTemporaryOfflineSafely())).toBe(false);
});

test('вкладка с текущим кодом в той же гонке закреплённую копию сохраняет', async ({ context }) => {
  const current = await pinDuringEviction(context, false);
  expect(await stored(current, 'travel:0')).toEqual({ status: 'ready', pinned: true, snapshot: { index: 0 } });
});

test('закрепление во время обновления копии другой вкладкой не теряется', async ({ context }) => {
  const [saving, pinning] = await openTabs(context);
  await save(saving, 'first');
  // Открытия базы при обновлении: чтение прежней копии, затем запись новой.
  await pauseAtOpen(saving, 2);
  await saving.evaluate(() => {
    const tab = window as unknown as TabWindow;
    tab.result = tab.app.offlineCatalog.save({ key: 'k', type: 'travel', sourceId: 1, route: '/', title: 'k', snapshot: { version: 'second' } });
  });
  await reachPause(saving);
  await pinning.evaluate(() => (window as unknown as TabWindow).app.offlineCatalog.setPinned('k', true).then(() => undefined));
  expect(await stored(pinning, 'k')).toEqual({ status: 'ready', pinned: true, snapshot: { version: 'first' } });
  await finish(saving);
  const after = await stored(pinning, 'k');
  expect(after).toMatchObject({ status: 'ready', snapshot: { version: 'second' } });
  // Пометка стоит здесь, а не в начале: сбой подготовки должен остаться обычным падением.
  test.fail(true, '#5318, шаг 2: save пишет pinned из чтения до записи');
  expect(after.pinned).toBe(true);
});

test('откат неудачного сохранения не удаляет копию, которую успела записать другая вкладка', async ({ context }) => {
  const [failing, saving] = await openTabs(context);
  await failing.evaluate((manifestKey) => {
    const setItem = Storage.prototype.setItem;
    let writes = 0;
    Storage.prototype.setItem = function limited(this: Storage, key: string, value: string) {
      // Первая запись — строка downloading, вторая — ready.
      if (key === manifestKey && ++writes === 2) throw new DOMException('quota', 'QuotaExceededError');
      setItem.call(this, key, value);
    };
  }, MANIFEST_KEY);
  // Открытия базы: запись содержимого, затем его удаление при откате.
  await pauseAtOpen(failing, 2);
  await failing.evaluate(() => {
    const tab = window as unknown as TabWindow;
    tab.result = tab.app.offlineCatalog.save({ key: 'k', type: 'travel', sourceId: 1, route: '/', title: 'k', snapshot: { version: 'A' } })
      .then(() => { throw new Error('сохранение должно было отказать'); }, () => undefined);
  });
  await reachPause(failing);
  await save(saving, 'B', true);
  const saved = { status: 'ready', pinned: true, snapshot: { version: 'B' } };
  expect(await stored(saving, 'k')).toEqual(saved);
  await finish(failing);
  const after = await stored(saving, 'k');
  test.fail(true, '#5318, шаг 2: откат безусловно удаляет ключ');
  expect(after).toEqual(saved);
});

test('отдельная база не тронута старой вкладкой, а прерванная транзакция не оставляет ни строки, ни содержимого', async ({ context }) => {
  const [legacy, current] = await openTabs(context);
  await fillRecent(current);
  const isolated = (page: Page, action: 'create' | 'abort' | 'read') => page.evaluate(([name, step]) => new Promise<unknown>((done, fail) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('manifest'); request.result.createObjectStore('packages'); };
    request.onerror = () => fail(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction(['manifest', 'packages'], step === 'read' ? 'readonly' : 'readwrite');
      const stores = ['manifest', 'packages'].map((store) => transaction.objectStore(store));
      const keys = step === 'read' ? stores.map((store) => store.getAllKeys()) : [];
      if (step !== 'read') stores.forEach((store) => store.put({ step }, step));
      const end = () => { database.close(); done(keys.map((item) => item.result)); };
      transaction.oncomplete = end;
      transaction.onabort = end;
      if (step === 'abort') transaction.abort();
    };
  }), [SEPARATE_DATABASE, action] as const);
  await isolated(current, 'create');
  await isolated(current, 'abort');
  await legacy.evaluate(async (manifestKey) => {
    const rows = JSON.parse(localStorage.getItem(manifestKey) ?? '[]') as Array<{ pinned: boolean }>;
    localStorage.setItem(manifestKey, JSON.stringify(rows.map((row) => ({ ...row, pinned: false }))));
    await (window as unknown as TabWindow).app.legacyEvictRecent();
  }, MANIFEST_KEY);
  expect(await stored(current, 'travel:0')).toEqual({ status: null, pinned: null, snapshot: null });
  expect(await isolated(current, 'read')).toEqual([['create'], ['create']]);
});
