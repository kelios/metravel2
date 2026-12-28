#!/usr/bin/env node
/**
 * Универсальная миграция квеста на прод из data-файла.
 * Идемпотентно: переиспользует существующий город (по имени) и квест (по quest_id),
 * не дублирует шаги и финал.
 *
 * Режим запуска обязателен и выбирается явно (#1934):
 *
 *   node scripts/migrate-quest-from-file.js --source-file=scripts/tallinn-quest-data.js --dry-run
 *   node scripts/migrate-quest-from-file.js --source-file=scripts/tallinn-quest-data.js --apply \
 *     [--api-url=https://metravel.by] [--token=…]
 */

const fs = require('node:fs');
const path = require('path');
const { assertQuestCoverAspect } = require('./lib/questCoverAspect');

const { rethrowTerminalAuthError, createToolSession, TokenError  } = require('./lib/metravel-tool-session');

const { parseCliArgs, parseCliTokens, requireNonEmptySelection, requireNoBatchFailures, runCli } = require('./lib/cli-contract');
const { findQuestCountryCodeGaps } = require('./lib/questCountryCodes');
const { isDjangoHttpUrl, isPythonWhitespaceOnly } = require('./lib/questPoiInfoUrl');

const USAGE = `Универсальная миграция квеста на прод из data-файла

Usage:
  node scripts/migrate-quest-from-file.js --source-file <file> (--dry-run | --apply) [--api-url <url>] [--token <token>]

Options:
  --source-file <file>  локальный data-файл квестов (обязателен)
  --dry-run             репетиция: печатает POST-и, на прод ничего не пишет
  --apply               боевая запись; для нового квеста нужен assets/quests/<camelCaseId>/cover.png
  --api-url <url>       адрес прода (по умолчанию https://metravel.by)
  --token <token>       токен; по умолчанию METRAVEL_TOKEN или ~/.metravel_token
  --help, -h            напечатать эту справку и выйти`;

const CLI_SPEC = {
    name: 'migrate-quest-from-file',
    usage: USAGE,
    selection: 'quests from the data file',
    modes: {
        flags: ['dry-run', 'apply'],
        label: 'режимы запуска',
        missing: 'Режим не выбран: --dry-run (репетиция) или --apply (боевая запись) — явно',
    },
    flags: {
        'source-file': { type: 'string', required: true },
        'api-url': { type: 'string', default: 'https://metravel.by', stripTrailingSlash: true },
        token: { type: 'string', allowLeadingDash: true },
        'dry-run': { type: 'boolean' },
        apply: { type: 'boolean' },
    },
};

const parseArgs = (tokens) => parseCliTokens(tokens, CLI_SPEC);

let API_BASE = 'https://metravel.by';
let SESSION = null;
let isDryRun = false;

function createSession(explicit) {
    return createToolSession({ origin: API_BASE, explicit });
}

function toBackendDecimal(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '0';
    return Number(num.toFixed(6)).toString();
}

async function apiPost(endpoint, payload, coverPath) {
    if (isDryRun) {
        console.log(`  [DRY] POST ${endpoint}`, JSON.stringify(payload).substring(0, 160));
        return { id: Math.floor(Math.random() * 1000) };
    }
    let body;
    let headers;
    if (coverPath) {
        body = new FormData();
        for (const [name, value] of Object.entries(payload)) {
            if (value === undefined) continue;
            const serialized = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
            body.append(name, serialized);
        }
        body.append('cover_image', new Blob([fs.readFileSync(coverPath)], { type: 'image/png' }), 'cover.png');
    } else {
        headers = { 'Content-Type': 'application/json' };
        body = JSON.stringify(payload);
    }
    const response = await SESSION.request(endpoint, { method: 'POST', headers, body });
    if (!response.ok) {
        throw new TokenError('response', { status: response.status });
    }
    return response.json();
}

async function apiGet(endpoint) {
    if (isDryRun) return { data: [] };
    const response = await SESSION.request(endpoint, { method: 'GET', headers: QUEST_PROTOCOL_HEADERS });
    if (!response.ok) {
        throw new TokenError('response', { status: response.status });
    }
    return response.json();
}

