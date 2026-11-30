#!/usr/bin/env node
/**
 * Фото точек статьи-подборки из её статей-источников.
 *
 * Подборка («Что посмотреть вокруг Закопане», хабы «заброшки», «вода Беларуси»)
 * своей папки кадров не имеет: её точки повторяют точки уже опубликованных
 * статей автора 1, на которые ведут ссылки `/travels/<slug>` в теле. Без этого
 * шага точки подборки остаются без фото — так вышло у 982–985 (29.11.2026),
 * а `article-acceptance-check` теперь ловит это проверкой `point-photos`.
 *
 * Для каждой точки без фото берётся ближайшая точка с фото из статей-источников
 * (только `userIds = 1`, только опубликованные) не дальше `--max-dist` метров,
 * кадр качается с metravel.by и уходит в `POST /api/upload`
 * `collection=travelImageAddress id=<pointId>` — строго по одной, с паузой
 * не меньше max(длительность запроса, 10 с) (#2306).
 *
 * Черновик подборки (публично 404) читается токеном автора — только GET, и в пробном прогоне тоже.
 *
 *   node scripts/compilation-point-photos.js --travel-id=985            # пробный прогон: план, без записи
 *   node scripts/compilation-point-photos.js --travel-id=985 --apply    # запись (токен owner1 через resolver)
 */
const { rethrowTerminalAuthError, bodyMaintenanceSession, publicRequest, TokenError, formatTokenError } = require('./lib/metravel-tool-session');
const { scanTravelLinks } = require('./lib/travelBodyLinks');
const { isBareMediaEndpointUrl } = require('../utils/travelSeoImage');
const { parseCoordPair, haversineKm } = require('../utils/questTravelLinks');

const API_BASE = 'https://metravel.by/api';
const SITE = 'https://metravel.by';
const AUTHOR_ID = 1;
const DEFAULT_MAX_DIST = 150;
const MIN_PAUSE_MS = 10_000;

// Пустое фото точки API отдаёт обрубком `/address-image/` (#1182).
const hasPhoto = (url) => !isBareMediaEndpointUrl(url);

const distanceM = (a, b) => haversineKm(a.lat, a.lng, b.lat, b.lng) * 1000;

/** Slug'и статей, на которые ссылается тело (`/travels/<slug>`), без повторов, в порядке появления. */
function sourceSlugs(html) {
    return [...new Set(scanTravelLinks(html).filter((link) => !link.partial).map((link) => link.slug))];
}

const isAuthorPublished = (travel) => !!travel
    && String(travel.userIds) === String(AUTHOR_ID)
    && travel.publish === true && travel.moderation === true;

/** Кандидаты: точки с фото из статей-источников автора. */
function photoCandidates(sources) {
    const out = [];
    for (const travel of sources) {
        if (!isAuthorPublished(travel)) continue;
        for (const point of travel.travelAddress || []) {
            const coord = parseCoordPair(point.coord);
            if (coord && hasPhoto(point.travelImageThumbUrl)) {
                out.push({ travelId: travel.id, address: point.address, coord, url: point.travelImageThumbUrl });
            }
        }
    }
    return out;
}

/** План: точке без фото — ближайший кандидат в пределах maxDist; иначе miss с причиной. */
function planPointPhotos(points, candidates, maxDist = DEFAULT_MAX_DIST) {
    return (points || []).map((point) => {
        if (hasPhoto(point.travelImageThumbUrl)) return { point, action: 'skip' };
        const coord = parseCoordPair(point.coord);
        if (!coord) return { point, action: 'miss', reason: 'нет координат' };
        let best = null;
        for (const candidate of candidates) {
            const dist = distanceM(coord, candidate.coord);
            if (!best || dist < best.dist) best = { candidate, dist };
        }
        if (!best) return { point, action: 'miss', reason: 'в статьях-источниках нет точек с фото' };
        if (best.dist > maxDist) return { point, action: 'miss', reason: `ближайший кадр в ${Math.round(best.dist)} м (${best.candidate.address})` };
        return { point, action: 'upload', source: best.candidate, dist: Math.round(best.dist) };
    });
}

// Конверсии на проде могут отдавать JPEG под именем .webp — тип по magic-байтам.
function sniff(buf) {
    if (buf[0] === 0xff && buf[1] === 0xd8) return { ext: 'jpg', mime: 'image/jpeg' };
    if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
    if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return { ext: 'png', mime: 'image/png' };
    return { ext: 'jpg', mime: 'image/jpeg' };
}

