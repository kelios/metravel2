#!/usr/bin/env node
/**
 * Загрузка медиа-файлов квестов на прод через multipart PATCH.
 *
 * Эндпоинты:
 *   PATCH /api/quests/{id}/        → cover_image (file)
 *   PATCH /api/quest-steps/{id}/   → image (file)
 *   PATCH /api/quest-finales/{id}/ → video (file)
 *
 * node scripts/upload-quest-media-prod.js \
 *   --apply --api-url=https://metravel.by --token=YOUR_TOKEN --quest-id=warsaw-syrenka
 * Без флага режима — пробный прогон; боевая запись — только `--apply` (#3304).
 */

require('./lib/prodLoadGate');
const fs = require('fs');
const path = require('path');

const { assertQuestCoverAspect } = require('./lib/questCoverAspect');
const { QUEST_PROTOCOL_HEADERS } = require('./lib/questProtocol');
const { describeMediaObservation, observeMediaWrite } = require('./lib/questMediaWriteOutcome');

const args = process.argv.slice(2);
const { isDryRun } = require('./lib/one-off-write-mode').resolveOneOffWriteMode(args, { script: __filename, valueFlags: ['api-url', 'token', 'quest-id'] });
const apiUrlArg = args.find(a => a.startsWith('--api-url='));
const tokenArg = args.find(a => a.startsWith('--token='));
const questIdArg = args.find(a => a.startsWith('--quest-id='));
const API_BASE = apiUrlArg ? apiUrlArg.split('=')[1] : 'https://metravel.by';
const TOKEN = tokenArg ? tokenArg.split('=').slice(1).join('=') : null;
const ONLY_QUEST_ID = questIdArg ? questIdArg.split('=').slice(1).join('=').trim() : null;

const ASSETS_DIR = path.resolve(__dirname, '..', 'assets', 'quests');

function getMime(f) {
    const ext = path.extname(f).toLowerCase();
    return { '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.webp': 'image/webp' }[ext] || 'application/octet-stream';
}

function sizeMB(f) { try { return (fs.statSync(f).size / 1048576).toFixed(2); } catch { return '?'; } }

async function upload(endpoint, fieldName, filePath) {
    const buf = fs.readFileSync(filePath);
    const form = new FormData();
    form.append(fieldName, new File([buf], path.basename(filePath), { type: getMime(filePath) }));
    const headers = {};
    if (TOKEN) headers['Authorization'] = `Token ${TOKEN}`;
    const r = await fetch(`${API_BASE}${endpoint}`, { method: 'PATCH', redirect: 'error', headers, body: form, signal: AbortSignal.timeout(120000) })
        .catch((error) => { throw Object.assign(new Error('PATCH failed', { cause: error }), { reason: 'network' }); });
    // Ошибки 5xx оставляют исход неизвестным даже при смене URL. Тело ответа может быть пустым.
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    return r.status;
}