// Проверяем всю партию до первого POST: в одном data-файле бывают несколько квестов.
async function prepareQuests(quests) {
    const prepared = [];
    // Вся партия сверяется до первой записи: иначе видимый квест создаётся без отклонённого шага.
    for (const quest of quests) {
        const roles = expectedRoles(quest.steps);
        for (const step of quest.steps) {
            poiInfoPayload(step);
            pointRoleFor(step, roles);
        }
    }
    requireQuestRules(quests, { intro: true });
    for (const quest of quests) {
        let bundle;
        try {
            bundle = await apiGet(`/api/quests/by-quest-id/${encodeURIComponent(quest.quest_id)}/`);
        } catch (error) {
            if (!(error instanceof TokenError && error.status === 404)) throw error;
        }
        let coverPath;
        if (!isDryRun && !bundle?.id) {
            if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(quest.quest_id)) {
                throw new Error(`Невозможно определить каталог обложки для quest_id: ${quest.quest_id}`);
            }
            const assetDir = quest.quest_id.replace(/-([a-z0-9])/g, (_, char) => char.toUpperCase());
            coverPath = path.resolve(__dirname, '../assets/quests', assetDir, 'cover.png');
            if (!fs.existsSync(coverPath)) throw new Error(`Нет обложки нового квеста: ${coverPath}`);
            assertQuestCoverAspect(coverPath);
        }
        prepared.push({ quest, bundle, coverPath });
    }
    return prepared;
}

// answer_pattern задан в данных как {type, value} и проверен в prepareQuests; backend ждёт строку
const serializeAnswer = (step) => JSON.stringify(step.answer_pattern);

function finaleText(finale) {
    if (!finale) return '';
    if (typeof finale === 'string') return finale;
    return finale.text || finale.story || '';
}

// point_role: бэкенд (quests/models.py, миграция 0023) требует структурную роль у
// каждого нумерованного шага активного квеста: 'required' | 'optional' | 'final';
// интро — 'start'. Явное поле point_role в data-файле имеет приоритет; иначе
// роль выводится по тому же правилу, что чинит прод и стережёт гвардия, —
// `scripts/lib/questPointRoles.js` → `expectedRoles`: точка «по желанию» →
// optional, последняя не-«по желанию» → final (за ней допустим хвост «по
// желанию», #3824), остальные → required.
//
// Раньше здесь стояла собственная эвристика «answer_pattern.type === 'any' →
// optional». На новом контенте она давала тот же ответ (у всех optional-точек
// свежих квестов «(по желанию)» написано в заголовке), но на старом расходилась
// с продом: в квестах из статей (#1652) `any` стоял на ОБЯЗАТЕЛЬНЫХ точках с
// плохими вопросами, и перезаливка такого квеста выкинула бы их из зачёта
// (#1802).
const POINT_ROLES = ['required', 'optional', 'final'];
const { expectedRoles, stepKey } = require('./lib/questPointRoles');
const { questBundleHasIntro } = require('./lib/questBundles');
const { QUEST_PROTOCOL_HEADERS } = require('./lib/questProtocol');
const { requireQuestRules } = require('./lib/questTranslation/editorSource');
function pointRoleFor(step, expected) {
    const explicit = step.point_role || step.pointRole;
    if (explicit) {
        if (!POINT_ROLES.includes(explicit)) {
            throw new Error(`point_role шага ${step.step_id}: недопустимое значение "${explicit}" (разрешены: ${POINT_ROLES.join(', ')})`);
        }
        return explicit;
    }
    return expected.get(stepKey(step));
}

// poi_info: бэкенд принимает строго {is_museum: bool(об.), opening_hours?, ticket_price?, website?}
const POI_INFO_ALLOWED = ['is_museum', 'opening_hours', 'ticket_price', 'website'];
const POI_INFO_TEXT_MAX_LENGTH = 500;
function poiInfoPayload(step) {
    const raw = step.poi_info || step.poiInfo;
    if (!raw || typeof raw !== 'object') return undefined;
    const unknown = Object.keys(raw).filter(k => !POI_INFO_ALLOWED.includes(k));
    if (unknown.length) {
        throw new Error(`poi_info шага ${step.step_id}: недопустимые поля ${unknown.join(', ')} (разрешены: ${POI_INFO_ALLOWED.join(', ')})`);
    }
    if (typeof raw.is_museum !== 'boolean') {
        throw new Error(`poi_info шага ${step.step_id}: is_museum обязателен и должен быть boolean`);
    }
    // Бэкенд (quests/models.py → validate_poi_info) отвечает 400 на пустую строку, текст длиннее 500 и не-HTTP(S) website.
    const empty = POI_INFO_ALLOWED.filter(k => k !== 'is_museum' && k in raw
        && (typeof raw[k] !== 'string' || (k === 'website' ? !raw[k].trim() : isPythonWhitespaceOnly(raw[k]))));
    if (empty.length) {
        throw new Error(`poi_info шага ${step.step_id}: пустые поля ${empty.join(', ')} — убери поле или заполни`);
    }
    const tooLong = POI_INFO_ALLOWED.filter(k => k !== 'is_museum' && k in raw && [...raw[k]].length > POI_INFO_TEXT_MAX_LENGTH);
    if (tooLong.length) {
        throw new Error(`poi_info шага ${step.step_id}: длиннее ${POI_INFO_TEXT_MAX_LENGTH} знаков ${tooLong.join(', ')}`);
    }
    if ('website' in raw && !isDjangoHttpUrl(raw.website)) {
        throw new Error(`poi_info шага ${step.step_id}: website должен быть адресом http(s)`);
    }
    return raw;
}

