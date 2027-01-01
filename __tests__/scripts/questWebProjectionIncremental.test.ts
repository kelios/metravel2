const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { Readable, Writable } = require('node:stream');
const { runProjectionCli } = require('@/scripts/lib/questWebProjectionCli');
const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin');
import { makeTempDir, removeDir } from './cli-test-utils';
import { questPrivateSnapshot, questPublicLocales } from '../fixtures/questPublicProjection';

const catalogs = loadSsgCatalogs(path.resolve(__dirname, '../..')).catalogs;

function prose(seed: number) {
  let state = seed;
  return Array.from({ length: 5 }, () => Array.from({ length: 18 }, () => {
    let word = '';
    for (let i = 0; i < 8; i += 1) { state = state * 48271 % 2147483647; word += String.fromCharCode(97 + state % 26); }
    return word;
  }).join(' ') + '.').join(' ');
}

function corpus() {
  const template = questPrivateSnapshot();
  const result = { ...template, catalog: [] as typeof template.catalog,
    source_snapshot: { ...template.source_snapshot, quests: [] as typeof template.source_snapshot.quests },
    bundles: Object.fromEntries(questPublicLocales.map((locale) => [locale, {}])) as typeof template.bundles };
  for (let i = 0; i < 10; i += 1) {
    const id = 100 + i, cityId = 100 + Math.floor(i / 3), slug = `fixture-walk-${id}`;
    const cityName = `Город ${String.fromCharCode(97 + Math.floor(cityId / 26), 97 + cityId % 26)}`;
    const quest = { ...template.catalog[0], id, city_id: String(cityId), city_alias: `fixture-city-${cityId}`,
      quest_id: slug, city_name: cityName, city_name_canonical: cityName, title: `Квест ${id} прогулка` };
    result.catalog.push(quest);
    result.source_snapshot.quests.push({ ...structuredClone(template.source_snapshot.quests[0]),
      quest_pk: id, city_id: cityId, quest_slug: slug });
    for (const [li, locale] of questPublicLocales.entries()) {
      const bundle = structuredClone(template.bundles[locale]['7/fixture-city-walk']);
      Object.assign(bundle, { id, quest_id: slug, title: locale === 'ru' ? quest.title : `Quest ${locale} ${id}` });
      Object.assign(bundle.city, { id: cityId, name: cityName, name_canonical: cityName,
        name_localized: locale === 'ru' ? cityName : `City ${cityId}` });
      bundle.steps.forEach((step, j) => { step.id = id * 100 + j; step.story = prose(100003 + i * 100000 + j * 7103 + li * 10000019); });
      result.bundles[locale][`${cityId}/${slug}`] = bundle;
    }
  }
  return result;
}

async function projectRaw(text: string, read?: string, write?: string) {
  const before = { read: process.env.QUEST_WEB_CACHE_READ, write: process.env.QUEST_WEB_CACHE_WRITE };
  if (read) process.env.QUEST_WEB_CACHE_READ = read; else delete process.env.QUEST_WEB_CACHE_READ;
  if (write) process.env.QUEST_WEB_CACHE_WRITE = write; else delete process.env.QUEST_WEB_CACHE_WRITE;
  let stdout = '', stderr = '';
  const sink = (fn: (value: string) => void) => new Writable({
    write(chunk: Buffer, _encoding: string, done: () => void) { fn(chunk.toString()); done(); },
  });
  try {
    const ok = await runProjectionCli(catalogs, { input: Readable.from([Buffer.from(text)]),
      format: 'ndjson-v1', output: sink((v) => { stdout += v; }), error: sink((v) => { stderr += v; }) });
    return { ok, stdout, stderr };
  } finally {
    if (before.read === undefined) delete process.env.QUEST_WEB_CACHE_READ; else process.env.QUEST_WEB_CACHE_READ = before.read;
    if (before.write === undefined) delete process.env.QUEST_WEB_CACHE_WRITE; else process.env.QUEST_WEB_CACHE_WRITE = before.write;
    process.exitCode = 0;
  }
}

