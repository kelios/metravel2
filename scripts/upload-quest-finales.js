#!/usr/bin/env node
/**
 * Заливка финальных видео и постеров квестов на прод.
 *
 *   PATCH /api/quest-finales/{finaleId}/ → video (file) + poster (file)
 *
 * Токен: env METRAVEL_TOKEN, иначе .secrets/metravel-token.json ({"token": "..."}).
 * Протухший токен → 401 Invalid token; свежий: node scripts/get-quest-token.js.
 * Маппинг finaleId —
 * в scripts/generate-quest-finale-videos.js (сверен с прода по тексту финала).
 *
 * node scripts/upload-quest-finales.js [--dry-run | --apply] [--quest-id=...] [--posters-only]
 *   --posters-only — залить только постеры (включая старые квесты с готовым видео из EXISTING_VIDEO_QUESTS)
 * Без флага режима — пробный прогон; боевая запись — только `--apply` (#3304).
 */

const { rethrowTerminalAuthError, createToolSession, TokenError, formatTokenError  } = require('./lib/metravel-tool-session');
const { describeWriteOutcome, writeMediaWithOutcome } = require('./lib/questMediaWriteOutcome');
const { QUEST_PROTOCOL_HEADERS } = require('./lib/questProtocol');
const fs = require('fs');
const path = require('path');
const { QUESTS, EXISTING_VIDEO_QUESTS, ASSETS_DIR } = require('./generate-quest-finale-videos.js');

const API_BASE = process.env.QUEST_API_BASE || 'https://metravel.by';

// Файл ещё и модуль (`patchFinale` берут тесты): загруженный через require, он не
// читает чужой argv и в боевой режим не переходит.
const isEntry = require.main === module;
const args = isEntry ? process.argv.slice(2) : [];
const { isDryRun } = isEntry
    ? require('./lib/one-off-write-mode').resolveOneOffWriteMode(args, { script: __filename, valueFlags: ['quest-id'], booleanFlags: ['posters-only', 'video-only'] })
    : { isDryRun: true };
const postersOnly = args.includes('--posters-only');
const videoOnly = args.includes('--video-only');
const questIdArg = args.find(a => a.startsWith('--quest-id='));
const ONLY_QUEST_ID = questIdArg ? questIdArg.split('=')[1] : null;

const SESSION = createToolSession({ origin: API_BASE, order: ['env', 'json'] });

function sizeMB(f) { return (fs.statSync(f).size / 1048576).toFixed(2); }

async function patchFinale(finaleId, files, session = SESSION) {
    const form = new FormData();
    for (const [field, filePath] of Object.entries(files)) {
        const mime = filePath.endsWith('.mp4') ? 'video/mp4' : filePath.endsWith('.png') ? 'image/png' : filePath.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        form.append(field, new File([fs.readFileSync(filePath)], path.basename(filePath), { type: mime }));
    }
    const r = await session.request(`/api/quest-finales/${finaleId}/`, {
        method: 'PATCH',
        body: form,
    });
    if (!r.ok) throw new TokenError('response', { status: r.status });
    return r.json();
}

async function verifyFinale(questId) {
    const r = await fetch(`${API_BASE}/api/quests/by-quest-id/${questId}/`, { headers: QUEST_PROTOCOL_HEADERS });
    if (!r.ok) return null;
    const b = await r.json();
    return b.finale || null;
}

// Поле формы → поле финала в ответе чтения: по нему видно, сменился ли файл.
const FINALE_URL_FIELDS = { video: 'video_url', poster: 'poster_url' };

/**
 * Одна запись финала и её фактический исход (#5266): адреса файлов читаются до
 * и после PATCH. Таймаут ответа — не отказ: сервер мог уже принять тело, и
 * повторять PATCH автоматически нельзя.
 */
async function uploadFinale(q, files, { patch = patchFinale, read = verifyFinale, ...confirm } = {}) {
    return writeMediaWithOutcome({
        readState: () => read(q.questId),
        write: () => patch(q.finaleId, files),
        fields: Object.keys(files).map((field) => FINALE_URL_FIELDS[field]),
        ...confirm,
    });
}

async function main() {
    console.log(`🚀 Upload quest finales → ${API_BASE} (${isDryRun ? 'DRY RUN' : 'LIVE'})\n`);

    const targets = postersOnly
        ? [...QUESTS, ...EXISTING_VIDEO_QUESTS]
        : QUESTS;
    let failed = 0;

    for (const q of targets) {
        if (ONLY_QUEST_ID && q.questId !== ONLY_QUEST_ID) continue;
        const dir = path.join(ASSETS_DIR, q.dir);
        const videoPath = path.join(dir, 'finale.mp4');
        const posterPath = path.join(dir, 'poster.jpg');

        const files = {};
        if (!postersOnly && fs.existsSync(videoPath)) files.video = videoPath;
        if (!videoOnly && fs.existsSync(posterPath)) files.poster = posterPath;

        if (!Object.keys(files).length) {
            console.log(`⚠️  ${q.questId}: нет файлов в ${q.dir}/`);
            continue;
        }

        const desc = Object.entries(files).map(([f, p]) => `${f} ${sizeMB(p)} MB`).join(', ');
        if (isDryRun) {
            console.log(`[DRY] ${q.questId}: ${desc} → PATCH /api/quest-finales/${q.finaleId}/`);
            continue;
        }

        try {
            const outcome = await uploadFinale(q, files);
            const line = `${q.questId}: ${desc} — ${describeWriteOutcome(outcome)}`;
            if (outcome.outcome === 'written') console.log(`✅ ${line}`);
            else { failed += 1; console.error(`${outcome.outcome === 'unknown' ? '⚠️ ' : '❌'} ${line}`); }
        } catch (e) {
          rethrowTerminalAuthError(e);
            failed += 1;
            console.error(`❌ ${q.questId}: ${formatTokenError(e)}`);
        }
    }

    // Незаписанный или непроверенный файл — отказ прогона, а не строка в логе.
    if (failed) { process.exitCode = 1; console.error(`\n❌ Не подтверждено записей: ${failed}`); }
    else console.log('\n✅ Done');
}

if (require.main === module) main().catch(e => { console.error('Fatal:', formatTokenError(e)); process.exit(1); });
module.exports = { patchFinale, verifyFinale, uploadFinale, main };