let QUESTS = [];

// Кэш «имя города → id» на весь прогон: GET /api/quest-cities/ может не отдать
// только что созданный город (пагинация), из-за чего второй квест того же
// source-файла создавал дубль city.
const cityIdByName = new Map();
const cityKey = (name) => (name || '').trim().toLowerCase();

async function main() {
    const args = parseCliArgs(process.argv, CLI_SPEC);
    isDryRun = args.mode === 'dry-run';
    API_BASE = args.apiUrl;
    SESSION = createSession(args.token);
    if (!isDryRun) await SESSION.ensureToken();
    QUESTS = requireNonEmptySelection(require(path.resolve(process.cwd(), args.sourceFile)), {
        what: 'квестов',
        source: `--source-file ${args.sourceFile}`,
        hint: 'data-файл должен экспортировать непустой массив квестов',
    });

    console.log(`🚀 Миграция из ${path.basename(args.sourceFile)} → ${API_BASE} (${isDryRun ? 'DRY RUN' : 'LIVE'})\n`);

    // #3768, #3928: проверяем страны всей партии в каталоге, локалях и у ассистента до записи.
    const countryGaps = findQuestCountryCodeGaps(QUESTS);
    if (countryGaps.length) {
        for (const gap of countryGaps) console.error(`❌ Страна: ${gap}`);
        requireNoBatchFailures(countryGaps.length, {
            total: QUESTS.length,
            message: `квестов с ошибкой в данных о стране: ${countryGaps.length}`,
        });
    }

    let failed = 0;
    let total = 0;
    const prepared = await prepareQuests(QUESTS);
    for (const { quest: q, bundle: existingBundle, coverPath } of prepared) {
        console.log(`\n📋 ${q.quest_id}: "${q.title}"`);
        let questDbId = existingBundle?.id;
        if (questDbId) console.log(`  ℹ️ Quest already exists: id=${questDbId}`);

        // 1. City: reuse by name (кэш прогона → API), create only if missing
        let cityId;
        if (!questDbId) {
            try {
                const key = cityKey(q.city.name);
                if (cityIdByName.has(key)) {
                    cityId = cityIdByName.get(key);
                    console.log(`  ♻️ City reused (run cache): id=${cityId} (${q.city.name})`);
                } else {
                    let existingCity = null;
                    try {
                        // Эндпоинт пагинирован и кладёт элементы в `data`
                        // (не `results`) — обходим все страницы по next_page_url.
                        let endpoint = '/api/quest-cities/';
                        while (endpoint && !existingCity) {
                            const page = await apiGet(endpoint);
                            const list = Array.isArray(page)
                                ? page
                                : (page?.data || page?.results || []);
                            existingCity = list.find(c => cityKey(c?.name) === key) || null;
                            const next = Array.isArray(page)
                                ? null
                                : (page?.next_page_url || page?.next || null);
                            endpoint = next ? next.replace(API_BASE, '') : null;
                        }
                    } catch (authError) {
                      rethrowTerminalAuthError(authError); /* список недоступен — упадём на создание */ }

                    if (existingCity?.id) {
                        cityId = existingCity.id;
                        console.log(`  ♻️ City reused: id=${cityId} (${q.city.name})`);
                    } else {
                        const city = await apiPost('/api/quest-cities/', {
                            name: q.city.name,
                            country: q.city.country,
                            lat: String(q.city.lat),
                            lng: String(q.city.lng),
                            status: 1,
                        });
                        cityId = city.id;
                        console.log(`  ✅ City: id=${cityId} (${q.city.name})`);
                    }
                    cityIdByName.set(key, cityId);
                }
            } catch (e) {
              rethrowTerminalAuthError(e);
            process.exitCode = 1;
                total += 1;
                failed += 1;
                console.error(`  ❌ City: ${e.message}`);
                continue;
            }
        }

        // 2. Create quest (if missing)
        if (!questDbId) {
            try {
                const quest = await apiPost('/api/quests/', {
                    quest_id: q.quest_id,
                    title: q.title,
                    city: cityId,
                    lat: String(q.meta.lat),
                    lng: String(q.meta.lng),
                    duration_min: q.meta.duration_min,
                    difficulty: q.meta.difficulty,
                    tags: q.meta.tags.reduce((a, t) => { a[t] = true; return a; }, {}),
                    pet_friendly: q.meta.pet_friendly,
                    storage_key: q.storage_key,
                    status: 1,
                }, coverPath);
                questDbId = quest.id;
                console.log(`  ✅ Quest: id=${questDbId}`);
            } catch (e) {
              rethrowTerminalAuthError(e);
            process.exitCode = 1;
                total += 1;
                failed += 1;
                console.error(`  ❌ Quest: ${e.message}`);
                continue;
            }
        }

        const existingStepIds = new Set(
            Array.isArray(existingBundle?.steps)
                ? existingBundle.steps.map(s => s?.step_id).filter(Boolean)
                : []
        );

        // 3. Intro step
        const hasIntro = questBundleHasIntro(existingBundle);
        if (q.intro && !hasIntro) {
            try {
                await apiPost('/api/quest-steps/', {
                    quest: questDbId,
                    step_id: q.intro.step_id || 'intro',
                    title: q.intro.title,
                    location: q.intro.location,
                    story: q.intro.story,
                    task: q.intro.task,
                    hint: q.intro.hint || null,
                    answer_pattern: serializeAnswer(q.intro),
                    lat: toBackendDecimal(q.intro.lat || 0),
                    lng: toBackendDecimal(q.intro.lng || 0),
                    maps_url: q.intro.mapsUrl || `https://metravel.by/quests/${encodeURIComponent(q.quest_id)}`,
                    input_type: 'text',
                    order: 0,
                    is_intro: true,
                    point_role: 'start',
                });
                console.log(`  ✅ Intro step`);
            } catch (e) {
              rethrowTerminalAuthError(e);
            process.exitCode = 1;
                total += 1;
                failed += 1;
                console.error(`  ❌ Intro: ${e.message}`);
            }
        } else if (q.intro && hasIntro) {
            console.log('  ℹ️ Intro already exists, skip');
        }

        // 4. Regular steps
        const expectedPointRoles = expectedRoles(q.steps);
        for (let i = 0; i < q.steps.length; i++) {
            const s = q.steps[i];
            if (existingStepIds.has(s.step_id)) {
                console.log(`  ℹ️ Step ${s.step_id} already exists, skip`);
                continue;
            }
            try {
                const stepPayload = {
                    quest: questDbId,
                    step_id: s.step_id,
                    title: s.title,
                    location: s.location,
                    story: s.story,
                    task: s.task,
                    hint: s.hint || null,
                    answer_pattern: serializeAnswer(s),
                    lat: toBackendDecimal(s.lat),
                    lng: toBackendDecimal(s.lng),
                    maps_url: s.mapsUrl,
                    input_type: s.inputType || (s.answer_pattern && (s.answer_pattern.type === 'range' || s.answer_pattern.type === 'exact' || s.answer_pattern.type === 'any_number') ? 'number' : 'text'),
                    order: i + 1,
                    is_intro: false,
                    point_role: pointRoleFor(s, expectedPointRoles),
                };
                const poiInfo = poiInfoPayload(s);
                if (poiInfo) stepPayload.poi_info = poiInfo;
                if (s.geo_verify) stepPayload.geo_verify = s.geo_verify;
                await apiPost('/api/quest-steps/', stepPayload);
                console.log(`  ✅ Step ${i + 1}/${q.steps.length}: ${s.step_id} — ${s.title}`);
            } catch (e) {
              rethrowTerminalAuthError(e);
            process.exitCode = 1;
                total += 1;
                failed += 1;
                console.error(`  ❌ Step ${s.step_id}: ${e.message}`);
            }
        }

        // 5. Finale
        const finale = finaleText(q.finale);
        if (existingBundle?.finale?.text) {
            console.log('  ℹ️ Finale already exists, skip');
        } else if (finale) {
            try {
                await apiPost('/api/quest-finales/', { quest: questDbId, text: finale });
                console.log(`  ✅ Finale`);
            } catch (e) {
              rethrowTerminalAuthError(e);
            process.exitCode = 1;
                total += 1;
                failed += 1;
                console.error(`  ❌ Finale: ${e.message}`);
            }
        }

        console.log(`\n🎉 Квест "${q.title}" готов!`);
        console.log(`   URL: https://metravel.by/quests/x/${q.quest_id}`);
    }

    console.log('\n✅ Миграция завершена');
    requireNoBatchFailures(failed, {
        total: Math.max(failed, total, QUESTS.length),
        message: `не применилось операций: ${failed}`,
    });
}

module.exports = { CLI_SPEC, USAGE, parseArgs, createSession, main };

if (require.main === module) {
    runCli(main, { name: CLI_SPEC.name, usage: USAGE });
}
