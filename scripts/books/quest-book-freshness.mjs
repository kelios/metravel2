#!/usr/bin/env node
// Свежесть снимка каталога книг квестов (#5267).
//
// `data/travelBooks/quests/catalog.json` — закреплённый снимок сайта: сборщик
// томов в сеть не ходит и сверяет только контрольные суммы своих же файлов.
// Квесты при этом живут: 22.12.2026 у 14 из 155 квестов обложка снимка уже не
// открывалась (замена обложки удаляет прежний файл), а у переписанных маршрутов
// разошлись число точек, названия шагов и вступление. Книга из такого снимка
// собралась бы без единой ошибки — и вела бы по QR на другой маршрут.
//
// Проверка сравнивает снимок с сайтом и называет расхождения списком до сборки:
//   node scripts/books/quest-book-freshness.mjs            — каталог: обложка, точки, длительность, название, адрес
//   node scripts/books/quest-book-freshness.mjs --deep     — плюс состав точек и вступление квестов, вошедших в тома
//   node scripts/books/quest-book-freshness.mjs --probe-covers — плюс запрос каждого адреса обложки снимка
//   --json — отчёт целиком; --write-snapshot <файл> — сохранить свежий список BY/PL для пересборки снимка
//   --data-dir <каталог> --source-root <каталог> — сверить готовящуюся редакцию, а не изданную
// Exit 1 — снимок устарел. Итог пишется квитанцией в `.codex-temp/books-quests/freshness.json`;
// `build-quest-books.mjs` не начинает сборку без свежей квитанции глубокой проверки.
import '../lib/prodLoadGate.js';
import questProtocol from '../lib/questProtocol.js';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const QUEST_CATALOG_SOURCE = 'https://metravel.by/api/quests/?lang=ru&limit=500';
export const FRESHNESS_RECEIPT = '.codex-temp/books-quests/freshness.json';
export const FRESHNESS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ORIGIN = 'https://metravel.by';
const DATA_DIR = 'data/travelBooks/quests';
const BOOK_COUNTRIES = new Set(['BY', 'PL']);
const isBookQuest = quest => BOOK_COUNTRIES.has(String(quest.countryCode).toUpperCase());

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const parseMaybeJson = value => (typeof value === 'string' ? JSON.parse(value) : value);
const text = value => (typeof value === 'string' ? value : '');

function ownUrl(value) {
  const url = new URL(value);
  if (url.origin !== ORIGIN || url.username || url.password) throw new Error('Чужой адрес источника: ' + url.origin);
  return url;
}