function project(input: unknown, read?: string, write?: string) {
  return projectRaw(JSON.stringify(input), read, write);
}

function expectWireProofs(cache: string, stdout: string) {
  const proofs = new Map<string, string>();
  for (const row of fs.readFileSync(cache, 'utf8').trimEnd().split('\n')) {
    const record = JSON.parse(row);
    if (record.type === 'proof') proofs.set(record.value.path, record.value.wire_sha256);
  }
  const pages = stdout.trimEnd().split('\n').slice(1, -1);
  expect(proofs.size).toBe(pages.length);
  for (const line of pages) {
    const page = JSON.parse(line);
    expect(proofs.get(page.canonical_path)).toBe(createHash('sha256').update(line + '\n').digest('hex'));
  }
}

it('reuses unchanged models yet emits exact full bytes after an actual edit and locale withdrawal', async () => {
  const dir = makeTempDir('quest-web-incremental-');
  try {
    const input = corpus();
    const cache = path.join(dir, 'first.ndjson');
    const full = await project(input);
    const warm = await project(input, undefined, cache);
    expect(full.ok).toBe(true);
    expect(warm).toMatchObject({ ok: true, stdout: full.stdout });
    expectWireProofs(cache, warm.stdout);
    const repeated = path.join(dir, 'identical.ndjson');
    const identical = await project(input, cache, repeated);
    expectWireProofs(repeated, identical.stdout);
    expect(identical).toMatchObject({ ok: true, stdout: full.stdout });
    expect(identical.stderr).toMatch(/models=\d+ rebuilt=0 scored=0/);
    // A semantic no-op in the RU source invalidates both detail and city model keys.
    // The full output and the global scores must remain unchanged.
    let raw = JSON.stringify(input);
    for (const bundle of Object.values(input.bundles.ru)) {
      const original = JSON.stringify(bundle);
      raw = raw.replace(original, () => '{ ' + original.slice(1));
    }
    const reformatted = await projectRaw(raw, cache, path.join(dir, 'reformatted.ndjson'));
    expect(reformatted).toMatchObject({ ok: true, stdout: full.stdout });
    expect(reformatted.stderr).toMatch(/rebuilt=14 scored=0/);
    const changed = structuredClone(input);
    const key = Object.keys(changed.bundles.ru)[0];
    changed.bundles.ru[key].steps[0].story = prose(923001);
    changed.source_snapshot.quests[0].source_revision = 'b'.repeat(64);
    changed.source_snapshot.quests[0].locales.ru.content_revision = 'b'.repeat(64);
    changed.source_snapshot.quests[1].locales.pl.published = false;
    const fresh = await project(changed);
    const delta = await project(changed, cache, path.join(dir, 'delta.ndjson'));
    expect(fresh.ok).toBe(true);
    expect(delta).toMatchObject({ ok: true, stdout: fresh.stdout });
    expect(delta.stderr).toMatch(/models=[1-9]\d* rebuilt=[1-9]\d*/);
  } finally { removeDir(dir); }
}, 30_000);

it('invalid optional cache falls back and cannot bypass malformed unused source validation in cache mode', async () => {
  const dir = makeTempDir('quest-web-incremental-');
  try {
    const input = corpus();
    const invalid = path.join(dir, 'invalid.ndjson');
    fs.writeFileSync(invalid, '{"model":"not an owned cache"}\n');
    const full = await project(input);
    const valid = path.join(dir, 'valid.ndjson');
    expect((await project(input, undefined, valid)).stdout).toBe(full.stdout);
    const fallback = await project(input, invalid, path.join(dir, 'fallback.ndjson'));
    expect(fallback).toMatchObject({ ok: true, stdout: full.stdout });
    expect(fallback.stderr).toMatch(/models=0 rebuilt=[1-9]\d*/);
    const text = JSON.stringify(input);
    const bundleStart = text.indexOf('"bundles":{') + '"bundles":{'.length;
    const knownStart = text.indexOf('"ru":{', bundleStart) + '"ru":{'.length;
    // The malformed value is unused, both in an unknown locale and in a
    // known locale. Explicitly enable a valid warm cache in the rejecting run.
    const malformedInputs = [
      text.slice(0, bundleStart) + '"unexpected":{"bad":[1,]},' + text.slice(bundleStart),
      text.slice(0, knownStart) + '"unused-malformed":[1,],' + text.slice(knownStart),
    ];
    for (const [index, malformed] of malformedInputs.entries()) {
      const output = path.join(dir, `rejected-${index}.ndjson`);
      const result = await projectRaw(malformed, valid, output);
      expect(result.ok).toBe(false);
      expect(result.stderr).toContain('rejected the private snapshot');
      expect(fs.existsSync(output)).toBe(false);
    }
  } finally { removeDir(dir); }
}, 30_000);

