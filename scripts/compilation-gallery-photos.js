#!/usr/bin/env node
/**
 * Галерея статьи-подборки из галерей её статей-источников.
 *
 * Подборка («Что посмотреть вокруг Закопане», «Родники Беларуси») своей папки
 * кадров не имеет, и шаг галереи из рецепта обычной статьи ей не подходит:
 * так 982–985 и 996–998 вышли с пустой или почти пустой галереей (14.12.2026),
 * хотя у каждой статьи-источника их по 8–10. Фото — главное, что отличает наши
 * статьи от потока текста, поэтому галерея подборки собирается из кадров мест,
 * о которых она рассказывает.
 *
 * Источники — статьи автора 1 (`userIds = 1`, опубликованные), на которые
 * ведут ссылки `/travels/<slug>` в разделах мест: хвост подборки («Если
 * соберётесь», «Что рядом», «Квесты…», FAQ, «Источники») источником не считается —
 * там соседние хабы, а не места. Кадры берутся по кругу: первый кадр каждого
 * места, потом второй и так далее, чтобы каждое место было в галерее, а
 * порядок галереи совпадал с порядком мест. Кадр, который уже стоит в теле
 * или в галерее подборки (md5 или dhash ≤ 12, как в `article-acceptance-check`),
 * и кадр с людьми в подписи пропускаются; кадр без dhash (нет ffmpeg) тоже —
 * без него повторный прогон не узнал бы перекодированный бэкендом дубль.
 * Подпись — `galleryCaption`: подпись кадра в источнике, описательная — с именем
 * места впереди. Пустая подпись (у многих старых статей все кадры галереи без
 * подписей) берётся у того же кадра в самой статье-источнике: `alt` картинки тела
 * или имя точки, чьё фото совпадает по dhash (`photo-pipeline.md` → «Подпись =
 * место»). Только если пары нет — имя места из заголовка раздела: статья вроде
 * «Усадьбы Вавжецких и Плятеров, родник Лазенки и ГЭС» показывает несколько
 * объектов, и заголовок «Родник Лазёнки» под усадьбой назвал бы не то (998, 14.12.2026).
 *
 * `--recaption` переподписывает уже залитые кадры галереи, у которых подпись —
 * такая заглушка из заголовка: кадр находится в галерее источника по dhash,
 * имя берётся по той же цепочке. Подписи, поставленные руками, не трогаются.
 *
 * Цель — `--target` кадров в галерее (по умолчанию 30, не больше 40: PDF-книга
 * отказывает статье с галереей больше 50, `BOOK_EXPORT_MAX_GALLERY_IMAGES_PER_TRAVEL`).
 * Повторный прогон доливает только недостающее. Заливка по одной:
 * `POST /api/upload` `collection=gallery id=<travelId>`, затем
 * `PATCH /api/gallery/<id>/` с подписью, пауза не меньше max(длительность, 10 с) (#2306).
 *
 *   node scripts/compilation-gallery-photos.js --travel-id=985              # пробный прогон: план, без записи
 *   node scripts/compilation-gallery-photos.js --travel-id=985 --apply      # запись (токен owner1 через resolver)
 *   node scripts/compilation-gallery-photos.js --travel-id=985 --target=24  # другая цель
 *   node scripts/compilation-gallery-photos.js --travel-id=998 --recaption [--apply]  # переподписать заглушки
 */
const crypto = require('crypto');
const { rethrowTerminalAuthError, bodyMaintenanceSession, publicRequest, TokenError, formatTokenError } = require('./lib/metravel-tool-session');
const { scanTravelLinks } = require('./lib/travelBodyLinks');
const { getCompilation, isAuthorPublished, sniff } = require('./compilation-point-photos');
const {
  DHASH_MAX_DISTANCE, absoluteUrl, dhashFromGray, extractImages, findPeopleInCaption, grayThumbnailWithFfmpeg, hamming, isRawPointName, isUnnamedCaption,
  placeNameStems, stripTags,
} = require('./article-acceptance-check');

