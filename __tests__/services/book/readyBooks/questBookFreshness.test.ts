import {runNodeCli} from '../../../scripts/cli-test-utils';

/**
 * Свежесть снимка книг квестов (#5267). Модули — ESM со `.ts`-схемой, поэтому
 * сценарии идут отдельным процессом node, как соседние тесты книг. Сеть подменена:
 * список сайта, бандлы и обложки отдаёт `fetchImpl` теста.
 */
const run = (body: string) => runNodeCli(['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', `
  import assert from 'node:assert/strict';
  import {mkdtemp, mkdir, readFile, writeFile, rm} from 'node:fs/promises';
  import path from 'node:path';
  import {
    compareQuestBookSnapshot, formatFreshnessReport, fetchPublishedQuestCatalog,
    checkQuestBookFreshness, assertQuestBookSnapshotFresh,
  } from './scripts/books/quest-book-freshness.mjs';
  import {collectQuestBookSources} from './scripts/books/collect-quest-book-sources.mjs';

  const cover = (id, name) => 'https://metravel.by/quest-cover/quests/' + id + '/main/' + name + '.webp';
  const snapshotQuest = (id, questId, extra = {}) => ({
    id, questId, country: 'BY', title: 'Квест ' + questId, city: 'Гродно', cityAlias: 'grodno',
    questUrl: 'https://metravel.by/quests/grodno/' + questId, pointCount: 2, durationMinutes: 60, difficulty: 'easy',
    tags: ['history'], coverUri: cover(id, 'old'), ...extra,
  });
  const liveQuest = (id, questId, extra = {}) => ({
    id, questId, title: 'Квест ' + questId, points: 2, cityId: '5', cityName: 'Гродно', cityAlias: 'grodno',
    countryCode: 'by', countryId: '1', durationMinutes: 60, difficulty: 'easy', tags: {history: true, night: false},
    coverUri: cover(id, 'old'), coverOriginalUri: null, ...extra,
  });
  const point = (n, title) => ({id: 100 + n, stepId: 'point-' + n, title, location: 'Место ' + n, lat: 53.6 + n / 100, lng: 23.8, role: 'required'});
  const step = (n, title) => ({id: 100 + n, step_id: 'point-' + n, title, location: 'Место ' + n, lat: 53.6 + n / 100, lng: 23.8, point_role: 'required'});
  const bundle = (id, questId, steps, story = 'Старое вступление.') => ({
    id, quest_id: questId, title: 'Квест ' + questId, city: {country_code: 'by'}, cover_url: cover(id, 'old'),
    steps, intro: {title: 'Старт', location: 'Площадь', story},
  });
  const catalog = {verifiedAt: '2026-10-31', quests: [snapshotQuest(1, 'royal'), snapshotQuest(2, 'reserve')]};
  const selection = {rows: [{id: 1, questId: 'royal', status: 'included'}, {id: 2, questId: 'reserve', status: 'reserved'}]};
  const volumes = [{quests: [{id: 1, questId: 'royal', points: [point(1, 'Ратуша'), point(2, 'Замок')]}]}];
  const live = quests => ({checkedAt: '2026-12-22T10:00:00.000Z', source: 'https://metravel.by/api/quests/?lang=ru&limit=500', pages: 1, total: quests.length, quests});
  const kinds = report => report.findings.map(finding => finding.questId + ':' + finding.kind).sort();
  ${body}
`]);

const ok = (result: ReturnType<typeof runNodeCli>) => {
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  return JSON.parse(result.stdout);
};