async function getJson(endpoint) {
    const response = await publicRequest(SITE, endpoint);
    if (!response.ok) throw new TokenError('response', { status: response.status });
    return response.json();
}

/**
 * Сама подборка: до «да» владельца она черновик (`compilation.md` → «Приёмка подборки»),
 * а черновик публичный API отдаёт 404. Тогда читаем её сессией автора — только GET.
 */
async function getCompilation(travelId, { fetchPublic = getJson, authorSession = () => bodyMaintenanceSession({ origin: API_BASE }) } = {}) {
    const endpoint = `${API_BASE}/travels/${travelId}/`;
    try {
        return await fetchPublic(endpoint);
    } catch (error) {
        if (!(error instanceof TokenError) || error.status !== 404) throw error;
    }
    const response = await authorSession().request(endpoint, { method: 'GET' });
    if (!response.ok) throw new TokenError('response', { status: response.status });
    return response.json();
}

async function main() {
    const args = process.argv.slice(2);
    const { isDryRun } = require('./lib/one-off-write-mode').resolveOneOffWriteMode(args, { script: __filename, valueFlags: ['travel-id', 'max-dist'] });
    const travelId = Number((args.find((a) => a.startsWith('--travel-id=')) || '').split('=')[1]);
    const maxDistArg = args.find((a) => a.startsWith('--max-dist='));
    const maxDist = maxDistArg ? Number(maxDistArg.split('=')[1]) : DEFAULT_MAX_DIST;
    if (!Number.isInteger(travelId) || travelId <= 0 || !Number.isFinite(maxDist)) {
        console.error('Нужен --travel-id=<id>; --max-dist=<метры> — число');
        process.exit(2);
    }

    const travel = await getCompilation(travelId);
    if (String(travel.userIds) !== String(AUTHOR_ID)) {
        console.error(`travel ${travelId}: автор не ${AUTHOR_ID} — гостевые статьи не трогаем`);
        process.exit(1);
    }
    const sources = [];
    for (const slug of sourceSlugs(travel.description)) {
        try { sources.push(await getJson(`${API_BASE}/travels/by-slug/${slug}/`)); }
        catch (error) { rethrowTerminalAuthError(error); console.error(`  ⚠ источник ${slug}: ${formatTokenError(error)}`); }
    }
    const plan = planPointPhotos(travel.travelAddress, photoCandidates(sources), maxDist);
    console.log(`travel ${travelId}: точек ${plan.length}, источников ${sources.length}, режим ${isDryRun ? 'пробный' : 'запись'}`);

    const session = isDryRun ? null : bodyMaintenanceSession({ origin: API_BASE });
    let ok = 0; let fail = 0;
    for (const item of plan) {
        const label = `${item.point.id} ${item.point.address}`;
        if (item.action === 'skip') { console.log(`  ⏭ уже с фото: ${label}`); continue; }
        if (item.action === 'miss') { console.error(`  ❌ ${label}: ${item.reason}`); fail++; continue; }
        const from = `${item.source.travelId}/${item.source.address} (${item.dist} м)`;
        if (isDryRun) { console.log(`  [DRY] ${label} ← ${from}`); ok++; continue; }
        const started = Date.now();
        try {
            const image = await publicRequest(SITE, item.source.url);
            if (!image.ok) throw new TokenError('response', { status: image.status });
            const buf = Buffer.from(await image.arrayBuffer());
            const { ext, mime } = sniff(buf);
            const form = new FormData();
            form.append('file', new File([buf], `point-${item.point.id}.${ext}`, { type: mime }));
            form.append('collection', 'travelImageAddress');
            form.append('id', String(item.point.id));
            const response = await session.request(`${API_BASE}/upload`, { method: 'POST', body: form });
            if (!response.ok) throw new TokenError('response', { status: response.status });
            console.log(`  ✅ ${label} ← ${from}`);
            ok++;
        } catch (error) {
            rethrowTerminalAuthError(error);
            console.error(`  ❌ ${label}: ${formatTokenError(error)}`);
            fail++;
        }
        const elapsed = Date.now() - started;
        await new Promise((resolve) => setTimeout(resolve, Math.max(elapsed, MIN_PAUSE_MS)));
    }
    console.log(`итог: ${isDryRun ? 'к заливке' : 'залито'} ${ok}, ошибок ${fail}`);
    if (fail > 0) process.exitCode = 1;
}

if (require.main === module) {
    main().catch((error) => { console.error('Fatal:', formatTokenError(error)); process.exit(1); });
}

module.exports = { hasPhoto, sourceSlugs, photoCandidates, planPointPhotos, distanceM, getCompilation };