const API_BASE = 'https://metravel.by/api';
const SITE = 'https://metravel.by';
const AUTHOR_ID = 1;
const DEFAULT_TARGET = 30;
const MAX_TARGET = 40;
const MIN_PAUSE_MS = 10_000;

// Хвост подборки (`compilation.md` → «Хвост подборки»): ссылки оттуда — соседи, а не места.
// `\b` в JS кириллицу не видит — граница слова явным lookahead.
const TAIL_HEADING_RE = /^(?:если соберётесь|если соберетесь|перед выездом|что рядом|квесты по городам рядом|частые вопросы|вопросы и ответы|faq|источники)(?![\p{L}\p{N}])/iu;

// Подпись без кириллицы — имя точки из геокодера («kasa TPN», «Konfederacji
// Tatrzańskiej», «Palenica Białczańska»): визард так подписывает кадр по точке.
const CYRILLIC_RE = /\p{Script=Cyrillic}/u;

/** Тело до первого `<h2>` хвоста; без хвоста — тело целиком. */
function placesPart(html) {
  const source = String(html || '');
  const re = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;
  let match;
  while ((match = re.exec(source))) {
    if (TAIL_HEADING_RE.test(stripTags(match[1]))) return source.slice(0, match.index);
  }
  return source;
}

/** Имя места из заголовка раздела: «Каспровы Верх — 4,4 км до Кузниц» → «Каспровы Верх». */
const placeFromHeading = (heading) => stripTags(heading).split(/\s+[—–]\s+|:\s+/u)[0].trim();

/**
 * Статьи-места в порядке появления: slug и имя места — заголовок `<h2>`/`<h3>`
 * раздела, где стоит ссылка. Лид до первого заголовка ссылается на город-центр
 * («Витебск за 1 день» в 984), а не на место подборки, — его ссылки и ссылки
 * хвоста берутся, только если в разделах мест ссылок нет. Имени места у них нет:
 * заголовок хвоста («Источники», «Что рядом») — не место, подпись возьмёт
 * название статьи-источника.
 */
function placeSources(html, selfSlug) {
  const source = String(html || '');
  const tailStart = placesPart(source).length;
  const collect = (part, { withLead }) => {
    const out = new Map();
    const re = /<(h[23])\b[^>]*>([\s\S]*?)<\/\1>/gi;
    const sections = [];
    let match;
    let last = 0;
    let heading = '';
    while ((match = re.exec(part))) {
      sections.push({ heading, html: part.slice(last, match.index), inTail: last > tailStart });
      heading = match[2];
      last = match.index + match[0].length;
    }
    sections.push({ heading, html: part.slice(last), inTail: last > tailStart });
    for (const section of sections) {
      if (!withLead && !section.heading) continue;
      for (const link of scanTravelLinks(section.html)) {
        if (link.partial || link.slug === selfSlug || out.has(link.slug)) continue;
        out.set(link.slug, { slug: link.slug, place: section.inTail ? '' : placeFromHeading(section.heading) });
      }
    }
    return [...out.values()];
  };
  const places = collect(source.slice(0, tailStart), { withLead: false });
  return places.length ? places : collect(source, { withLead: true });
}

/**
 * Подпись кадра называет место (ядро скилла, правило 6). Подпись источника
 * берётся как есть, если в ней есть имя. Описательная («Олень у тропы») получает
 * имя места впереди: «Каспровы Верх: олень у тропы». Пустая, сырое имя точки или
 * подпись без кириллицы («kasa TPN», «Konfederacji Tatrzańskiej» — так визард
 * подписывает кадр по точке) заменяется именем места; нет его — названием статьи
 * до тире или двоеточия («Каспровы Верх: высота 1987 м» → «Каспровы Верх»).
 */