describe('снимок книг квестов: сравнение со сайтом (#5267)', () => {
  it('совпадающий снимок свежий; сменившаяся обложка названа с прежним и новым адресом', () => {
    expect(ok(run(`
      const same = compareQuestBookSnapshot({catalog, selection, volumes, live: live([liveQuest(1, 'royal'), liveQuest(2, 'reserve')])});
      const changed = compareQuestBookSnapshot({catalog, selection, volumes, live: live([
        liveQuest(1, 'royal', {coverUri: cover(1, 'new')}), liveQuest(2, 'reserve'),
      ])});
      // Список сайта отдаёт и оригинал: сравнивается он, как в снимке и в сборщике томов.
      const original = compareQuestBookSnapshot({catalog, selection, volumes, live: live([
        liveQuest(1, 'royal', {coverUri: cover(1, 'thumb'), coverOriginalUri: cover(1, 'old')}), liveQuest(2, 'reserve'),
      ])});
      console.log(JSON.stringify({
        same: same.status, sameFindings: same.findings.length,
        changed: changed.status, finding: changed.findings[0], staleIncluded: changed.summary.staleIncluded,
        report: formatFreshnessReport(changed).includes('royal (id 1)') && formatFreshnessReport(changed).includes('/main/new.webp'),
        original: original.status,
      }));
    `))).toEqual({
      same: 'fresh', sameFindings: 0,
      changed: 'stale', staleIncluded: 1, report: true, original: 'fresh',
      finding: {
        id: 1, questId: 'royal', status: 'included', kind: 'cover',
        snapshot: 'https://metravel.by/quest-cover/quests/1/main/old.webp',
        live: 'https://metravel.by/quest-cover/quests/1/main/new.webp',
      },
    });
  });

  it('число точек, длительность, название, адрес, метки и снятый квест — каждое расхождение своей строкой', () => {
    expect(ok(run(`
      const report = compareQuestBookSnapshot({catalog, selection, volumes, live: live([
        liveQuest(1, 'royal', {points: 4, durationMinutes: 95, title: 'Квест: новая история', cityAlias: 'hrodna', tags: {history: true, night: true}}),
        liveQuest(7, 'fresh-one'), liveQuest(8, 'abroad', {countryCode: 'lt'}),
      ])});
      console.log(JSON.stringify({kinds: kinds(report), newOnSite: report.newOnSite.map(quest => quest.questId), summary: report.summary.staleQuests}));
    `))).toEqual({
      kinds: ['reserve:removed', 'royal:duration', 'royal:points', 'royal:tags', 'royal:title', 'royal:url'],
      newOnSite: ['fresh-one'], summary: 2,
    });
  });

  it('обложка с тем же адресом, которую сайт не отдаёт, — расхождение', () => {
    expect(ok(run(`
      const report = compareQuestBookSnapshot({catalog, selection, volumes, live: live([liveQuest(1, 'royal'), liveQuest(2, 'reserve')]),
        coverStatus: new Map([[cover(1, 'old'), 404], [cover(2, 'old'), 200]])});
      console.log(JSON.stringify({kinds: kinds(report), live: report.findings[0].live}));
    `))).toEqual({kinds: ['royal:cover-unavailable'], live: 'HTTP 404'});
  });

  it('состав точек и вступление сверяются у квестов тома, даже если число точек прежнее', () => {
    expect(ok(run(`
      const liveList = live([liveQuest(1, 'royal'), liveQuest(2, 'reserve')]);
      const sourceBundles = new Map([[1, bundle(1, 'royal', [step(1, 'Ратуша'), step(2, 'Замок')])]]);
      const unchanged = compareQuestBookSnapshot({catalog, selection, volumes, live: liveList, sourceBundles,
        bundles: new Map([[1, bundle(1, 'royal', JSON.stringify([step(1, 'Ратуша'), step(2, 'Замок')]))]])});
      const renamed = compareQuestBookSnapshot({catalog, selection, volumes, live: liveList, sourceBundles,
        bundles: new Map([[1, bundle(1, 'royal', [step(1, 'Ратуша'), step(2, 'Старый мост')], 'Новое вступление о двух звёздах.')]])});
      console.log(JSON.stringify({
        unchanged: unchanged.status, deepCompared: unchanged.summary.deepCompared,
        kinds: kinds(renamed), steps: renamed.findings.find(finding => finding.kind === 'steps'),
      }));
    `))).toEqual({
      unchanged: 'fresh', deepCompared: 1, kinds: ['royal:intro', 'royal:steps'],
      steps: {
        id: 1, questId: 'royal', status: 'included', kind: 'steps',
        snapshot: '2 точек; расхождение с точки 2: point-2 | Замок | Место 2',
        live: '2 точек; point-2 | Старый мост | Место 2',
      },
    });
  });
});