async function fetchBundle(questId) {
    const headers = { ...QUEST_PROTOCOL_HEADERS, 'X-MeTravel-Render': 'quest-media' };
    if (TOKEN) headers['Authorization'] = `Token ${TOKEN}`;
    const r = await fetch(`${API_BASE}/api/quests/by-quest-id/${questId}/`, { headers, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Fetch ${questId}: HTTP ${r.status}`);
    const bundle = await r.json();
    if (bundle?.quest_id !== questId || !Number.isSafeInteger(bundle.id) || bundle.id <= 0) {
        throw new Error('Missing exact quest identity');
    }
    return bundle;
}

// Keep the original write endpoints and use the exact same entity on both
// sides of a single PATCH. A missing/replaced identity is not proof of success.
async function uploadObserved({ questId, questDbId, endpoint, fieldName, filePath, urlField, select }) {
    const hasState = value => value && Object.hasOwn(value, urlField)
        && (value[urlField] == null || typeof value[urlField] === 'string');
    const readState = async () => {
        const bundle = await fetchBundle(questId);
        const state = bundle.id === questDbId ? select(bundle) : null;
        return hasState(state) ? state : null;
    };
    // Each media write gets its own fresh state, not the initial discovery
    // bundle: an earlier cover/step upload may have taken minutes.
    const before = await readState();
    if (!before) throw new Error(`Missing exact media state before PATCH: ${urlField}`);
    return observeMediaWrite({
        before,
        readState,
        write: () => upload(endpoint, fieldName, filePath),
        fields: [urlField],
    });
}

const QUEST_MEDIA = [
    {
        quest_id: 'warsaw-syrenka', assetsDir: 'warsawSyrenka', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'krakow-dragon', assetsDir: 'krakowDragon', cover: 'cover.png',
        stepImages: {},
        finaleVideo: 'krakowDragon.mp4',
    },
    {
        quest_id: 'pakocim-voices', assetsDir: 'pakocim', cover: 'cover.png',
        stepImages: {},
        finaleVideo: 'finale.mp4', // #3941: ролик 2025 года заменён видео из новой обложки
    },
    {
        quest_id: 'barkovshchina-spirits', assetsDir: 'barkovshchina', cover: 'cover.png',
        stepImages: {},
        finaleVideo: 'forest.mp4',
    },
    {
        quest_id: 'minsk-cmok', assetsDir: 'minskDragon', cover: 'cover.png',
        stepImages: {},
        finaleVideo: 'minskDragon.mp4',
    },
    {
        quest_id: 'akko-hidden-city-letter', assetsDir: 'akkoHiddenCityLetter', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'almaty-city-soundtrack', assetsDir: 'almatyCitySoundtrack', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'cesis-light-through-ages', assetsDir: 'cesisLightThroughAges', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'haapsalu-ilon-memory', assetsDir: 'haapsaluIlonMemory', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'haifa-eight-views', assetsDir: 'haifaEightViews', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'jaffa-sea-wish', assetsDir: 'jaffaSeaWish', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'jerusalem-city-gates', assetsDir: 'jerusalemCityGates', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'kaunas-modernist-letter', assetsDir: 'kaunasModernistLetter', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'klaipeda-port-keepers', assetsDir: 'klaipedaPortKeepers', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'kuldiga-water-stone', assetsDir: 'kuldigaWaterStone', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'kuressaare-giants-catch', assetsDir: 'kuressaareGiantsCatch', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'liepaja-wind-melody', assetsDir: 'liepajaWindMelody', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'nis-eight-seals', assetsDir: 'nisEightSeals', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'novi-sad-zmaj-notebook', assetsDir: 'noviSadZmajNotebook', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'palanga-birute-pines', assetsDir: 'palangaBirutePines', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'parnu-seaside-promise', assetsDir: 'parnuSeasidePromise', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'riga-eisenstein-facades', assetsDir: 'rigaEisensteinFacades', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'safed-old-quarter-light', assetsDir: 'safedOldQuarterLight', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'shymkent-common-sky', assetsDir: 'shymkentCommonSky', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'sremski-karlovci-return', assetsDir: 'sremskiKarlovciReturn', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'subotica-flowering-city', assetsDir: 'suboticaFloweringCity', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'tallinn-secret-window', assetsDir: 'tallinnSecretWindow', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'taraz-city-letter', assetsDir: 'tarazCityLetter', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'tartu-bridge-wish', assetsDir: 'tartuBridgeWish', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'turaida-valley-song', assetsDir: 'turaidaValleySong', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'astana-samruk-tree', assetsDir: 'astanaSamrukTree', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'belgrade-white-city', assetsDir: 'belgradeWhiteCity', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'trakai-castle', assetsDir: 'trakaiCastle', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'turkestan-yasawi', assetsDir: 'turkestanYasawi', cover: 'cover.png',
        stepImages: {},
    },
    {
        quest_id: 'vilnius-old-town', assetsDir: 'vilniusOldTown', cover: 'cover.png',
        stepImages: {},
    },
];

async function main() {
    if (ONLY_QUEST_ID === '') throw new Error('Empty quest id');
    console.log(`🚀 Upload quest media → ${API_BASE} (${isDryRun ? 'DRY RUN' : 'LIVE'})\n`);

    const selectedQuestMedia = ONLY_QUEST_ID
        ? QUEST_MEDIA.filter(qm => qm.quest_id === ONLY_QUEST_ID)
        : QUEST_MEDIA;

    if (ONLY_QUEST_ID && selectedQuestMedia.length === 0) {
        throw new Error(`Unknown quest id: ${ONLY_QUEST_ID}`);
    }

    let failures = 0;
    const reportOutcome = (label, outcome) => {
        failures++;
        console.error(`  ${label}: ${describeMediaObservation(outcome)}`);
    };
    for (const qm of selectedQuestMedia) {
        const dir = path.join(ASSETS_DIR, qm.assetsDir);
        console.log(`\n📋 ${qm.quest_id}`);

        // Fetch bundle to get DB IDs
        let bundle;
        try {
            bundle = await fetchBundle(qm.quest_id);
        } catch (e) {
            console.error(`  ❌ Cannot fetch bundle: ${e.message}`);
            failures++;
            continue;
        }

        const questDbId = bundle.id;
        const steps = bundle.steps || [];
        const finale = bundle.finale;

        // 1. Upload cover
        const coverPath = path.join(dir, qm.cover);
        if (fs.existsSync(coverPath)) {
            // #1987: этот скрипт — настоящий путь обложки на прод (поле
            // `cover_image` из `QuestWriteSerializer`), поэтому гейт пропорции
            // обязан стоять и здесь, а не только в двух соседних скриптах.
            // Проверяем и в dry-run: смысл прогона — узнать, что уедет.
            // Отказ здесь намеренно роняет весь прогон (`main().catch` →
            // exit 1), а не пропускает квест: скрипт адресный
            // (`--quest-id=…`), и тихо пропущенная обложка — ровно тот исход,
            // ради которого гейт и заведён.
            assertQuestCoverAspect(coverPath);
            if (isDryRun) {
                console.log(`  [DRY] cover: ${qm.cover} (${sizeMB(coverPath)} MB) → PATCH /api/quests/${questDbId}/`);
            } else {
                try {
                    const outcome = await uploadObserved({
                        questId: qm.quest_id, questDbId, endpoint: `/api/quests/${questDbId}/`,
                        fieldName: 'cover_image', filePath: coverPath, urlField: 'cover_url',
                        select: value => value,
                    });
                    reportOutcome(`cover (${sizeMB(coverPath)} MB)`, outcome);
                } catch (e) {
                    failures++;
                    console.error(`  ❌ cover: ${e.message}`);
                }
            }
        } else {
            failures++;
            console.error(`  Missing cover: ${qm.cover}`);
        }

        // 2. Upload step images
        // Build step_id → DB step id mapping
        const stepIdMap = {};
        for (const s of steps) {
            stepIdMap[s.step_id] = s.id;
        }

        // Track already-uploaded files to avoid re-uploading same file to same step
        const uploadedToSteps = new Set();
        for (const [stepId, imgFile] of Object.entries(qm.stepImages)) {
            const imgPath = path.join(dir, imgFile);
            const dbStepId = stepIdMap[stepId];
            if (!Number.isSafeInteger(dbStepId) || dbStepId <= 0) {
                failures++;
                console.log(`  ⚠️  step ${stepId}: not found in DB`);
                continue;
            }
            if (!fs.existsSync(imgPath)) {
                failures++;
                console.log(`  ⚠️  step ${stepId}: file ${imgFile} not found`);
                continue;
            }

            const key = `${dbStepId}-${imgFile}`;
            if (uploadedToSteps.has(key)) continue;
            uploadedToSteps.add(key);

            if (isDryRun) {
                console.log(`  [DRY] step ${stepId}: ${imgFile} (${sizeMB(imgPath)} MB) → PATCH /api/quest-steps/${dbStepId}/`);
            } else {
                try {
                    const outcome = await uploadObserved({
                        questId: qm.quest_id, questDbId, endpoint: `/api/quest-steps/${dbStepId}/`,
                        fieldName: 'image', filePath: imgPath, urlField: 'image_url',
                        select: value => value.steps?.find(step => step.id === dbStepId && step.step_id === stepId),
                    });
                    reportOutcome(`step ${stepId} image (${sizeMB(imgPath)} MB)`, outcome);
                } catch (e) {
                    failures++;
                    console.error(`  ❌ step ${stepId}: ${e.message}`);
                }
            }
        }

        // 3. Upload finale video
        if (qm.finaleVideo) {
            const videoPath = path.join(dir, qm.finaleVideo);
            const finaleDbId = finale?.id;
            if (fs.existsSync(videoPath)) {
                if (!Number.isSafeInteger(finaleDbId) || finaleDbId <= 0) {
                    console.error('  Missing exact finale identity. No video PATCH sent.');
                    failures++;
                    continue;
                }
                if (isDryRun) {
                    console.log(`  [DRY] video: ${qm.finaleVideo} (${sizeMB(videoPath)} MB) → PATCH /api/quest-finales/${finaleDbId}/`);
                } else {
                    try {
                        const outcome = await uploadObserved({
                            questId: qm.quest_id, questDbId, endpoint: `/api/quest-finales/${finaleDbId}/`,
                            fieldName: 'video', filePath: videoPath, urlField: 'video_url',
                            select: value => value.finale?.id === finaleDbId ? value.finale : null,
                        });
                        reportOutcome(`video (${sizeMB(videoPath)} MB)`, outcome);
                    } catch (e) {
                        failures++;
                        console.error(`  ❌ video: ${e.message}`);
                    }
                }
            } else {
                failures++;
                console.error(`  Missing video: ${qm.finaleVideo}`);
            }
        }
    }

    if (failures) {
        process.exitCode = 1;
        console.error(`\nНе подтверждено загрузок: ${failures}`);
    } else console.log('\n✅ Done');
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