function galleryCaption(caption, { place = '', sourceName = '', nameStems = new Set() } = {}) {
  const value = String(caption || '').trim().replace(/\.$/u, '');
  const name = String(place || '').trim() || placeFromHeading(sourceName);
  if (!value || isRawPointName(value) || !CYRILLIC_RE.test(value)) return name;
  // «Долина пяти озер в августе» при месте «Долина пяти озер» — имя уже в подписи.
  const startsWithName = value.toLowerCase().replace(/ё/g, 'е').startsWith(name.toLowerCase().replace(/ё/g, 'е'));
  if (!name || startsWithName || !isUnnamedCaption(value, nameStems)) return value;
  return `${name}: ${value.charAt(0).toLowerCase()}${value.slice(1)}`;
}

/** Подпись источника не годится (пусто, сырое имя точки, латиница) — имя надо искать у того же кадра. */
function captionNeedsName(caption) {
  const value = String(caption || '').trim();
  return !value || isRawPointName(value) || !CYRILLIC_RE.test(value);
}

/**
 * Имя кадра из самой статьи-источника: ближайшая по dhash (≤ порога) картинка
 * тела с осмысленным `alt` или фото точки с русским именем. `index` —
 * [{ dhash, name }], `print` — отпечаток кадра галереи. Нет пары — ''.
 */
function nameFromSourceIndex(print, index) {
  if (!print || !print.dhash) return '';
  let best = null;
  for (const entry of index || []) {
    if (!entry.dhash) continue;
    const distance = hamming(entry.dhash, print.dhash);
    if (distance <= DHASH_MAX_DISTANCE && (!best || distance < best.distance)) best = { distance, name: entry.name };
  }
  return best ? best.name : '';
}

/** Годится ли подпись-кандидат из тела или точки: есть кириллица, не сырое имя, без людей, не название статьи. */
function usableName(name, sourceName) {
  const value = String(name || '').trim();
  if (!value || captionNeedsName(value) || findPeopleInCaption(value)) return false;
  return value.toLowerCase() !== String(sourceName || '').trim().toLowerCase();
}

/** Очередь кандидатов по кругу: i-й кадр каждого источника, источники — в порядке мест. */
function roundRobinCandidates(sources) {
  const lists = sources.filter(isAuthorPublished).map((travel) => {
    const nameStems = placeNameStems({
      cityName: travel.cityName,
      countryName: travel.countryName,
      points: (travel.travelAddress || []).map((p) => p && p.address),
    });
    const context = { place: travel.place, sourceName: travel.name, nameStems };
    return (travel.gallery || []).filter((g) => g && g.url).map((g) => ({
      travelId: travel.id,
      sourceName: travel.name,
      url: absoluteUrl(String(g.url), SITE),
      caption: galleryCaption(g.caption, context),
      needsName: captionNeedsName(g.caption),
      context,
    }));
  });
  const out = [];
  for (let i = 0; lists.some((list) => i < list.length); i += 1) {
    for (const list of lists) if (i < list.length) out.push(list[i]);
  }
  return out;
}

const isSameFrame = (a, b) => (a.md5 && a.md5 === b.md5)
  || (a.dhash && b.dhash && hamming(a.dhash, b.dhash) <= DHASH_MAX_DISTANCE);

/**
 * План заливки: из очереди — кадры, которых нет среди уже стоящих (тело + галерея)
 * и среди выбранных, без людей в подписи, пока галерея не дорастёт до target.
 * `fingerprint(candidate)` → { md5, dhash } или null (кадр не скачался — пропуск).
 * Кадр без dhash пропускается: бэкенд перекодирует заливку, md5 копии в галерее
 * другой, и без dhash повторный прогон залил бы тот же кадр второй раз.
 * `resolveName(candidate, print)` → имя того же кадра в источнике или '' — для
 * кандидата с непригодной подписью; найденное имя проходит `galleryCaption`.
 */