describe('снимок книг квестов: то, что печатается помимо названий (#5267)', () => {
  it('переставленная точка, сменившаяся роль и город — расхождения при прежних названиях', () => {
    expect(ok(run(`
      const site = [step(1, 'Ратуша'), {...step(2, 'Замок'), lat: '53.7', point_role: 'optional'}];
      const report = compareQuestBookSnapshot({catalog, selection, volumes,
        live: live([liveQuest(1, 'royal', {cityName: 'Гродна'}), liveQuest(2, 'reserve')]), bundles: new Map([[1, bundle(1, 'royal', site)]])});
      console.log(JSON.stringify({kinds: kinds(report), coordinates: report.findings.find(finding => finding.kind === 'coordinates').live}));
    `))).toEqual({kinds: ['royal:city', 'royal:coordinates', 'royal:role'], coordinates: '53.7, 23.8'});
  });

  it('--write-snapshot отдаёт список, который принимает каталог книг: только BY/PL при полном числе сайта', () => {
    expect(ok(run(`
      import {buildQuestBookCatalog} from './scripts/books/source-quest-books.mjs';
      const dir = await mkdtemp(path.resolve('.codex-temp/quest-snapshot-fixture-'));
      try {
        await writeFile(path.join(dir, 'catalog.json'), JSON.stringify(catalog));
        await writeFile(path.join(dir, 'selection.json'), JSON.stringify(selection));
        const raw = (id, country) => ({id, quest_id: 'quest-' + id, title: 'Квест', points: 2, city_id: '5', city_name: 'Город', city_alias: 'city',
          country_code: country, country_id: '1', duration_min: 60, difficulty: 'easy', tags: {history: true}, cover_url: cover(id, 'a')});
        const results = [raw(1, 'by'), raw(2, 'pl'), raw(3, 'lt')], snapshotPath = path.join(dir, 'site.json');
        await checkQuestBookFreshness({dataDir: dir, sourceRoot: dir, receiptPath: null, snapshotPath, now: () => new Date('2026-12-22T10:00:00Z'),
          fetchImpl: async () => ({ok: true, status: 200, json: async () => ({count: 3, next: null, results})})});
        const next = await buildQuestBookCatalog(JSON.parse(await readFile(snapshotPath, 'utf8')));
        console.log(JSON.stringify({total: next.totalPublished, counts: next.countryCounts, quests: next.quests.length}));
      } finally { await rm(dir, {recursive: true, force: true}); }
    `))).toEqual({total: 3, counts: {BY: 1, PL: 1}, quests: 2});
  });
});