it('recomputes dependencies for sibling, nearby city, alias, linked travel and restored content', async () => {
  const dir = makeTempDir('quest-web-incremental-');
  try {
    const input = corpus();
    let cache = path.join(dir, 'baseline.ndjson');
    const initial = await project(input, undefined, cache);
    expect(initial.ok).toBe(true);
    const edited = structuredClone(input);
    const siblingKey = Object.keys(edited.bundles.pl)[0];
    edited.bundles.pl[siblingKey].title = 'Translated sibling changed';
    edited.source_snapshot.quests[0].locales.pl.content_revision = 'c'.repeat(64);
    const nearby = structuredClone(edited);
    const last = nearby.catalog[nearby.catalog.length - 1];
    const id = 9999, cityId = 999, slug = 'nearby-extra';
    const newQuest = { ...last, id, quest_id: slug, city_id: String(cityId), city_alias: 'nearby-new',
      city_name: 'Новый город', city_name_canonical: 'Новый город', title: 'Nearby route', lat: last.lat + .001 };
    nearby.catalog.push(newQuest);
    const extra = structuredClone(nearby.source_snapshot.quests[nearby.source_snapshot.quests.length - 1]);
    Object.assign(extra, { quest_pk: id, city_id: cityId, quest_slug: slug, source_revision: 'd'.repeat(64) });
    nearby.source_snapshot.quests.push(extra);
    for (const [li, locale] of questPublicLocales.entries()) {
      const bundle = structuredClone(nearby.bundles[locale][`${last.city_id}/${last.quest_id}`]);
      Object.assign(bundle, { id, quest_id: slug, title: 'Nearby route' });
      Object.assign(bundle.city, { id: cityId, name: 'Новый город', name_canonical: 'Новый город', name_localized: 'Nearby city' });
      bundle.steps.forEach((step, j) => { step.id = id * 100 + j; step.story = prose(902001 + li * 10000 + j * 1013); });
      nearby.bundles[locale][`${cityId}/${slug}`] = bundle;
    }
    const alias = structuredClone(nearby);
    for (const quest of alias.catalog) if (quest.city_id === alias.catalog[0].city_id) {
      Object.assign(quest, { city_alias: 'changed-canonical-city' });
    }
    const travel = { ...alias, travel_links: [{ id: 501, name: 'New linked article', slug: 'linked-article',
      cityName: alias.catalog[0].city_name, countryName: alias.catalog[0].country_name, countryCode: 'by' }] };
    const restored = structuredClone(input);
    // Same visible text as the original, but the monotone source/locale
    // revisions changed; it cannot blindly reuse the prior edited revision.
    restored.source_snapshot.quests[0].source_revision = 'e'.repeat(64);
    restored.source_snapshot.quests[0].locales.pl.content_revision = 'e'.repeat(64);
    for (const [index, snapshot] of [edited, nearby, alias, travel, restored].entries()) {
      const full = await project(snapshot);
      expect(full.ok).toBe(true);
      const next = path.join(dir, `mutation-${index}.ndjson`);
      const delta = await project(snapshot, cache, next);
      expect(delta).toMatchObject({ ok: true, stdout: full.stdout });
      cache = next;
    }
  } finally { removeDir(dir); }
}, 60_000);
