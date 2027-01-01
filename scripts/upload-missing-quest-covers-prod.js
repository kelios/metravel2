#!/usr/bin/env node
/**
 * Upload only missing quest covers to production.
 *
 * Перед каждым PATCH проверяем каталог и детали. Это не защищает от другой
 * записи между GET и PATCH. Не запускать одновременно с другим редактором.
 *
 * Usage:
 *   node scripts/upload-missing-quest-covers-prod.js --dry-run --api-url=https://metravel.by
 *   node scripts/upload-missing-quest-covers-prod.js --apply --api-url=https://metravel.by --token=YOUR_TOKEN
 *
 * You can also pass the token through QUEST_UPLOAD_TOKEN to keep it out of shell history.
 * Без флага режима — пробный прогон; боевая запись — только `--apply` (#3304).
 */

require('./lib/prodLoadGate');
const fs = require('fs');
const path = require('path');

const { assertQuestCoverAspect } = require('./lib/questCoverAspect');
const { QUEST_PROTOCOL_HEADERS } = require('./lib/questProtocol');
const { describeMediaObservation, hasRealCover, observeMediaWrite } = require('./lib/questMediaWriteOutcome');

const args = process.argv.slice(2);
const { isDryRun } = require('./lib/one-off-write-mode').resolveOneOffWriteMode(args, { script: __filename, valueFlags: ['api-url', 'token', 'quest-id'] });
const apiUrlArg = args.find((arg) => arg.startsWith('--api-url='));
const tokenArg = args.find((arg) => arg.startsWith('--token='));
const onlyQuestIdArg = args.find((arg) => arg.startsWith('--quest-id='));

const API_BASE = apiUrlArg ? apiUrlArg.split('=').slice(1).join('=').replace(/\/+$/, '') : 'https://metravel.by';
const TOKEN = tokenArg ? tokenArg.split('=').slice(1).join('=') : process.env.QUEST_UPLOAD_TOKEN || null;
const ONLY_QUEST_ID = onlyQuestIdArg ? onlyQuestIdArg.split('=').slice(1).join('=').trim() : null;
const ASSETS_DIR = path.resolve(__dirname, '..', 'assets', 'quests');