async function planGallery({ candidates, existing, existingGalleryCount, target, fingerprint, resolveName = async () => '' }) {
  const need = Math.max(0, target - existingGalleryCount);
  const taken = [...existing];
  const picked = [];
  const skipped = [];
  for (const candidate of candidates) {
    if (picked.length >= need) break;
    if (findPeopleInCaption(candidate.caption)) { skipped.push({ candidate, reason: `люди в подписи «${candidate.caption}»` }); continue; }
    const print = await fingerprint(candidate);
    if (!print) { skipped.push({ candidate, reason: 'кадр не скачался' }); continue; }
    if (!print.dhash) { skipped.push({ candidate, reason: 'нет dhash (ffmpeg не декодировал кадр)' }); continue; }
    const entry = { ...candidate, ...print };
    if (taken.some((t) => isSameFrame(t, entry))) { skipped.push({ candidate, reason: 'уже есть в теле или галерее' }); continue; }
    if (candidate.needsName) {
      const name = await resolveName(candidate, print);
      if (name) entry.caption = galleryCaption(name, candidate.context);
      // Имени у кадра нет нигде — подпись-заглушка из заголовка, её проверяют глазами.
      entry.stub = !name;
    }
    taken.push(entry);
    picked.push(entry);
  }
  return { need, picked, skipped };
}

async function download(url) {
  const response = await publicRequest(SITE, url);
  if (!response.ok) throw new TokenError('response', { status: response.status });
  return Buffer.from(await response.arrayBuffer());
}

function fingerprintBuffer(buf) {
  const gray = grayThumbnailWithFfmpeg(buf);
  return { md5: crypto.createHash('md5').update(buf).digest('hex'), dhash: gray ? dhashFromGray(gray) : null };
}

async function getJson(endpoint) {
  const response = await publicRequest(SITE, endpoint);
  if (!response.ok) throw new TokenError('response', { status: response.status });
  return response.json();
}

function parseTarget(args) {
  const arg = args.find((a) => a.startsWith('--target='));
  const value = arg ? Number(arg.split('=')[1]) : DEFAULT_TARGET;
  return Number.isInteger(value) && value > 0 && value <= MAX_TARGET ? value : null;
}

/**
 * Переподпись заглушек: кадр галереи подборки, чья подпись совпадает с подписью-
 * заглушкой своего кадра-источника (пары по dhash), получает имя из источника.
 * Подпись, поставленная руками, с заглушкой не совпадёт и останется.
 */