describe('снимок книг квестов: обход сайта и квитанция (#5267)', () => {
  it('список читается по страницам до конца; неполный список — ошибка, а не «свежо»', () => {
    expect(ok(run(`
      const raw = (id, questId) => ({id, quest_id: questId, title: 'Квест', points: 3, city_id: '5', city_name: 'Гродно', city_alias: 'grodno',
        country_code: 'by', country_id: '1', duration_min: 60, difficulty: 'easy', tags: {history: true}, cover_url: cover(id, 'a'),
        media: {cover: {variants: {original: cover(id, 'orig')}}}});
      const pages = {
        'https://metravel.by/api/quests/?lang=ru&limit=500': {count: 2, next: 'https://metravel.by/api/quests/?lang=ru&limit=500&page=2', results: [raw(1, 'a')]},
        'https://metravel.by/api/quests/?lang=ru&limit=500&page=2': {count: 2, next: null, results: [raw(2, 'b')]},
      };
      const calls = [];
      const fetchImpl = async url => { calls.push(url); return {ok: true, status: 200, json: async () => pages[url]}; };
      const snapshot = await fetchPublishedQuestCatalog({fetchImpl, now: () => new Date('2026-12-22T10:00:00Z')});
      const short = async () => ({ok: true, status: 200, json: async () => ({count: 5, next: null, results: [raw(1, 'a')]})});
      await assert.rejects(() => fetchPublishedQuestCatalog({fetchImpl: short}), /неполон/);
      const foreign = async () => ({ok: true, status: 200, json: async () => ({count: 2, next: 'https://example.org/next', results: [raw(1, 'a')]})});
      await assert.rejects(() => fetchPublishedQuestCatalog({fetchImpl: foreign}), /Чужой адрес/);
      console.log(JSON.stringify({pages: snapshot.pages, total: snapshot.total, calls: calls.length,
        first: {questId: snapshot.quests[0].questId, points: snapshot.quests[0].points, durationMinutes: snapshot.quests[0].durationMinutes,
          coverOriginalUri: snapshot.quests[0].coverOriginalUri}}));
    `))).toEqual({
      pages: 2, total: 2, calls: 2,
      first: {questId: 'a', points: 3, durationMinutes: 60, coverOriginalUri: 'https://metravel.by/quest-cover/quests/1/main/orig.webp'},
    });
  });

  it('сборка отказывает без квитанции, по старой, по чужой редакции, по поверхностной и по устаревшему снимку', () => {
    expect(ok(run(`
      const dir = await mkdtemp(path.resolve('.codex-temp/quest-freshness-fixture-'));
      try {
        const data = path.join(dir, 'data'), work = path.join(dir, 'work'), receiptPath = path.join(work, 'freshness.json');
        await mkdir(data); await mkdir(path.join(work, 'bundles'), {recursive: true});
        const catalogPath = path.join(data, 'catalog.json');
        await writeFile(catalogPath, JSON.stringify(catalog));
        await writeFile(path.join(data, 'selection.json'), JSON.stringify(selection));
        await writeFile(path.join(data, 'by-volume-1.json'), JSON.stringify(volumes[0]));
        await writeFile(path.join(work, 'bundles', '1-royal.json'), JSON.stringify(bundle(1, 'royal', [step(1, 'Ратуша'), step(2, 'Замок')])));
        // Бандл без протокола клиента после #4318 — 426 (#5265).
        const site = quests => async (url, init) => ({ok: init.headers['X-MeTravel-Quest-Protocol'] === '2', status: 426, json: async () => url.includes('/api/quests/1/')
          ? bundle(1, 'royal', [step(1, 'Ратуша'), step(2, 'Замок')])
          : {count: quests.length, next: null, results: quests}});
        const raw = (id, questId, coverName = 'old') => ({id, quest_id: questId, title: 'Квест ' + questId, points: 2, city_id: '5', city_name: 'Гродно',
          city_alias: 'grodno', country_code: 'by', country_id: '1', duration_min: 60, difficulty: 'easy', tags: {history: true}, cover_url: cover(id, coverName)});
        const check = (quests, deep, at, sourceRoot = work) => checkQuestBookFreshness({dataDir: data, sourceRoot, receiptPath, deep, fetchImpl: site(quests), now: () => new Date(at)});
        const gate = (at, extra = {}) => assertQuestBookSnapshotFresh({receiptPath, catalogPath, now: Date.parse(at), ...extra});

        await assert.rejects(() => gate('2026-12-22T11:00:00Z'), /QUEST_BOOK_SNAPSHOT_NOT_VERIFIED: снимок каталога не сверен/);
        await check([raw(1, 'royal'), raw(2, 'reserve')], false, '2026-12-22T10:00:00Z');
        await assert.rejects(() => gate('2026-12-22T11:00:00Z'), /без состава точек и вступления/);
        const fresh = await check([raw(1, 'royal'), raw(2, 'reserve')], true, '2026-12-22T10:00:00Z');
        const accepted = await gate('2026-12-22T11:00:00Z');
        await assert.rejects(() => gate('2026-12-24T11:00:00Z'), /сверка старше 24 ч/);
        await writeFile(catalogPath, JSON.stringify({...catalog, verifiedAt: '2026-11-01'}));
        await assert.rejects(() => gate('2026-12-22T11:00:00Z'), /другой редакции снимка/);
        await writeFile(catalogPath, JSON.stringify(catalog));

        // Исходного бандла нет: вступление не сверено, «свежо» не доказано.
        await check([raw(1, 'royal'), raw(2, 'reserve')], true, '2026-12-22T10:20:00Z', path.join(dir, 'empty'));
        await assert.rejects(() => gate('2026-12-22T11:00:00Z'), /вступление сверено у 0 из 1/);

        // Каталог данных без файлов томов: расхождений нет, но ни один квест тома не сверен — не «свежо».
        const volumeFile = path.join(data, 'by-volume-1.json'), volumeBytes = await readFile(volumeFile);
        await rm(volumeFile);
        const hollow = await check([raw(1, 'royal'), raw(2, 'reserve')], true, '2026-12-22T10:10:00Z');
        await assert.rejects(() => gate('2026-12-22T11:00:00Z'), /состав точек сверен у 0 из 1 вошедших в тома квестов/);
        await writeFile(volumeFile, volumeBytes);
        assert.equal(hollow.status, 'fresh'); assert.equal(hollow.receipt.deepCompared, 0);

        // Обложка сменилась: отказ с числом квестов, а осознанная пересборка — только с причиной.
        const stale = await check([raw(1, 'royal', 'new'), raw(2, 'reserve')], true, '2026-12-22T10:30:00Z');
        await assert.rejects(() => gate('2026-12-22T11:00:00Z'), /QUEST_BOOK_SNAPSHOT_STALE: снимок от 2026-10-31 расходится с сайтом у 1 квестов \\(в томах — 1\\)/);
        await assert.rejects(() => gate('2026-12-22T11:00:00Z', {staleReason: '   '}), /QUEST_BOOK_SNAPSHOT_STALE/);
        const forced = await gate('2026-12-22T11:00:00Z', {staleReason: 'правка вёрстки изданной редакции'});
        console.log(JSON.stringify({fresh: fresh.status, deepCompared: fresh.summary.deepCompared, introCompared: fresh.summary.introCompared,
          accepted: accepted.status, stale: stale.status, byKind: stale.receipt.byKind, forced: forced.acceptedStaleReason,
          receipt: JSON.parse(await readFile(receiptPath, 'utf8')).status}));
      } finally { await rm(dir, {recursive: true, force: true}); }
    `))).toEqual({
      fresh: 'fresh', deepCompared: 1, introCompared: 1, accepted: 'fresh', stale: 'stale', byKind: {cover: 1},
      forced: 'правка вёрстки изданной редакции', receipt: 'stale',
    });
  });

  it('сборщик томов проверяет квитанцию до любой работы и не создаёт выходной каталог', () => {
    expect(ok(run(`
      import {buildCountryQuestBooks} from './scripts/books/build-quest-books.mjs';
      import {stat} from 'node:fs/promises';
      const dir = await mkdtemp(path.resolve('.codex-temp/quest-freshness-build-'));
      try {
        const output = path.join(dir, 'output');
        await assert.rejects(() => buildCountryQuestBooks({output, freshnessReceiptPath: path.join(dir, 'absent.json')}), /QUEST_BOOK_SNAPSHOT_NOT_VERIFIED/);
        await assert.rejects(() => stat(output));
        console.log(JSON.stringify({refused: true}));
      } finally { await rm(dir, {recursive: true, force: true}); }
    `))).toEqual({refused: true});
  });
});