const QUEST_COVERS = [
  { quest_id: 'minsk-batleyka-star', assetsDir: 'minskBatleykaStar', cover: 'cover.png' },
  { quest_id: 'grodno-two-stars', assetsDir: 'grodnoTwoStars', cover: 'cover.png' },
  { quest_id: 'vitebsk-zorka', assetsDir: 'vitebskZorka', cover: 'cover.png' },
  { quest_id: 'mogilev-winter-evening', assetsDir: 'mogilevWinterEvening', cover: 'cover.png' },
  { quest_id: 'brest-winter-candle', assetsDir: 'brestWinterCandle', cover: 'cover.png' },
  { quest_id: 'gomel-winter-tale', assetsDir: 'gomelWinterTale', cover: 'cover.png' },
  { quest_id: 'oshmyany-crossroads', assetsDir: 'oshmyanyCrossroads', cover: 'cover.png' },
  { quest_id: 'grodno-royal', assetsDir: 'grodnoRoyal', cover: 'cover.png' },
  { quest_id: 'brest-fortress', assetsDir: 'brestFortress', cover: 'cover.png' },
  { quest_id: 'vitebsk-chagall', assetsDir: 'vitebskChagall', cover: 'cover.png' },
  { quest_id: 'mogilev-stargazer', assetsDir: 'mogilevStargazer', cover: 'cover.png' },
  { quest_id: 'lida-castle', assetsDir: 'lidaCastle', cover: 'cover.png' },
  { quest_id: 'mir-castle', assetsDir: 'mirCastle', cover: 'cover.png' },
  { quest_id: 'nesvizh-radziwill', assetsDir: 'nesvizhRadziwill', cover: 'cover.png' },
  { quest_id: 'polotsk-ancient', assetsDir: 'polotskAncient', cover: 'cover.png' },
  { quest_id: 'gomel-palace', assetsDir: 'gomelPalace', cover: 'cover.png' },
  { quest_id: 'kossovo-ruzhany-palaces', assetsDir: 'kossovoRuzhanyPalaces', cover: 'cover.png' },
  { quest_id: 'minsk-loshitsa', assetsDir: 'minskLoshitsa', cover: 'cover.png' },
  { quest_id: 'minsk-traktorny', assetsDir: 'minskTraktorny', cover: 'cover.png' },
  { quest_id: 'minsk-dvoriki', assetsDir: 'minskDvoriki', cover: 'cover.png' },
  { quest_id: 'minsk-cipher', assetsDir: 'minskCipher', cover: 'cover.png' },
  { quest_id: 'krakow-kazimierz', assetsDir: 'krakowKazimierz', cover: 'cover.png' },
  { quest_id: 'krakow-podgorze', assetsDir: 'krakowPodgorze', cover: 'cover.png' },
  { quest_id: 'krakow-nowahuta', assetsDir: 'krakowNowaHuta', cover: 'cover.png' },
  { quest_id: 'wroclaw-gnomes', assetsDir: 'wroclawGnomes', cover: 'cover.png' },
  { quest_id: 'gdansk-amber', assetsDir: 'gdanskAmber', cover: 'cover.png' },
  { quest_id: 'poznan-goats', assetsDir: 'poznanGoats', cover: 'cover.png' },
  { quest_id: 'torun-copernicus', assetsDir: 'torunCopernicus', cover: 'cover.png' },
  { quest_id: 'lublin-old-town', assetsDir: 'lublinOldTown', cover: 'cover.png' },
  { quest_id: 'bialystok-zamenhof', assetsDir: 'bialystokZamenhof', cover: 'cover.png' },
  { quest_id: 'kaunas-capital', assetsDir: 'kaunasCapital', cover: 'cover.png' },
  { quest_id: 'pinsk-polesie', assetsDir: 'pinskPolesie', cover: 'cover.png' },
  { quest_id: 'tbilisi-warm-city', assetsDir: 'tbilisiWarmCity', cover: 'cover.png' },
  { quest_id: 'istanbul-empires', assetsDir: 'istanbulEmpires', cover: 'cover.png' },
  { quest_id: 'novogrudok-crown', assetsDir: 'novogrudokCrown', cover: 'cover.png' },
  { quest_id: 'batumi-golden-fleece', assetsDir: 'batumiGoldenFleece', cover: 'cover.png' },
  { quest_id: 'bobruisk-beaver-odessa', assetsDir: 'bobruiskBeaverOdessa', cover: 'cover.png' },
  { quest_id: 'budapest-two-cities', assetsDir: 'budapestTwoCities', cover: 'cover.png' },
  { quest_id: 'kutaisi-golden-age', assetsDir: 'kutaisiGoldenAge', cover: 'cover.png' },
  { quest_id: 'antalya-kaleici', assetsDir: 'antalyaKaleici', cover: 'cover.png' },
  { quest_id: 'istanbul-galata', assetsDir: 'istanbulGalata', cover: 'cover.png' },
  { quest_id: 'vienna-imperial-secrets', assetsDir: 'viennaSecrets', cover: 'cover.jpg' },
  { quest_id: 'paris-point-zero', assetsDir: 'parisPointZero', cover: 'cover.png' },
  { quest_id: 'amsterdam-on-piles', assetsDir: 'amsterdamOnPiles', cover: 'cover.png' },
  { quest_id: 'berlin-wall-line', assetsDir: 'berlinWallLine', cover: 'cover.png' },
  { quest_id: 'brest-lantern', assetsDir: 'brestLantern', cover: 'cover.png' },
  { quest_id: 'vitebsk-avangard', assetsDir: 'vitebskAvangard', cover: 'cover.png' },
  { quest_id: 'grodno-gorodnitsa', assetsDir: 'grodnoGorodnitsa', cover: 'cover.png' },
  { quest_id: 'baranovichi-dva-goroda', assetsDir: 'baranovichiDvaGoroda', cover: 'cover.png' },
  { quest_id: 'gervyaty-kostel', assetsDir: 'gervyatyKostel', cover: 'cover.png' },
  { quest_id: 'lubcha-castle-revival', assetsDir: 'lubchaCastleRevival', cover: 'cover.png' },
  { quest_id: 'shchuchin-versal', assetsDir: 'shchuchinVersal', cover: 'cover.png' },
  { quest_id: 'zheludok-palace', assetsDir: 'zheludokPalace', cover: 'cover.png' },
  { quest_id: 'braslav-mezh-ozyor', assetsDir: 'braslavMezhOzyor', cover: 'cover.png' },
  { quest_id: 'slavgorod-blue-krinica', assetsDir: 'slavgorodBlueKrinica', cover: 'cover.png' },
  { quest_id: 'golshany-black-monk', assetsDir: 'golshanyBlackMonk', cover: 'cover.png' },
  { quest_id: 'svityaz-sunken-city', assetsDir: 'svityazSunkenCity', cover: 'cover.png' },
  { quest_id: 'turov-growing-crosses', assetsDir: 'turovGrowingCrosses', cover: 'cover.png' },
  { quest_id: 'yelnya-bog-bells', assetsDir: 'yelnyaBogBells', cover: 'cover.png' },
  { quest_id: 'krevo-walled-maiden', assetsDir: 'krevoWalledMaiden', cover: 'cover.png' },
  { quest_id: 'zhirovichi-icon-pear', assetsDir: 'zhirovichiIconPear', cover: 'cover.png' },
  { quest_id: 'lepel-tsmok', assetsDir: 'lepelTsmok', cover: 'cover.png' },
  { quest_id: 'vyaloe-tyshkevich-curse', assetsDir: 'vyaloeTyshkevichCurse', cover: 'cover.png' },
  { quest_id: 'kamenets-white-tower', assetsDir: 'kamenetsWhiteTower', cover: 'cover.png' },
  { quest_id: 'myadel-obet-i-ozernicy', assetsDir: 'myadelObetIOzernicy', cover: 'cover.png' },
  { quest_id: 'minsk-kids-zvezdochka', assetsDir: 'minskKidsZvezdochka', cover: 'cover.png' },
  { quest_id: 'minsk-teens-oktyabrskaya', assetsDir: 'minskTeensOktyabrskaya', cover: 'cover.png' },
  { quest_id: 'glubokoe-cherry-baron', assetsDir: 'glubokoeCherryBaron', cover: 'cover.png' },
  { quest_id: 'mozyr-polesie-capital', assetsDir: 'mozyrPolesieCapital', cover: 'cover.png' },
  { quest_id: 'minsk-cinema', assetsDir: 'minskCinema', cover: 'cover.png' },
  { quest_id: 'bielsko-biala-cartoon-vienna', assetsDir: 'bielskoBialaCartoonVienna', cover: 'cover.png' },
  { quest_id: 'szklarska-poreba-glass-town', assetsDir: 'szklarskaPorebaGlassTown', cover: 'cover.png' },
  { quest_id: 'banska-stiavnica-silver-love', assetsDir: 'banskaStiavnicaSilverLove', cover: 'cover.png' },
  { quest_id: 'vlora-independence', assetsDir: 'vloraIndependence', cover: 'cover.png' },
  { quest_id: 'swiety-krzyz-lysa-gora', assetsDir: 'swietyKrzyzLysaGora', cover: 'cover.png' },
  { quest_id: 'ojcow-lokietek', assetsDir: 'ojcowLokietek', cover: 'cover.png' },
  { quest_id: 'niedzica-skarb-inkow', assetsDir: 'niedzicaSkarbInkow', cover: 'cover.png' },
  { quest_id: 'zakopane-spiacy-rycerze', assetsDir: 'zakopaneSpiacyRycerze', cover: 'cover.png' },
  { quest_id: 'kruszwica-mysia-wieza', assetsDir: 'kruszwicaMysiaWieza', cover: 'cover.png' },
  { quest_id: 'karpacz-duch-gor', assetsDir: 'karpaczDuchGor', cover: 'cover.png' },
  { quest_id: 'leczyca-boruta', assetsDir: 'leczycaBoruta', cover: 'cover.png' },
  { quest_id: 'malbork-marienburg', assetsDir: 'malborkMarienburg', cover: 'cover.png' },
  { quest_id: 'kazimierz-dolny-kogut', assetsDir: 'kazimierzDolnyKogut', cover: 'cover.png' },
  { quest_id: 'sleza-swieta-gora', assetsDir: 'slezaSwietaGora', cover: 'cover.png' },
  { quest_id: 'krakow-bike-tyniec', assetsDir: 'krakowBikeTyniec', cover: 'cover.png' },
  { quest_id: 'krakow-bike-pradnik', assetsDir: 'krakowBikePradnik', cover: 'cover.png' },
  { quest_id: 'krakow-bike-wanda', assetsDir: 'krakowBikeWanda', cover: 'cover.png' },
  { quest_id: 'hel-jurata-amber', assetsDir: 'helJurataAmber', cover: 'cover.jpg' },
  { quest_id: 'hel-fishermen', assetsDir: 'helFishermen', cover: 'cover.jpg' },
  { quest_id: 'ozero-glubokoe-crystal', assetsDir: 'ozeroGlubokoeCrystal', cover: 'cover.png' },
  { quest_id: 'khotomlya-emerald-lakes', assetsDir: 'khotomlyaEmeraldLakes', cover: 'cover.png' },
  { quest_id: 'jaworzno-grodek', assetsDir: 'jaworznoGrodek', cover: 'cover.png' },
  { quest_id: 'baranovichi-bike-manors', assetsDir: 'baranovichiBikeManors', cover: 'cover.png' },
  { quest_id: 'krakow-zakrzowek', assetsDir: 'krakowZakrzowek', cover: 'cover.png' },
  { quest_id: 'bukhara-tower-and-nasreddin', assetsDir: 'bukharaTowerAndNasreddin', cover: 'cover.png' },
  { quest_id: 'turkestan-yasawi', assetsDir: 'turkestanYasawi', cover: 'cover.png' },
  { quest_id: 'samarkand-timur-legends', assetsDir: 'samarkandTimurLegends', cover: 'cover.png' },
  { quest_id: 'cesky-krumlov-white-lady', assetsDir: 'ceskyKrumlovWhiteLady', cover: 'cover.png' },
  { quest_id: 'almaty-apple-city', assetsDir: 'almatyAppleCity', cover: 'cover.png' },
  { quest_id: 'prague-vysehrad-libuse', assetsDir: 'pragueVysehradLibuse', cover: 'cover.png' },
  { quest_id: 'khiva-ichan-kala', assetsDir: 'khivaIchanKala', cover: 'cover.png' },
  { quest_id: 'astana-samruk-tree', assetsDir: 'astanaSamrukTree', cover: 'cover.png' },
  { quest_id: 'brno-dragon-and-wheel', assetsDir: 'brnoDragonAndWheel', cover: 'cover.png' },
  { quest_id: 'kutna-hora-silver', assetsDir: 'kutnaHoraSilver', cover: 'cover.png' },
  { quest_id: 'karlovy-vary-deer-leap', assetsDir: 'karlovyVaryDeerLeap', cover: 'cover.png' },
  { quest_id: 'cologne-heinzelmaennchen', assetsDir: 'cologneHeinzelmaennchen', cover: 'cover.png' },
  { quest_id: 'kazan-zilant-syuyumbike', assetsDir: 'kazanZilantSyuyumbike', cover: 'cover.png' },
  { quest_id: 'moscow-kremlin-legends', assetsDir: 'moscowKremlinLegends', cover: 'cover.png' },
  { quest_id: 'kaliningrad-kant-bridges', assetsDir: 'kaliningradKantBridges', cover: 'cover.png' },
  { quest_id: 'munich-devils-footstep', assetsDir: 'munichDevilsFootstep', cover: 'cover.png' },
  { quest_id: 'bremen-town-musicians', assetsDir: 'bremenTownMusicians', cover: 'cover.png' },
  { quest_id: 'krakow-nothing-twice', assetsDir: 'krakowNothingTwice', cover: 'cover.png' },
  { quest_id: 'molodechno-oginski-polonaise', assetsDir: 'molodechnoOginskiPolonaise', cover: 'cover.png' },
  { quest_id: 'toledo-three-cultures', assetsDir: 'toledoThreeCultures', cover: 'cover.png' },
  { quest_id: 'yaroslavl-bear-strelka', assetsDir: 'yaroslavlBearStrelka', cover: 'cover.png' },
  { quest_id: 'malmo-griffin-old-town', assetsDir: 'malmoGriffinOldTown', cover: 'cover.png' },
  { quest_id: 'shanghai-yuyuan-bund', assetsDir: 'shanghaiYuyuanBund', cover: 'cover.png' },
  { quest_id: 'nara-deer-messengers', assetsDir: 'naraDeerMessengers', cover: 'cover.png' },
  { quest_id: 'san-francisco-russian-hill', assetsDir: 'sanFranciscoRussianHill', cover: 'cover.png' },
  { quest_id: 'ohrid-samuil-kaneo', assetsDir: 'ohridSamuilKaneo', cover: 'cover.png' },
  { quest_id: 'uppsala-linnaeus-runes', assetsDir: 'uppsalaLinnaeusRunes', cover: 'cover.png' },
  { quest_id: 'mstislavl-two-hills', assetsDir: 'mstislavlTwoHills', cover: 'cover.png' },
  { quest_id: 'alesund-art-nouveau-fire', assetsDir: 'alesundArtNouveauFire', cover: 'cover.png' },
  { quest_id: 'slutsk-belts-anastasia', assetsDir: 'slutskBeltsAnastasia', cover: 'cover.png' },
  { quest_id: 'valletta-knights-grand-harbour', assetsDir: 'vallettaKnightsGrandHarbour', cover: 'cover.png' },
  { quest_id: 'dublin-molly-malone', assetsDir: 'dublinMollyMalone', cover: 'cover.png' },
  { quest_id: 'london-city-dragons', assetsDir: 'londonCityDragons', cover: 'cover.png' },
  { quest_id: 'edinburgh-royal-mile-bobby', assetsDir: 'edinburghRoyalMileBobby', cover: 'cover.png' },
  { quest_id: 'almaty-kids-apple-keeper', assetsDir: 'almatyKidsAppleKeeper', cover: 'cover.png' },
  { quest_id: 'antalya-karaalioglu-hidirlik', assetsDir: 'antalyaKaraaliogluHidirlik', cover: 'cover.png' },
  { quest_id: 'minsk-kids-chelyuskintsev-railway', assetsDir: 'minskKidsChelyuskintsevRailway', cover: 'cover.png' },
  { quest_id: 'minsk-osmolovka-opera', assetsDir: 'minskOsmolovkaOpera', cover: 'cover.png' },
  { quest_id: 'moscow-zamoskvorechye-merchants', assetsDir: 'moscowZamoskvorechyeMerchants', cover: 'cover.png' },
  { quest_id: 'spb-hare-island-fortress', assetsDir: 'spbHareIslandFortress', cover: 'cover.png' },
  { quest_id: 'spb-vasilievsky-sphinxes', assetsDir: 'spbVasilievskySphinxes', cover: 'cover.png' },
  { quest_id: 'moscow-kitay-gorod-wall', assetsDir: 'moscowKitayGorodWall', cover: 'cover.png' },
  { quest_id: 'tula-kremlin-levsha', assetsDir: 'tulaKremlinLevsha', cover: 'cover.png' },
  { quest_id: 'kolomna-marinka-tower', assetsDir: 'kolomnaMarinkaTower', cover: 'cover.png' },
  { quest_id: 'tver-trekhsvyatskaya-volga', assetsDir: 'tverTrekhsvyatskayaVolga', cover: 'cover.png' },
];

function getMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  }[ext] || 'application/octet-stream';
}

function sizeMB(filePath) {
  return (fs.statSync(filePath).size / 1048576).toFixed(2);
}

function authHeaders() {
  return TOKEN ? { Authorization: `Token ${TOKEN}` } : {};
}

function hasExistingCover(quest) {
  return hasRealCover(quest?.cover_url);
}

async function fetchQuestCatalog() {
  const quests = [];
  let url = `${API_BASE}/api/quests/`;
  for (let guard = 0; guard < 50 && url; guard += 1) {
    const response = await fetch(url, {
      headers: authHeaders(),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`GET quest catalog: HTTP ${response.status}: ${text.substring(0, 200)}`);
    }
    const payload = await response.json();
    const pageQuests = Array.isArray(payload) ? payload : payload.results || payload.data || [];
    quests.push(...pageQuests);
    const next = Array.isArray(payload) ? null : payload.next_page_url || payload.next || null;
    url = next ? new URL(next, API_BASE).toString() : null;
  }
  return new Map(quests.map((quest) => [quest.quest_id, quest]));
}

async function uploadCover(questDbId, coverPath) {
  // #1987: гейт пропорции стоит здесь, у самой мутации, а не только в dry-run —
  // партия квадратных обложек 19.09.2026 прошла весь пайплайн молча.
  assertQuestCoverAspect(coverPath);
  const buf = fs.readFileSync(coverPath);
  const form = new FormData();
  form.append('cover_image', new File([buf], path.basename(coverPath), { type: getMime(coverPath) }));

  const response = await fetch(`${API_BASE}/api/quests/${questDbId}/`, {
    method: 'PATCH', redirect: 'error',
    headers: authHeaders(),
    body: form,
    signal: AbortSignal.timeout(120000),
  }).catch((error) => { throw Object.assign(new Error('PATCH failed', { cause: error }), { reason: 'network' }); });

  if (!response.ok) throw Object.assign(new Error(`PATCH quest ${questDbId}: HTTP ${response.status}`), { status: response.status });
  return response.status;
}

