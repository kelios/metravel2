#!/usr/bin/env node
// Сбор исходников томов книг квестов: бандл и оригинал обложки каждого квеста,
// вошедшего в тома (#5267; до этого скрипт жил вне git в `.codex-temp/books-quests/`).
//
//   node scripts/books/collect-quest-book-sources.mjs --snapshot <список сайта> --selection <selection.json> --root <каталог в .codex-temp>
//
// `--snapshot` — файл от `quest-book-freshness.mjs --write-snapshot`. В `<root>` появляются
// `bundles/<id>-<questId>.json`, `assets/<sha256>.<формат>` и `source-collection.json` — вход
// `source-quest-books.mjs`. Запросы идут по одному: это прод.
//
// Байты обложек в git не хранятся. Редакция собирается из обложек, которые сайт отдаёт
// в день сборки, а изданная редакция неизменна в хранилище готовых книг; какой файл вошёл
// в книгу, фиксирует `cover-provenance.json` (адрес, SHA-256, размер). Замена обложки на
// сайте удаляет прежний файл — её показывает `quest-book-freshness.mjs`, и это повод
// собрать следующую редакцию, а не искать старые байты.
import '../lib/prodLoadGate.js';
import questProtocol from '../lib/questProtocol.js';
import {createHash} from 'node:crypto';
import {mkdir, readFile, realpath, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ORIGIN = 'https://metravel.by';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const stable = value => Array.isArray(value) ? value.map(stable)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]))
    : value;
const parseMaybeJson = value => (typeof value === 'string' ? JSON.parse(value) : value);