describe('сбор исходников томов (#5267)', () => {
  it('берёт только вошедшие в тома квесты, по одному запросу; снятый с сайта квест — ошибка сбора', () => {
    expect(ok(run(`
      const dir = await mkdtemp(path.resolve('.codex-temp/quest-collect-fixture-'));
      try {
        const coverBytes = Buffer.from('обложка');
        let active = 0, peak = 0; const calls = [];
        const fetchImpl = async (url, init) => {
          active += 1; peak = Math.max(peak, active); calls.push(url);
          await new Promise(resolve => setTimeout(resolve, 2));
          active -= 1;
          if (url.includes('/api/quests/1/')) {
            if (init.headers['X-MeTravel-Quest-Protocol'] !== '2') return {ok: false, status: 426};
            const bytes = Buffer.from(JSON.stringify(bundle(1, 'royal', [step(1, 'Ратуша'), step(2, 'Замок')])));
            return {ok: true, status: 200, arrayBuffer: async () => bytes};
          }
          if (url === cover(1, 'old')) return {ok: true, status: 200, arrayBuffer: async () => coverBytes};
          return {ok: false, status: 404, arrayBuffer: async () => Buffer.alloc(0)};
        };
        const imageMetadata = async () => ({width: 1200, height: 800, format: 'webp'});
        const collected = await collectQuestBookSources({
          snapshot: live([liveQuest(1, 'royal'), liveQuest(2, 'reserve')]), selection, root: dir, fetchImpl, imageMetadata,
          now: () => new Date('2026-12-22T10:00:00Z'),
        });
        const quest = collected.quests[0];
        const saved = JSON.parse(await readFile(path.join(dir, 'source-collection.json'), 'utf8'));
        const gone = await collectQuestBookSources({
          snapshot: live([liveQuest(2, 'reserve')]), selection, root: dir, fetchImpl, imageMetadata,
        });
        const broken = await collectQuestBookSources({
          snapshot: live([liveQuest(1, 'royal', {coverUri: cover(1, 'removed')})]), selection, root: dir, fetchImpl, imageMetadata,
        });
        console.log(JSON.stringify({
          quests: collected.quests.length, errors: collected.errors.length, calls: calls.slice(0, 2), peak,
          points: quest.points.map(point => point.title), cover: {bytes: quest.cover.bytes, widthPx: quest.cover.widthPx, format: quest.cover.format},
          coverStored: (await readFile(quest.cover.localPath)).equals(coverBytes), bundleStored: path.basename(quest.source.bundlePath),
          saved: saved.quests.length, warnings: quest.warnings,
          gone: gone.errors.map(error => error.questId + ': ' + error.message), broken: broken.errors.map(error => error.message),
        }));
      } finally { await rm(dir, {recursive: true, force: true}); }
    `))).toEqual({
      quests: 1, errors: 0, peak: 1,
      calls: ['https://metravel.by/api/quests/1/?lang=ru', 'https://metravel.by/quest-cover/quests/1/main/old.webp'],
      points: ['Ратуша', 'Замок'], cover: {bytes: 14, widthPx: 1200, format: 'webp'}, coverStored: true, bundleStored: '1-royal.json',
      saved: 1, warnings: [],
      gone: ['royal: Quest is no longer published'],
      broken: ['HTTP 404: https://metravel.by/quest-cover/quests/1/main/removed.webp'],
    });
  });
});