async function recaptionGallery({ travelId, gallery, candidates, fingerprint, resolveName, isDryRun }) {
  const stubs = candidates.filter((c) => c.needsName);
  const prints = [];
  for (const candidate of stubs) {
    const print = await fingerprint(candidate);
    if (print && print.dhash) prints.push({ candidate, print });
  }
  const session = isDryRun ? null : bodyMaintenanceSession({ origin: API_BASE });
  let changed = 0; let fail = 0;
  for (const item of gallery) {
    const current = String(item.caption || '').trim();
    let print;
    try { print = fingerprintBuffer(await download(absoluteUrl(String(item.url), SITE))); }
    catch (error) { rethrowTerminalAuthError(error); console.error(`  ⚠ ${item.id}: кадр не скачался`); continue; }
    const match = prints.find(({ print: p }) => isSameFrame(p, print));
    if (!match || (current && current !== match.candidate.caption)) continue;
    const name = await resolveName(match.candidate, match.print);
    const caption = name ? galleryCaption(name, match.candidate.context) : match.candidate.caption;
    if (caption === current) { console.log(`  ⏭ ${item.id} «${current}»: имени в источнике нет`); continue; }
    if (isDryRun) { console.log(`  [DRY] ${item.id} «${current}» → «${caption}»`); changed++; continue; }
    try {
      const response = await session.request(`${API_BASE}/gallery/${item.id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caption: caption.slice(0, 500) }),
      });
      if (!response.ok) throw new TokenError('response', { status: response.status });
      console.log(`  ✅ ${item.id} «${current}» → «${caption}»`);
      changed++;
    } catch (error) {
      rethrowTerminalAuthError(error);
      console.error(`  ❌ ${item.id}: ${formatTokenError(error)}`);
      fail++;
    }
  }
  console.log(`travel ${travelId}: ${isDryRun ? 'к переподписи' : 'переподписано'} ${changed}, ошибок ${fail}`);
  if (fail > 0) process.exitCode = 1;
}

async function main() {
  const args = process.argv.slice(2);
  const { isDryRun } = require('./lib/one-off-write-mode').resolveOneOffWriteMode(args, { script: __filename, valueFlags: ['travel-id', 'target'], booleanFlags: ['recaption'] });
  const recaption = args.includes('--recaption');
  const travelId = Number((args.find((a) => a.startsWith('--travel-id=')) || '').split('=')[1]);
  const target = parseTarget(args);
  if (!Number.isInteger(travelId) || travelId <= 0 || target === null) {
    console.error(`Нужен --travel-id=<id>; --target=<1..${MAX_TARGET}> — целое`);
    process.exit(2);
  }

  const travel = await getCompilation(travelId);
  if (String(travel.userIds) !== String(AUTHOR_ID)) {
    console.error(`travel ${travelId}: автор не ${AUTHOR_ID} — гостевые статьи не трогаем`);
    process.exit(1);
  }
  const sources = [];
  for (const { slug, place } of placeSources(travel.description, travel.slug)) {
    try { sources.push({ ...(await getJson(`${API_BASE}/travels/by-slug/${slug}/`)), place }); }
    catch (error) { rethrowTerminalAuthError(error); console.error(`  ⚠ источник ${slug}: ${formatTokenError(error)}`); }
  }

  // Уже стоящие кадры: тело подборки и её галерея — дубли с ними не льём.
  const gallery = (travel.gallery || []).filter((g) => g && g.url);
  const existing = [];
  let blind = 0;
  for (const img of [...extractImages(travel.description, SITE), ...gallery.map((g) => ({ src: absoluteUrl(String(g.url), SITE) }))]) {
    try {
      const print = fingerprintBuffer(await download(img.src));
      existing.push(print);
      if (!print.dhash) { blind++; console.error(`  ⚠ нет dhash кадра подборки ${img.src} (ffmpeg)`); }
    } catch (error) { rethrowTerminalAuthError(error); blind++; console.error(`  ⚠ не скачался кадр подборки ${img.src}: ${formatTokenError(error)}`); }
  }
  // Кадр подборки без отпечатка — дубль с ним не поймать; запись в такой слепоте задвоила бы галерею.
  if (blind > 0 && !isDryRun) {
    console.error(`travel ${travelId}: ${blind} кадр(а/ов) подборки без отпечатка — запись отменена, повторить прогон`);
    process.exit(1);
  }

  const buffers = new Map();
  const fingerprint = async (candidate) => {
    try {
      const buf = await download(candidate.url);
      buffers.set(candidate.url, buf);
      return fingerprintBuffer(buf);
    } catch (error) { rethrowTerminalAuthError(error); return null; }
  };
  // Индекс имён источника строится лениво: только для статьи, у кадра которой подпись не годится.
  const indexes = new Map();
  const sourceIndex = async (travelId) => {
    if (indexes.has(travelId)) return indexes.get(travelId);
    const source = sources.find((s) => s.id === travelId);
    const entries = [
      ...extractImages(source.description, SITE).map((img) => ({ src: img.src, name: img.alt })),
      ...(source.travelAddress || []).filter((p) => p.travelImageThumbUrl).map((p) => ({ src: absoluteUrl(String(p.travelImageThumbUrl), SITE), name: p.address })),
    ].filter((e) => usableName(e.name, source.name));
    const index = [];
    for (const entry of entries) {
      try { index.push({ dhash: fingerprintBuffer(await download(entry.src)).dhash, name: String(entry.name).trim() }); }
      catch (error) { rethrowTerminalAuthError(error); }
    }
    indexes.set(travelId, index);
    return index;
  };
  const resolveName = async (candidate, print) => nameFromSourceIndex(print, await sourceIndex(candidate.travelId));
  const candidates = roundRobinCandidates(sources);
  if (recaption) {
    await recaptionGallery({ travelId, gallery, candidates, fingerprint, resolveName, isDryRun });
    return;
  }
  const plan = await planGallery({ candidates, existing, existingGalleryCount: gallery.length, target, fingerprint, resolveName });
  console.log(`travel ${travelId}: галерея ${gallery.length} → цель ${target}, источников ${sources.filter(isAuthorPublished).length}/${sources.length}, `
    + `кандидатов ${candidates.length}, к заливке ${plan.picked.length}, режим ${isDryRun ? 'пробный' : 'запись'}`);
  for (const { candidate, reason } of plan.skipped) console.log(`  ⏭ ${candidate.travelId} «${candidate.caption}»: ${reason}`);
  if (plan.need > 0 && plan.picked.length < plan.need) {
    console.error(`  ⚠ кадров в источниках не хватает: нужно ${plan.need}, нашлось ${plan.picked.length}`);
  }

  const session = isDryRun ? null : bodyMaintenanceSession({ origin: API_BASE });
  let ok = 0; let fail = 0;
  const stubs = [];
  for (const item of plan.picked) {
    const label = `«${item.caption}»${item.stub ? ' ⚠ заглушка' : ''} ← ${item.travelId} ${item.sourceName}`;
    if (isDryRun) { console.log(`  [DRY] ${label}`); ok++; continue; }
    const started = Date.now();
    let id = null;
    try {
      const buf = buffers.get(item.url) || await download(item.url);
      const { ext, mime } = sniff(buf);
      const form = new FormData();
      form.append('file', new File([buf], `gallery-${item.travelId}.${ext}`, { type: mime }));
      form.append('collection', 'gallery');
      form.append('id', String(travelId));
      const uploaded = await session.request(`${API_BASE}/upload`, { method: 'POST', body: form });
      if (!uploaded.ok) throw new TokenError('response', { status: uploaded.status });
      ({ id } = await uploaded.json());
      if (!id) throw new TokenError('response', { status: uploaded.status });
      const captioned = await session.request(`${API_BASE}/gallery/${id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caption: item.caption.slice(0, 500) }),
      });
      if (!captioned.ok) throw new TokenError('response', { status: captioned.status });
      console.log(`  ✅ ${id} ${label}`);
      if (item.stub) stubs.push(id);
      ok++;
    } catch (error) {
      rethrowTerminalAuthError(error);
      // Кадр залит, а подпись нет: id нужен, чтобы дописать её `PATCH /api/gallery/<id>/`.
      console.error(`  ❌ ${id ? `${id} без подписи ` : ''}${label}: ${formatTokenError(error)}`);
      fail++;
    }
    const elapsed = Date.now() - started;
    await new Promise((resolve) => setTimeout(resolve, Math.max(elapsed, MIN_PAUSE_MS)));
  }
  console.log(`итог: ${isDryRun ? 'к заливке' : 'залито'} ${ok}, ошибок ${fail}`);
  const stubCount = isDryRun ? plan.picked.filter((item) => item.stub).length : stubs.length;
  if (stubCount > 0) {
    console.log(`  ⚠ подписей-заглушек из заголовка: ${stubCount}${stubs.length ? ` (${stubs.join(', ')})` : ''} — открыть кадры глазами `
      + 'и назвать объект по точкам статьи-источника (`compilation.md` → «Галерея подборки»)');
  }
  if (fail > 0) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => { console.error('Fatal:', formatTokenError(error)); process.exit(1); });
}

module.exports = { captionNeedsName, galleryCaption, nameFromSourceIndex, usableName, placeFromHeading, placesPart, placeSources, roundRobinCandidates, planGallery, isSameFrame, DEFAULT_TARGET, MAX_TARGET };