async function fetchExactCoverState(questId, questDbId) {
  const response = await fetch(`${API_BASE}/api/quests/by-quest-id/${encodeURIComponent(questId)}/`, {
    headers: { ...authHeaders(), ...QUEST_PROTOCOL_HEADERS, 'X-MeTravel-Render': 'quest-media' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`GET quest ${questId}: HTTP ${response.status}`);
  const bundle = await response.json();
  if (!Number.isSafeInteger(questDbId) || questDbId <= 0 || bundle.id !== questDbId || bundle.quest_id !== questId) throw new Error(`GET quest ${questId}: identity changed`);
  if (!Object.hasOwn(bundle, 'cover_url') || (bundle.cover_url != null && typeof bundle.cover_url !== 'string')) throw new Error(`GET quest ${questId}: missing exact cover state`);
  return { cover_url: bundle.cover_url };
}

async function main() {
  if (ONLY_QUEST_ID === '') throw new Error('Empty quest id');
  const selected = ONLY_QUEST_ID
    ? QUEST_COVERS.filter((quest) => quest.quest_id === ONLY_QUEST_ID)
    : QUEST_COVERS;

  if (ONLY_QUEST_ID && selected.length === 0) {
    throw new Error(`Unknown quest id: ${ONLY_QUEST_ID}`);
  }

  console.log(`Upload missing quest covers -> ${API_BASE} (${isDryRun ? 'DRY RUN' : 'LIVE'})`);
  console.log(`Auth token: ${TOKEN ? 'present' : 'missing'}`);

  const questCatalog = await fetchQuestCatalog();

  let failures = 0;
  for (const quest of selected) {
    const coverPath = path.join(ASSETS_DIR, quest.assetsDir, quest.cover);
    console.log(`\n${quest.quest_id}`);

    if (!fs.existsSync(coverPath)) {
      failures++;
      console.error(`  local file is missing (${coverPath})`);
      continue;
    }

    const productionQuest = questCatalog.get(quest.quest_id);
    if (!productionQuest?.id) {
      failures++;
      console.error('  production quest is missing from /api/quests/');
      continue;
    }
    if (hasExistingCover(productionQuest)) {
      console.log('  skip: production cover_url already exists');
      continue;
    }

    if (isDryRun) {
      console.log(`  [DRY] cover ${quest.cover} (${sizeMB(coverPath)} MB) -> PATCH /api/quests/${productionQuest.id}/`);
      continue;
    }

    const freshQuest = (await fetchQuestCatalog()).get(quest.quest_id);
    if (!freshQuest?.id) {
      failures++;
      console.error('  production quest disappeared before upload');
      continue;
    }
    if (freshQuest.id !== productionQuest.id) {
      failures++;
      console.error('  Quest identity changed in catalog');
      continue;
    }
    if (hasExistingCover(freshQuest)) {
      console.log('  skip: production cover_url appeared before upload');
      continue;
    }

    try {
      // The exact detail read is also the before snapshot; repeat the
      // no-overwrite check because the catalog may be stale.
      const before = await fetchExactCoverState(quest.quest_id, freshQuest.id);
      if (hasExistingCover(before)) {
        console.log('  skip: production cover_url appeared before upload');
        continue;
      }
      const outcome = await observeMediaWrite({
        before,
        readState: () => fetchExactCoverState(quest.quest_id, freshQuest.id),
        write: () => uploadCover(freshQuest.id, coverPath),
        fields: ['cover_url'],
      });
      failures++;
      console.error(`  cover upload not confirmed: ${describeMediaObservation(outcome)}`);
    } catch (error) {
      failures++;
      console.error(`  cover upload not confirmed: ${error.message}`);
    }
  }

  if (failures) {
    process.exitCode = 1;
    console.error(`\nНе подтверждено загрузок: ${failures}`);
  } else console.log('\nDone');
}

main().catch((error) => {
  console.error('Fatal:', error.message);
  process.exit(1);
});