async function getBytes(fetchImpl, uri, headers = {}) {
  const url = new URL(uri);
  if (url.origin !== ORIGIN || url.username || url.password) throw new Error('Чужой адрес источника: ' + url.origin);
  const response = await fetchImpl(url.href, {headers, signal: AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${uri}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Замечания к исходнику: сборку не останавливают, но попадают в итог и в `source-collection.json`. */
export function sourceWarnings(quest, bundle, steps, intro) {
  const warnings = [];
  if (bundle.title !== quest.title) warnings.push('catalog-bundle-title-drift');
  if (bundle.cover_url !== quest.coverUri) warnings.push('catalog-bundle-cover-drift');
  if (steps.length !== quest.points) warnings.push(`point-count-diff:${quest.points}/${steps.length}`);
  if (new Set(steps.map(step => String(step.id))).size !== steps.length) warnings.push('duplicate-numeric-step-id');
  if (steps.some(step => !step.step_id)) warnings.push('missing-step-id');
  if (new Set(steps.map(step => step.step_id)).size !== steps.length) warnings.push('duplicate-step-id');
  if (steps.some(step => !step.title || !step.location)) warnings.push('missing-point-title-or-location');
  if (steps.some(step => {
    const lat = Number(step.lat), lng = Number(step.lng);
    return !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0);
  })) warnings.push('invalid-point-coordinate');
  if (!intro?.story?.trim()) warnings.push('missing-intro-story');
  return warnings;
}

/**
 * Один квест: бандл и оригинал обложки в `root`, запись для `source-collection.json`.
 * `imageMetadata` — декодер размеров (sharp), подставляется в тестах.
 */
export async function collectQuestSource(quest, {root, fetchImpl = fetch, imageMetadata, now = () => new Date()}) {
  const bundleUrl = `${ORIGIN}/api/quests/${quest.id}/?lang=ru`;
  const bundleBytes = await getBytes(fetchImpl, bundleUrl, questProtocol.QUEST_PROTOCOL_HEADERS), bundle = JSON.parse(bundleBytes.toString('utf8'));
  if (bundle.id !== quest.id || bundle.quest_id !== quest.questId || bundle.city?.country_code !== quest.countryCode) throw new Error('Bundle identity mismatch');
  const steps = parseMaybeJson(bundle.steps);
  if (!Array.isArray(steps) || !steps.length) throw new Error('Missing route steps');
  const intro = parseMaybeJson(bundle.intro);
  const warnings = sourceWarnings(quest, bundle, steps, intro);
  const points = steps.map(step => ({
    id: step.id, stepId: step.step_id ?? null, title: step.title ?? null, location: step.location ?? null, story: step.story ?? null,
    lat: Number(step.lat), lng: Number(step.lng), role: step.point_role ?? null,
  }));
  const coverUri = quest.coverOriginalUri ?? quest.coverUri;
  const coverBytes = await getBytes(fetchImpl, coverUri), image = await imageMetadata(coverBytes);
  if (!image.width || !image.height) throw new Error('Cannot decode original cover');
  const coverHash = sha256(coverBytes), format = image.format ?? 'bin';
  const coverPath = path.join(root, 'assets', `${coverHash}.${format}`);
  try { await writeFile(coverPath, coverBytes, {flag: 'wx'}); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (sha256(await readFile(coverPath)) !== coverHash) throw new Error('Existing asset checksum mismatch');
  }
  const bundlePath = path.join(root, 'bundles', `${quest.id}-${quest.questId}.json`);
  await writeFile(bundlePath, bundleBytes);
  const content = {
    id: quest.id, questId: quest.questId, title: bundle.title, country: String(quest.countryCode).toUpperCase(),
    contentLocale: bundle.content_locale ?? null,
    intro: {title: intro?.title ?? null, location: intro?.location ?? null, story: intro?.story ?? null}, points, coverUri,
  };
  return {
    ...content, cityId: quest.cityId, cityAlias: quest.cityAlias, cityName: quest.cityName,
    questUrl: `${ORIGIN}/quests/${quest.cityAlias}/${quest.questId}`,
    durationMinutes: quest.durationMinutes, difficulty: quest.difficulty, tags: quest.tags,
    source: {
      bundleUrl, verifiedAt: now().toISOString(), bundlePath, bundleSha256: sha256(bundleBytes),
      contentSha256: sha256(JSON.stringify(stable(content))), projection: 'quest-book-source-draft-v1',
    },
    cover: {
      uri: coverUri, catalogUri: quest.coverUri, bundleUri: bundle.cover_url, localPath: coverPath, sha256: coverHash,
      bytes: coverBytes.length, widthPx: image.width, heightPx: image.height, format, upscaled: false,
    },
    warnings,
  };
}

/** Все квесты, вошедшие в тома, по одному. Ошибка одного квеста не прячется: итог неполон и exit 1. */
export async function collectQuestBookSources({snapshot, selection, root, fetchImpl = fetch, imageMetadata, now = () => new Date(), onProgress = () => {}}) {
  const included = new Set(selection.rows.filter(row => row.status === 'included').map(row => row.id));
  const quests = snapshot.quests.filter(quest => included.has(quest.id));
  await mkdir(path.join(root, 'bundles'), {recursive: true});
  await mkdir(path.join(root, 'assets'), {recursive: true});
  const results = [], errors = [];
  for (const quest of quests) {
    try { results.push(await collectQuestSource(quest, {root, fetchImpl, imageMetadata, now})); }
    catch (error) { errors.push({id: quest.id, questId: quest.questId, message: error.message}); }
    onProgress({done: results.length + errors.length, total: quests.length, errors: errors.length});
  }
  const missing = [...included].filter(id => !quests.some(quest => quest.id === id));
  for (const id of missing) errors.push({id, questId: selection.rows.find(row => row.id === id)?.questId ?? null, message: 'Quest is no longer published'});
  results.sort((a, b) => a.id - b.id);
  const collection = {schemaVersion: 1, status: 'collected-not-approved', checkedAt: now().toISOString(), quests: results, errors};
  await writeFile(path.join(root, 'source-collection.json'), JSON.stringify(collection, null, 2) + '\n');
  return collection;
}

async function main() {
  const args = process.argv.slice(2), options = {};
  const names = {'--snapshot': 'snapshot', '--selection': 'selection', '--root': 'root'};
  for (let index = 0; index < args.length; index++) {
    const key = names[args[index]];
    if (!key || !args[index + 1] || args[index + 1].startsWith('--') || key in options) throw new Error('Использование: collect-quest-book-sources.mjs --snapshot <файл> --selection <файл> --root <каталог в .codex-temp>');
    options[key] = args[++index];
  }
  if (!options.snapshot || !options.selection || !options.root) throw new Error('Нужны --snapshot, --selection и --root');
  const scratch = await realpath('.codex-temp');
  await mkdir(options.root, {recursive: true});
  const root = await realpath(options.root);
  if (!root.startsWith(scratch + path.sep)) throw new Error('Исходники собираются только в .codex-temp: это рабочий материал, не данные репозитория');
  const {default: sharp} = await import('sharp');
  const collection = await collectQuestBookSources({
    snapshot: JSON.parse(await readFile(options.snapshot, 'utf8')), selection: JSON.parse(await readFile(options.selection, 'utf8')),
    root, imageMetadata: bytes => sharp(bytes).metadata(),
    onProgress: ({done, total, errors}) => { if (done % 15 === 0 || done === total) console.error(JSON.stringify({progress: done, total, errors})); },
  });
  console.log(JSON.stringify({
    collected: collection.quests.length, errors: collection.errors,
    warnings: collection.quests.filter(quest => quest.warnings.length).map(quest => ({questId: quest.questId, warnings: quest.warnings})),
    pointCount: collection.quests.reduce((count, quest) => count + quest.points.length, 0),
    byCountry: Object.fromEntries(['BY', 'PL'].map(country => [country, collection.quests.filter(quest => quest.country === country).length])),
  }));
  if (collection.errors.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error('collect-quest-book-sources: ' + error.message); process.exitCode = 2; });
}