async function getJson(fetchImpl, url) {
  const response = await fetchImpl(ownUrl(url).href, {headers: {Accept: 'application/json', ...questProtocol.QUEST_PROTOCOL_HEADERS}, signal: AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return response.json();
}

/** Теги списка сайта — карта флагов; снимок хранит их списком. */
export function tagList(value) {
  if (Array.isArray(value)) return value.filter(tag => typeof tag === 'string' && tag.trim());
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).filter(([, enabled]) => enabled === true).map(([tag]) => tag);
}

/**
 * Полный опубликованный каталог сайта, страница за страницей, по одному запросу.
 * В каталог книг (`buildQuestBookCatalog`, `source-quest-books.mjs`) идут только
 * квесты BY/PL — их отбирает `--write-snapshot`.
 */
export async function fetchPublishedQuestCatalog({fetchImpl = fetch, source = QUEST_CATALOG_SOURCE, now = () => new Date()} = {}) {
  const quests = [];
  let next = source, pages = 0, total = 0;
  while (next) {
    const page = await getJson(fetchImpl, next);
    if (!page || !Array.isArray(page.results) || !Number.isSafeInteger(page.count)) throw new Error('Неожиданная форма списка квестов');
    pages += 1; total = page.count;
    for (const quest of page.results) {
      quests.push({
        id: quest.id, questId: quest.quest_id, title: quest.title, points: quest.points,
        cityId: quest.city_id, cityName: quest.city_name, cityAlias: quest.city_alias,
        countryCode: quest.country_code, countryId: quest.country_id,
        durationMinutes: quest.duration_min, difficulty: quest.difficulty, tags: quest.tags, coverUri: quest.cover_url,
        coverOriginalUri: quest.media?.cover?.variants?.original ?? null,
      });
    }
    if (pages > 200) throw new Error('Список квестов не заканчивается');
    next = page.next || null;
  }
  if (quests.length !== total) throw new Error(`Список квестов неполон: ${quests.length} из ${total}`);
  return {checkedAt: now().toISOString(), source, pages, total, quests};
}

const sameList = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
const sortedTags = value => [...tagList(value)].sort();

/** Состав точек маршрута в порядке прохождения: то, что напечатано в томе. */
const routeOf = points => points.map(point => [text(point.stepId ?? point.step_id), text(point.title), text(point.location)].join(' | '));
/** Координаты печатаются картой маршрута, роль — пометкой «по желанию». */
const POINT_FACTS = [
  ['coordinates', point => `${Number(point.lat)}, ${Number(point.lng)}`],
  ['role', point => text(point.role ?? point.point_role)],
];

/**
 * Расхождения снимка с сайтом. Чистая функция: сеть и файлы — у вызывающего.
 *
 * @param {object} input
 * @param {object} input.catalog    `catalog.json`
 * @param {object} input.selection  `selection.json`
 * @param {object[]} [input.volumes] тома (`by-volume-1.json`, `pl-volume-1.json`)
 * @param {object} input.live       список сайта от `fetchPublishedQuestCatalog`
 * @param {Map<number, object>} [input.bundles]       бандлы сайта по id — глубокая проверка вошедших в тома
 * @param {Map<number, object>} [input.sourceBundles] бандлы, с которых собраны тома (вступление)
 * @param {Map<string, number>} [input.coverStatus]   HTTP-статус адреса обложки снимка
 */
export function compareQuestBookSnapshot({catalog, selection, volumes = [], live, bundles, sourceBundles, coverStatus}) {
  const liveById = new Map(live.quests.map(quest => [quest.id, quest]));
  const rowById = new Map(selection.rows.map(row => [row.id, row]));
  const entryById = new Map(volumes.flatMap(volume => volume.quests).map(entry => [entry.id, entry]));
  const findings = [];
  const add = (quest, kind, snapshot, site) => findings.push({
    id: quest.id, questId: quest.questId, status: rowById.get(quest.id)?.status ?? 'unknown', kind, snapshot, live: site,
  });

  for (const quest of catalog.quests) {
    const site = liveById.get(quest.id);
    if (!site || site.questId !== quest.questId) { add(quest, 'removed', quest.questUrl, site ? site.questId : null); continue; }
    const siteUrl = `${ORIGIN}/quests/${site.cityAlias}/${site.questId}`;
    if (siteUrl !== quest.questUrl) add(quest, 'url', quest.questUrl, siteUrl);
    const siteCover = site.coverOriginalUri ?? site.coverUri ?? null;
    if (siteCover !== quest.coverUri) add(quest, 'cover', quest.coverUri, siteCover);
    // Отдельной строкой: адрес снимка сайт уже не отдаёт — байты этой обложки взять негде.
    if (coverStatus && coverStatus.has(quest.coverUri) && coverStatus.get(quest.coverUri) !== 200) {
      add(quest, 'cover-unavailable', quest.coverUri, `HTTP ${coverStatus.get(quest.coverUri)}`);
    }
    if (site.points !== quest.pointCount) add(quest, 'points', quest.pointCount, site.points);
    if (site.durationMinutes !== quest.durationMinutes) add(quest, 'duration', quest.durationMinutes, site.durationMinutes);
    if (site.title !== quest.title) add(quest, 'title', quest.title, site.title);
    if (site.cityName !== quest.city) add(quest, 'city', quest.city, site.cityName);
    if (site.difficulty !== quest.difficulty) add(quest, 'difficulty', quest.difficulty, site.difficulty);
    if (!sameList(sortedTags(site.tags), sortedTags(quest.tags))) add(quest, 'tags', sortedTags(quest.tags).join(', '), sortedTags(site.tags).join(', '));

    // Глубокая проверка — только у квестов, напечатанных в томах: там стоят
    // названия точек и сюжет, собранный по вступлению.
    const entry = entryById.get(quest.id);
    const bundle = entry && bundles ? bundles.get(quest.id) : null;
    if (!entry || !bundle) continue;
    const printed = routeOf(entry.points);
    const sitePoints = parseMaybeJson(bundle.steps) ?? [];
    const current = routeOf(sitePoints);
    if (!sameList(printed, current)) {
      const firstDiff = printed.findIndex((value, index) => value !== current[index]);
      const at = firstDiff === -1 ? printed.length : firstDiff;
      add(quest, 'steps', `${printed.length} точек; расхождение с точки ${at + 1}: ${printed[at] ?? '—'}`, `${current.length} точек; ${current[at] ?? '—'}`);
    } else {
      for (const [kind, factOf] of POINT_FACTS) {
        const at = entry.points.findIndex((value, index) => factOf(value) !== factOf(sitePoints[index]));
        if (at !== -1) add(quest, kind, `с точки ${at + 1}: ${factOf(entry.points[at])}`, factOf(sitePoints[at]));
      }
    }
    const source = sourceBundles ? sourceBundles.get(quest.id) : null;
    if (source) {
      const before = text(parseMaybeJson(source.intro)?.story).trim();
      const after = text(parseMaybeJson(bundle.intro)?.story).trim();
      if (before !== after) add(quest, 'intro', `${before.length} знаков`, `${after.length} знаков`);
    }
  }

  const known = new Set(catalog.quests.map(quest => quest.id));
  const newOnSite = live.quests
    .filter(quest => isBookQuest(quest) && !known.has(quest.id))
    .map(quest => ({id: quest.id, questId: quest.questId, country: String(quest.countryCode).toUpperCase(), title: quest.title}));

  const staleQuests = new Set(findings.map(finding => finding.id));
  return {
    status: findings.length ? 'stale' : 'fresh',
    findings,
    newOnSite,
    summary: {
      snapshotQuests: catalog.quests.length,
      snapshotDate: catalog.verifiedAt,
      liveTotal: live.total,
      staleQuests: staleQuests.size,
      staleIncluded: [...staleQuests].filter(id => rowById.get(id)?.status === 'included').length,
      byKind: findings.reduce((counts, finding) => ({...counts, [finding.kind]: (counts[finding.kind] ?? 0) + 1}), {}),
      newOnSite: newOnSite.length,
      // Сколько квестов отбор включает в тома: глубокая сверка обязана покрыть каждый.
      deepExpected: selection.rows.filter(row => row.status === 'included').length,
      deepCompared: bundles ? [...entryById.keys()].filter(id => bundles.has(id)).length : 0,
      introCompared: bundles && sourceBundles ? [...entryById.keys()].filter(id => bundles.has(id) && sourceBundles.has(id)).length : 0,
    },
  };
}

const KIND_LABELS = {
  removed: 'квест снят с сайта',
  url: 'адрес квеста (QR в книге ведёт по прежнему)',
  cover: 'обложка сменилась',
  'cover-unavailable': 'адрес обложки снимка не открывается',
  points: 'число точек',
  duration: 'длительность, мин',
  title: 'название',
  city: 'город',
  difficulty: 'сложность',
  tags: 'метки',
  steps: 'состав или названия точек',
  coordinates: 'координаты точек (карта маршрута)',
  role: 'роль точек',
  intro: 'вступление',
};

/** Отчёт для оператора: сначала квесты, вошедшие в тома, затем резерв. */
export function formatFreshnessReport(report) {
  const {summary} = report;
  const lines = [
    `Снимок книг квестов от ${summary.snapshotDate}: ${summary.snapshotQuests} квестов; на сайте опубликовано ${summary.liveTotal}.`,
  ];
  if (report.status === 'fresh') lines.push('Расхождений со сайтом нет.');
  else {
    lines.push(`Расходятся ${summary.staleQuests} квестов, из них в томах — ${summary.staleIncluded}. По видам: ${
      Object.entries(summary.byKind).map(([kind, count]) => `${KIND_LABELS[kind] ?? kind} — ${count}`).join('; ')}.`);
    for (const [status, heading] of [['included', 'В томах'], ['reserved', 'Резерв следующей части'], ['unknown', 'Вне отбора']]) {
      const group = report.findings.filter(finding => finding.status === status);
      if (!group.length) continue;
      lines.push('', `${heading}:`);
      let last = null;
      for (const finding of group) {
        if (finding.questId !== last) { lines.push(`  ${finding.questId} (id ${finding.id})`); last = finding.questId; }
        lines.push(`    ${KIND_LABELS[finding.kind] ?? finding.kind}: ${finding.snapshot ?? '—'} → ${finding.live ?? '—'}`);
      }
    }
  }
  if (summary.newOnSite) lines.push('', `Новых квестов BY/PL на сайте, которых нет в снимке: ${summary.newOnSite} (в изданную редакцию не добавляются).`);
  if (!summary.deepCompared) lines.push('', 'Состав точек и вступление не сверялись: запустите с --deep перед сборкой.');
  else if (summary.introCompared < summary.deepCompared) {
    lines.push('', `Вступление сверено у ${summary.introCompared} из ${summary.deepCompared} квестов томов: исходных бандлов остальных нет в ${path.dirname(FRESHNESS_RECEIPT)}/bundles.`);
  }
  return lines.join('\n');
}

/**
 * Сборка начинается только по свежей квитанции глубокой проверки этого же снимка.
 * Отсутствующая обложка заглушкой не подменяется: сборка останавливается.
 */
export async function assertQuestBookSnapshotFresh({
  receiptPath = FRESHNESS_RECEIPT, catalogPath = path.join(DATA_DIR, 'catalog.json'), now = Date.now(), maxAgeMs = FRESHNESS_MAX_AGE_MS,
  staleReason,
} = {}) {
  const hint = 'запустите node scripts/books/quest-book-freshness.mjs --deep';
  let receipt;
  try { receipt = JSON.parse(await readFile(receiptPath, 'utf8')); }
  catch { throw new Error(`QUEST_BOOK_SNAPSHOT_NOT_VERIFIED: снимок каталога не сверен с сайтом — ${hint}`); }
  const catalogSha256 = sha256(await readFile(catalogPath));
  if (receipt.catalogSha256 !== catalogSha256) throw new Error(`QUEST_BOOK_SNAPSHOT_NOT_VERIFIED: квитанция относится к другой редакции снимка — ${hint}`);
  const age = now - Date.parse(receipt.checkedAt);
  if (!(age >= 0 && age <= maxAgeMs)) throw new Error(`QUEST_BOOK_SNAPSHOT_NOT_VERIFIED: сверка старше ${Math.round(maxAgeMs / 3600000)} ч — ${hint}`);
  if (receipt.deep !== true) throw new Error(`QUEST_BOOK_SNAPSHOT_NOT_VERIFIED: сверка без состава точек и вступления — ${hint}`);
  // Без исходного бандла вступление не сверено: «свежо» по такой квитанции — не доказано.
  if (receipt.introCompared < receipt.deepCompared) throw new Error(`QUEST_BOOK_SNAPSHOT_NOT_VERIFIED: вступление сверено у ${receipt.introCompared} из ${receipt.deepCompared} квестов томов — соберите исходники (collect-quest-book-sources.mjs) и ${hint}`);
  // «Свежо» доказано, только если сверен каждый квест, вошедший в тома. Каталог данных без
  // файлов томов (новая редакция до шага 5) дал бы «расхождений нет» при нуле сверенных.
  if (receipt.status === 'fresh' && !(receipt.deepCompared > 0 && receipt.deepCompared >= receipt.deepExpected)) {
    throw new Error(`QUEST_BOOK_SNAPSHOT_NOT_VERIFIED: состав точек сверен у ${receipt.deepCompared ?? 0} из ${receipt.deepExpected ?? '?'} вошедших в тома квестов — в каталоге данных нет собранных томов (source-quest-books.mjs --write) — ${hint}`);
  }
  if (receipt.status !== 'fresh') {
    // Изданную редакцию иногда пересобирают как есть (правка вёрстки): это отдельное
    // решение с названной причиной, и только после того, как перечень расхождений получен.
    const reason = typeof staleReason === 'string' ? staleReason.trim() : '';
    if (!reason) {
      throw new Error(`QUEST_BOOK_SNAPSHOT_STALE: снимок от ${receipt.snapshotDate} расходится с сайтом у ${receipt.staleQuests} квестов (в томах — ${receipt.staleIncluded}); перечень — ${hint}. Новая редакция собирается из свежего снимка (data/travelBooks/quests/README.md → «Следующая редакция»)`);
    }
    return {...receipt, acceptedStaleReason: reason};
  }
  return receipt;
}

async function readJson(file) { return JSON.parse(await readFile(file, 'utf8')); }

async function loadSourceBundles(root, entries) {
  const bundles = new Map();
  for (const entry of entries) {
    try { bundles.set(entry.id, await readJson(path.join(root, 'bundles', `${entry.id}-${entry.questId}.json`))); }
    catch { /* исходного бандла нет — вступление этого квеста не сверяется, отчёт это называет */ }
  }
  return bundles;
}

/** Полная проверка: читает снимок, ходит на сайт по одному запросу, пишет квитанцию. */
export async function checkQuestBookFreshness({
  dataDir = DATA_DIR, sourceRoot = path.dirname(FRESHNESS_RECEIPT), receiptPath = FRESHNESS_RECEIPT,
  deep = false, probeCovers = false, fetchImpl = fetch, now = () => new Date(), snapshotPath,
} = {}) {
  const catalogBytes = await readFile(path.join(dataDir, 'catalog.json'));
  const catalog = JSON.parse(catalogBytes);
  const selection = await readJson(path.join(dataDir, 'selection.json'));
  const volumes = [];
  for (const name of ['by-volume-1.json', 'pl-volume-1.json']) {
    try { volumes.push(await readJson(path.join(dataDir, name))); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const live = await fetchPublishedQuestCatalog({fetchImpl, now});
  // Схема каталога книг знает только BY и PL; `total` остаётся числом всего сайта.
  if (snapshotPath) await writeFile(snapshotPath, JSON.stringify({...live, quests: live.quests.filter(isBookQuest)}, null, 2) + '\n');

  let bundles, sourceBundles, coverStatus;
  if (deep) {
    const entries = volumes.flatMap(volume => volume.quests);
    bundles = new Map();
    const liveIds = new Set(live.quests.map(quest => quest.id));
    for (const entry of entries) {
      if (!liveIds.has(entry.id)) continue;
      bundles.set(entry.id, await getJson(fetchImpl, `${ORIGIN}/api/quests/${entry.id}/?lang=ru`));
    }
    sourceBundles = await loadSourceBundles(sourceRoot, entries);
  }
  if (probeCovers) {
    coverStatus = new Map();
    for (const quest of catalog.quests) {
      const response = await fetchImpl(ownUrl(quest.coverUri).href, {method: 'HEAD', signal: AbortSignal.timeout(30000)});
      coverStatus.set(quest.coverUri, response.status);
    }
  }

  const report = compareQuestBookSnapshot({catalog, selection, volumes, live, bundles, sourceBundles, coverStatus});
  const receipt = {
    schemaVersion: 1, status: report.status, deep, probeCovers, checkedAt: live.checkedAt,
    catalogSha256: sha256(catalogBytes), snapshotDate: catalog.verifiedAt,
    staleQuests: report.summary.staleQuests, staleIncluded: report.summary.staleIncluded, byKind: report.summary.byKind,
    deepExpected: report.summary.deepExpected, deepCompared: report.summary.deepCompared, introCompared: report.summary.introCompared,
  };
  if (receiptPath) {
    await mkdir(path.dirname(receiptPath), {recursive: true});
    await writeFile(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
  }
  return {...report, receipt};
}

async function main() {
  const args = process.argv.slice(2), options = {};
  const values = {'--write-snapshot': 'snapshotPath', '--data-dir': 'dataDir', '--source-root': 'sourceRoot'};
  let json = false;
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (key === '--deep') options.deep = true;
    else if (key === '--probe-covers') options.probeCovers = true;
    else if (key === '--json') json = true;
    else if (values[key] && args[index + 1] && !args[index + 1].startsWith('--')) options[values[key]] = args[++index];
    else throw new Error('Использование: quest-book-freshness.mjs [--deep] [--probe-covers] [--json] [--write-snapshot <файл>] [--data-dir <каталог>] [--source-root <каталог>]');
  }
  const report = await checkQuestBookFreshness(options);
  console.log(json ? JSON.stringify(report, null, 2) : formatFreshnessReport(report));
  if (report.status !== 'fresh') process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error('quest-book-freshness: ' + error.message); process.exitCode = 2; });
}
