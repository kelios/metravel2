#!/usr/bin/env node
/**
 * Приёмка одной статьи автора 1 одной командой — то, что раньше было ручным
 * чек-листом шага 8 скилла `metravel-travel-article` и самопроверкой
 * `travel-writer`. Скрипт только ЧИТАЕТ прод-API (без записи) и по каждому
 * правилу печатает ✓/✗ с конкретикой. Токен не нужен, кроме черновика: его
 * деталь публично отдаёт 404 и читается сессией автора (только GET).
 *
 * Что проверяется:
 *   - картинки тела: HTTP 200, только `travel-description-image` (address-image
 *     умирает вместе с точкой), непустой alt, не «Изображение» и не название
 *     статьи; дубли кадров по md5 и по перцептивному dhash (перекодированная
 *     копия того же снимка md5 не ловит, #1980); галерея — подписи и дубли;
 *   - люди в подписях: alt и `gallery[].caption` с точки зрения места
 *     (правило владельца 20.09.2026), шаблон с кириллическими границами слов;
 *   - подпись называет место: «Замок в Бендзине», а не «замок на скале»
 *     (правило владельца 09.12.2026), признаки имени — `isUnnamedCaption`;
 *   - структура: «Что рядом» ровно один, «Квесты по городам рядом» ровно один,
 *     каждая ссылка квеста — пара (city_id, quest_id) из `/api/quests/`;
 *   - комментарий редакции: ровно один верхнеуровневый от user 120;
 *   - `created_at`, если задан: корректная дата не в будущем; старые year/month независимы;
 *   - имена точек: без улиц/номеров/кодов в качестве имени и без дублей;
 *   - фото точек: у каждой точки свой кадр (подборки 982–985 вышли с пустыми
 *     точками, #3528; заливка — `scripts/compilation-point-photos.js`);
 *   - галерея не пустая: 982–985 и 996–998 вышли без галереи (14.12.2026);
 *     меньше GALLERY_MIN кадров — предупреждение; у подборки галерею собирает
 *     `scripts/compilation-gallery-photos.js` из галерей статей-источников;
 *   - якоря ссылок на статьи: название, а не «здесь»/«нашей статье» (#3528);
 *   - ссылки #fragment в теле имеют реальную цель id (включая авто-id из safe_html, #4448);
 *   - тексты: запрещённые по Беларуси источники (`scan-content-sources`),
 *     `sid=`/`checkin=` в ссылках (`aid=`/`label=` — партнёрка, норма),
 *     `[уточнить]`, `__draft_placeholder__`, U+FFFD, `utm_source=chatgpt.com`,
 *     Instagram-iframe (бэкенд его режет — в теле только ссылка на reel/пост).
 *
 * Корпусный 404-прогон по ВСЕМ статьям — `npm run test:media:body`; здесь одна
 * статья целиком, включая то, что корпусный прогон не видит.
 *
 * Usage:
 *   node scripts/article-acceptance-check.js --id 791 [--url https://metravel.by]
 *     [--json] [--no-images]
 * Код возврата 1 при любом ✗, 2 — ошибка запуска/чтения API.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseDocument, DomUtils } = require('htmlparser2');
const { loadPatterns, scanText } = require('./scan-content-sources');
const { isBareMediaEndpointUrl } = require('../utils/travelSeoImage');
const { readTravelDetail } = require('./lib/travel-detail-read');

const RICH_TEXT_FIELDS = ['description', 'plus', 'minus', 'recommendation'];
const AUTHOR_USER_ID = 1;
const EDITOR_USER_ID = 120;
const USER_AGENT = 'MeTravelArticleAcceptance/1.0';
const IMAGE_CONCURRENCY = 3;
// Один зависший ответ прода не должен вешать приёмку целиком.
const REQUEST_TIMEOUT_MS = 30000;
// dhash 16×16 = 256 бит; ≤12 — та же картинка после перекодирования (замер #1980:
// 0 у копий, у разных кадров одного места — десятки).
const DHASH_MAX_DISTANCE = 12;
// Фото — главное в наших статьях (решение владельца 14.12.2026): пустая галерея —
// ✗, меньше десяти кадров — предупреждение (обычная статья льёт 10 из папки).
const GALLERY_MIN = 10;

// Один шаблон «людей в подписи» на скилл и проверку. `\b` в JS кириллицу не
// видит, поэтому границы слова — явные lookaround по кириллице.
const PEOPLE_IN_CAPTION_RE = /(?<![А-Яа-яЁё])(Юля|Юли|муж|мы|нас|селфи|человек|идём|едем|велосипедист)(?![А-Яа-яЁё])/iu;

// Имя точки из геокодера: «964», «S7», «DK79», «Krakowska 149», «ul. Długa 5».
const RAW_POINT_NAME_RES = [
  /^\d+[a-zа-я]?$/iu,
  /^[A-Z]{1,3}\s?-?\d{1,4}$/u,
  /^(?:ul\.|ulica|al\.|aleja|улица|ул\.|пр\.)\s/iu,
  /^[\p{L}.'-]+(?:\s[\p{L}.'-]+)*\s\d+[a-zа-я]?(?:\/\d+)?$/iu,
];

function decodeEntities(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stripTags(html) {
  return decodeEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  if (!m) return null;
  return decodeEntities(m[2] != null ? m[2] : m[3]);
}

function absoluteUrl(src, origin) {
  if (!src) return null;
  if (src.startsWith('//')) return `https:${src}`;
  if (src.startsWith('/')) return `${origin}${src}`;
  if (src.startsWith('http://')) return `https://${src.slice(7)}`;
  return src;
}

function extractImages(html, origin) {
  const out = [];
  const re = /<img\b[^>]*>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    out.push({ src: absoluteUrl(attr(m[0], 'src'), origin), alt: (attr(m[0], 'alt') || '').trim() });
  }
  return out;
}

function extractLinks(html) {
  const out = [];
  const re = /<a\b[^>]*>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const href = attr(m[0], 'href');
    if (href) out.push(href);
  }
  return out;
}

function headingTexts(html) {
  const out = [];
  const re = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) out.push(stripTags(m[2]));
  return out;
}

// Жанр 2d (`metravel-travel-article` → правило 3): заголовки — места и эпизоды
// дня, вся практика — один «Если соберётесь». Разделы путеводителя, маркеры
// генерации, `<h1>` в теле и эмодзи в заголовке — дефект. Вопросы FAQ (с «?»)
// на разделы не проверяются: «Как добраться до …?» — нормальный вопрос; эмодзи
// дефект и в них.
const GUIDE_HEADINGS = ['вступление', 'что увидели', 'как прошло', 'итог', 'итоги', 'точки', 'описание',
  'наши впечатления', 'сложность маршрута', 'история', 'легенды и факты', 'маршрут в цифрах',
  // Сводки в начале статьи нет (решение владельца 28.11.2026): практика — только «Если соберётесь».
  'коротко', 'кратко', 'в двух словах', 'коротко о главном'];
const GUIDE_HEADING_PREFIXES = ['практическая информация', 'как добраться', 'что взять', 'что посмотреть',
  'как перемещаться', 'когда лучше ехать', 'когда ехать', 'где поесть', 'где остановиться', 'где жить',
  'главные музеи', 'какие музеи'];
// Keycap-эмодзи («1️⃣») — цифра + U+20E3, в Extended_Pictographic не входит.
const PICTOGRAPH_RE = /[\p{Extended_Pictographic}\u20E3]/u;

function checkGenreHeadings(html) {
  const body = String(html || '');
  const problems = [];
  const h1 = (body.match(/<h1\b/gi) || []).length;
  if (h1) problems.push(`<h1> в теле: ${h1}`);
  let practice = 0;
  let reference = 0;
  for (const text of headingTexts(body)) {
    if (PICTOGRAPH_RE.test(text)) problems.push(`эмодзи в заголовке «${text}»`);
    if (text.endsWith('?')) continue;
    const norm = text.replace(/[\p{Extended_Pictographic}\uFE0F\u20E3\u200D]/gu, '').replace(/^[\d.)\s]+/u, '')
      .replace(/[:.!…\s]+$/u, '').toLowerCase().replace(/ё/g, 'е');
    if (GUIDE_HEADINGS.includes(norm) || GUIDE_HEADING_PREFIXES.some((p) => norm.startsWith(p))) {
      problems.push(`раздел путеводителя «${text}»`);
    }
    if (norm.startsWith('если соберетесь')) practice += 1;
    if (norm.startsWith('что еще посмотреть')) reference += 1;
  }
  if (practice > 1) problems.push(`«Если соберётесь» заголовком: ${practice}`);
  // Справка о местах, где автора не было, — один блок в хвосте (решение владельца 08.11.2026).
  if (reference > 1) problems.push(`«Что ещё посмотреть» заголовком: ${reference}`);
  return problems;
}

// Структура тела: пустой заголовок (`<h2></h2>`, `<h2>&nbsp;</h2>`) — след
// визарда, а FAQ вставлен дважды (абзацами и `<details>`, 597/761/965–968) — след
// повторного прогона дописывания. Ни то, ни другое не видно в API-эхе правки.
function normQuestion(text) {
  return stripTags(text).toLowerCase().replace(/ё/g, 'е').replace(/[\s\u00A0]+/g, ' ').replace(/[?.!…:\s]+$/u, '').trim();
}

// Вопрос FAQ — текст, который кончается «?»: `<summary>` (служебный «Показать
// маршрут» — не вопрос), `<p><strong>…?</strong>` (тег внутри и «?» сразу за
// `</strong>` тоже) и заголовок-вопрос h2–h4.
const FAQ_QUESTION_RES = [
  /<summary\b[^>]*>([\s\S]*?)<\/summary>/gi,
  /<p\b[^>]*>\s*<(?:strong|b)\b[^>]*>([\s\S]{4,300}?)<\/(?:strong|b)>\s*(\?)?/gi,
  /<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi,
];
const FAQ_HEADING_RE = /^(частые вопросы|часто задаваемые вопросы|вопросы и ответы|faq)/iu;

function faqQuestions(body) {
  const out = [];
  FAQ_QUESTION_RES.forEach((re, kind) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(body)) !== null) {
      const raw = kind === 2 ? m[2] : m[1];
      const text = stripTags(raw) + (kind === 1 && m[2] ? '?' : '');
      if (/\?\s*$/u.test(text)) out.push(normQuestion(text));
    }
  });
  return out.filter(Boolean);
}

function checkBodyStructure(html) {
  const body = String(html || '');
  const problems = [];
  const empty = (body.match(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi) || [])
    // Заголовок с одной картинкой (`<h2><img …></h2>`, 319, 537) не пустой: это фото
    // в обёртке визарда, удалять его вместе с заголовком нельзя.
    .filter((h) => !/<img\b/i.test(h) && !stripTags(h).replace(/\u00A0/g, '').trim()).length;
  if (empty) problems.push(`пустых заголовков: ${empty}`);
  const faqHeadings = headingTexts(body).filter((t) => FAQ_HEADING_RE.test(t)).length;
  if (faqHeadings > 1) problems.push(`блоков «Частые вопросы»: ${faqHeadings}`);
  const counts = new Map();
  for (const q of faqQuestions(body)) counts.set(q, (counts.get(q) || 0) + 1);
  const repeated = [...counts].filter(([, n]) => n > 1);
  if (repeated.length) {
    problems.push(`вопросы FAQ повторяются: ${repeated.slice(0, 3).map(([q, n]) => `«${q}» ×${n}`).join(', ')}`
      + (repeated.length > 3 ? ` и ещё ${repeated.length - 3}` : ''));
  }
  return problems;
}

function findPeopleInCaption(text) {
  const m = String(text || '').match(PEOPLE_IN_CAPTION_RE);
  return m ? m[1] : null;
}

// Подпись называет место (решение владельца 09.12.2026: «замок Бендзин», а не
// «замок на скале»). Имя видно по любому признаку: латиница (польское имя),
// кавычки, номер, слово с заглавной не в начале, имя-прилагательное первым
// словом («Мирский замок», «Брестская крепость») или первое слово — город,
// страна или имя точки этой статьи («Краков на велосипеде»).
const CYRILLIC_WORD_RE = /[А-Яа-яЁёІіЎў]+(?:-[А-Яа-яЁёІіЎў]+)*/gu;
const CAPITALIZED_RE = /^[А-ЯЁІЎ]/u;
const NAME_MARK_RE = /[A-Za-zĄąĆćĘęŁłŃńÓóŚśŹźŻż]|[«»"„“]|\d|№/u;
const PROPER_ADJECTIVE_RE = /(?:ск|цк)(?:ий|ая|ое|ие|ого|ой|ую|их)$/u;
// Нарицательные прилагательные на -ский: «Готический костёл», «Городская площадь» — не имя.
const COMMON_ADJECTIVE_RE = /ческ|^(?:городск|морск|сельск|деревенск)/u;
// Части составного имени: «Польша, Чехия», «Ошмяны - Боруны», «Подзамче: парковка у…».
const NAME_PART_SPLIT_RE = /[,;:/()«»]|\s[-–—]\s/u;
const stem = (word) => word.toLowerCase().slice(0, 5);

function placeNameStems({ cityName, countryName, points = [] } = {}) {
  const stems = new Set();
  // `cityName` на проде часто — имя первой точки («Замок Мальборк», «Мёртвое озеро»),
  // поэтому город, страна и точки разбираются одинаково: однословная часть — имя
  // целиком, в многословной первое слово нарицательное («Замок Тенчин») и в основу
  // идут только остальные слова с заглавной.
  for (const name of [cityName, countryName, ...points]) {
    for (const part of String(name || '').split(NAME_PART_SPLIT_RE)) {
      const words = part.match(CYRILLIC_WORD_RE) || [];
      // «Мирский Замок», «Вавельский замок»: имя — само прилагательное (его основа
      // совпадает с «Вавель», «Мир…»), второе слово нарицательное.
      const firstLower = String(words[0]).toLowerCase();
      const adjectiveName = PROPER_ADJECTIVE_RE.test(firstLower) && !COMMON_ADJECTIVE_RE.test(firstLower);
      const tail = adjectiveName ? [words[0]] : words.slice(1);
      for (const word of words.length > 1 ? tail : words) {
        if (word.length >= 4 && CAPITALIZED_RE.test(word)) stems.add(stem(word));
      }
    }
  }
  return stems;
}

function isUnnamedCaption(text, nameStems = new Set()) {
  const value = String(text || '').trim();
  if (!value || NAME_MARK_RE.test(value)) return false;
  const words = [...value.matchAll(CYRILLIC_WORD_RE)];
  if (!words.length) return false;
  // Заглавная после конца предложения («Замок на скале. Вид снизу») — не имя; после
  // сокращения («оз. Нарочь», «костёл св. Анны», «д. Кезики») — имя.
  const sentenceStart = (index) => /(?:[А-Яа-яЁёІіЎў]{4,}\.|[!?…])\s*$/u.test(value.slice(0, index));
  const named = words.slice(1).some((m) => CAPITALIZED_RE.test(m[0]) && !sentenceStart(m.index));
  if (named) return false;
  const first = words[0][0];
  const lower = first.toLowerCase();
  if (CAPITALIZED_RE.test(first) && PROPER_ADJECTIVE_RE.test(lower) && !COMMON_ADJECTIVE_RE.test(lower)) return false;
  return !(first.length >= 4 && nameStems.has(stem(first)));
}

function isRawPointName(name) {
  const value = String(name || '').trim();
  if (!value) return true;
  return RAW_POINT_NAME_RES.some((re) => re.test(value));
}

function checkPointNames(points) {
  const problems = [];
  const seen = new Map();
  for (const p of points || []) {
    const name = String(p.address || '').trim();
    if (isRawPointName(name)) problems.push(`точка ${p.id}: «${name}» — адрес/код вместо имени места`);
    const key = name.toLowerCase();
    if (key) seen.set(key, (seen.get(key) || 0) + 1);
  }
  for (const [name, count] of seen) if (count > 1) problems.push(`«${name}» ×${count} — дубль имени точки`);
  return problems;
}

// Пустое фото точки API отдаёт обрубком `/address-image/` — он truthy (#1182, #3528).
function checkPointPhotos(points) {
  return (points || [])
    .filter((p) => isBareMediaEndpointUrl(p.travelImageThumbUrl))
    .map((p) => `точка ${p.id} «${String(p.address || '').trim()}»: нет фото`);
}

function checkGalleryFilled(galleryCount) {
  if (galleryCount === 0) {
    return { problems: ['галерея пустая: у подборки — `node scripts/compilation-gallery-photos.js --travel-id=<id> --apply`, у статьи — кадры из папки поездки'], warnings: [] };
  }
  return { problems: [], warnings: galleryCount < GALLERY_MIN ? [`в галерее ${galleryCount} кадр(а/ов) — меньше ${GALLERY_MIN}; долить из источников или архива`] : [] };
}

// Якорь ссылки на статью — её название или суть, а не указатель «куда-то»:
// в 985 пять ссылок были «здесь», «в отдельной статье», «нашей статье» (#3528).
// Ссылка-картинка без текста якорем не считается.
const VAGUE_ANCHOR_WORDS = new Set(['здесь', 'тут', 'сюда', 'там', 'ссылка', 'по ссылке', 'подробнее', 'читать',
  'читать далее', 'читать дальше', 'далее', 'смотрите', 'смотри', 'жми', 'клик', 'тыц']);
const VAGUE_ANCHOR_RE = /^(?:(?:в|во|о|об|про|по)\s+)?(?:(?:этой|этом|эту|эта|этот|этого|отдельной|отдельном|отдельную|нашей|нашем|нашу|наша|наш|нашего|той|том|ту|другой|другом|соседней|соседнем)\s+)?(?:статье|статья|статью|статьи|рассказе|рассказ|рассказа|материале|материал|посте|пост|заметке|заметка)$/iu;

function isVagueAnchor(text) {
  const value = String(text || '').replace(/[«»"'„“”.,:;!?()…—–-]+/gu, ' ').replace(/\s+/gu, ' ').trim().toLowerCase();
  if (!value) return false;
  return VAGUE_ANCHOR_WORDS.has(value) || VAGUE_ANCHOR_RE.test(value);
}

function checkLinkAnchors(html) {
  const problems = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const href = attr(`<a ${m[1]}>`, 'href') || '';
    if (!/^(?:https?:\/\/(?:www\.)?metravel\.by)?\/(?:travels|quests)\//i.test(href)) continue;
    const text = stripTags(m[2]);
    if (isVagueAnchor(text)) problems.push(`«${text}» → ${href}: якорь не называет статью`);
  }
  return problems;
}

// #4448: проверяем тот же источник, который читатель действительно получает:
// canonical rich_text.description.safe_html уже содержит серверные авто-id,
// нормализованные авторские id, суффиксы дублей и переписанные href. Изобретать
// второй алгоритм slugify по исходному description здесь нельзя. Только при
// отсутствии canonical HTML работает legacy-правило нумерованных заголовков
// (см. injectAutoHeadingAnchors в articleBodyStructure.ts).
function checkInPageAnchors(description, richTextDescription) {
  const canonical = richTextDescription?.safe_html;
  const hasCanonical = typeof canonical === 'string' && Boolean(canonical.trim());
  const source = hasCanonical ? canonical : String(description || '');
  const links = [];
  const targets = new Set();
  const numberedHeadings = [];
  const skip = new Set(['script', 'style', 'iframe', 'object', 'embed', 'applet', 'base', 'link', 'meta',
    'textarea', 'title', 'xmp', 'noembed', 'noframes', 'noscript', 'plaintext', 'svg', 'math', 'template',
    'frameset', 'frame', 'portal']);
  const visit = (nodes) => {
    for (const node of nodes) {
      if (!node.name || skip.has(node.name)) continue;
      const attrs = node.attribs || {};
      if (attrs.id) targets.add(attrs.id);
      if (node.name === 'a' && attrs.href?.trim().startsWith('#') && attrs.href.trim().length > 1) {
        links.push(attrs.href.trim());
      }
      if (!attrs.id && /^h[1-3]$/.test(node.name)) {
        const match = DomUtils.textContent(node).trim().match(/^(\d{1,3})[.)]\s+/);
        if (match) numberedHeadings.push(match[1]);
      }
      if (node.children) visit(node.children);
    }
  };
  visit(parseDocument(source).children);

  // Правило структурирования применяется и к canonical HTML, но реальные
  // canonical-заголовки уже имеют id; добавляем только отсутствующие.
  const orderedIds = [...new Set(links.map((href) => href.match(/^#([^"'#?]+)$/)?.[1]?.trim()).filter(Boolean))];
  for (const ordinal of numberedHeadings) targets.add(orderedIds[Number(ordinal) - 1] || `part${ordinal}`);
  return [...new Set(links)].flatMap((href) => {
    let id;
    try { id = decodeURIComponent(href.slice(1)); } catch { return [`${href}: некорректный escape в якоре`]; }
    return targets.has(id) ? [] : [`${href}: в теле нет цели id="${id}"`];
  });
}

// Старый created_at — время создания записи; точная дата поездки стала
// доступна позже (#1995). year/month независимы, источник точности API не отдаёт.
function checkCreatedAt(detail, { now = Date.now() } = {}) {
  if (detail.created_at == null || detail.created_at === '') return [];
  const date = String(detail.created_at);
  const timestamp = Date.parse(date);
  const iso = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2}))?$/;
  const day = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  if (!iso.test(date) || Number(date.slice(0, 4)) < 1 || !Number.isFinite(timestamp)
    || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date.slice(0, 10)) {
    return ['created_at содержит некорректную дату'];
  }
  if (timestamp > Number(now)) return [`created_at ${date} — дата в будущем`];
  return [];
}

function findPrivateParams(links) {
  return links.filter((href) => /[?&](sid|checkin|checkout)=/i.test(href));
}

function textMarkers(fields) {
  const problems = [];
  for (const [name, value] of Object.entries(fields)) {
    const text = String(value || '');
    const checks = [
      [/\[уточнить\]/giu, '[уточнить]'],
      [/__draft_placeholder__/g, '__draft_placeholder__'],
      [/�/g, 'U+FFFD'],
      [/utm_source=chatgpt\.com/gi, 'utm_source=chatgpt.com'],
      [/<iframe[^>]+instagram\.com/gi, 'Instagram-iframe (в теле — только <p><a href=".../reel/<id>/">)'],
    ];
    for (const [re, label] of checks) {
      const count = (text.match(re) || []).length;
      if (count) problems.push(`${name}: ${label} ×${count}`);
    }
  }
  return problems;
}

function questLinks(html) {
  return extractLinks(html)
    .map((href) => href.replace(/^https?:\/\/(?:www\.)?metravel\.by/i, ''))
    .map((href) => href.match(/^\/quests\/([^/?#]+)\/([^/?#]+)/))
    .filter(Boolean)
    .map((m) => ({ city: decodeURIComponent(m[1]), quest: decodeURIComponent(m[2]), path: m[0] }));
}

function checkQuestLinks(links, quests) {
  const problems = [];
  const warnings = [];
  for (const link of links) {
    const quest = quests.find((q) => String(q.quest_id) === link.quest);
    if (!quest) {
      problems.push(`${link.path}: quest_id «${link.quest}» нет в /api/quests/`);
      continue;
    }
    if (String(quest.city_id) === link.city) continue;
    const aliases = [quest.city_alias, ...(quest.city_legacy_ids || [])].map(String);
    if (aliases.includes(link.city)) warnings.push(`${link.path}: не канонический путь, нужен /quests/${quest.city_id}/${quest.quest_id}`);
    else problems.push(`${link.path}: город «${link.city}» не совпадает с city_id ${quest.city_id}`);
  }
  return { problems, warnings };
}

function hamming(a, b) {
  let distance = 0;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) distance += 1;
  return distance;
}

// 17×16 grayscale → 256 бит: каждый пиксель сравнивается с правым соседом.
function dhashFromGray(gray, width = 17, height = 16) {
  if (!gray || gray.length < width * height) return null;
  const bits = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width - 1; x += 1) bits.push(gray[y * width + x] > gray[y * width + x + 1] ? 1 : 0);
  }
  return bits;
}

// Перцептивный хэш через локальный ffmpeg: он декодирует webp/jpeg/png
// одинаково, а зависимостей с нативным кодом в проекте нет. Вход — временный
// файл, не stdin: webp из pipe ffmpeg пробует бесконечно и вешает приёмку.
function grayThumbnailWithFfmpeg(buffer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'article-acceptance-'));
  const file = path.join(dir, 'frame');
  try {
    fs.writeFileSync(file, buffer);
    const result = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', file, '-vf', 'scale=17:16,format=gray', '-f', 'rawvideo', 'pipe:1'], {
      maxBuffer: 1024 * 1024,
      timeout: 15000,
    });
    if (result.error || result.status !== 0) return null;
    return result.stdout;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function findDuplicates(entries) {
  const pairs = [];
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i];
      const b = entries[j];
      if (a.md5 && a.md5 === b.md5) pairs.push({ a, b, kind: 'md5' });
      else if (a.dhash && b.dhash && hamming(a.dhash, b.dhash) <= DHASH_MAX_DISTANCE) {
        pairs.push({ a, b, kind: `dhash ${hamming(a.dhash, b.dhash)}` });
      }
    }
  }
  return pairs;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

async function fetchJson(fetchImpl, url) {
  const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

/**
 * Деталь статьи. Черновик (подборка до «да» владельца, `compilation.md` → «Приёмка подборки»)
 * публично отдаёт 404 — тогда та же деталь читается сессией автора, только GET.
 */
const defaultAuthorSession = (origin) => require('./lib/metravel-tool-session').bodyMaintenanceSession({ origin: `${origin}/api` });

async function fetchTravelDetail(fetchImpl, origin, id, authorSession = defaultAuthorSession) {
  return readTravelDetail({
    url: `${origin}/api/travels/${id}/`,
    fetchPublic: (url) => fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    authorSession: authorSession && (() => authorSession(origin)),
    makeError: (status, { url, viaAuthor }) => new Error(`${url}: HTTP ${status}${viaAuthor ? ' (сессия автора)' : ''}`),
  });
}

async function fetchAllQuests(fetchImpl, origin) {
  const quests = [];
  let url = `${origin}/api/quests/?perPage=200`;
  for (let page = 0; url && page < 20; page += 1) {
    const data = await fetchJson(fetchImpl, url);
    quests.push(...(Array.isArray(data) ? data : data.results || []));
    url = Array.isArray(data) ? null : data.next;
  }
  return quests;
}

async function probeImage(fetchImpl, url, grayThumbnail) {
  try {
    const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) return { url, status: response.status };
    const buffer = Buffer.from(await response.arrayBuffer());
    const gray = grayThumbnail ? grayThumbnail(buffer) : null;
    return {
      url,
      status: response.status,
      md5: crypto.createHash('md5').update(buffer).digest('hex'),
      dhash: gray ? dhashFromGray(gray) : null,
    };
  } catch (error) {
    return { url, status: 0, error: error.message };
  }
}

function check(id, title, problems, warnings = []) {
  return { id, title, ok: problems.length === 0, problems, warnings };
}

async function runChecks({ id, origin = 'https://metravel.by', fetchImpl = fetch, images = true, grayThumbnail = grayThumbnailWithFfmpeg, authorSession = defaultAuthorSession } = {}) {
  const detail = await fetchTravelDetail(fetchImpl, origin, id, authorSession);
  const [tree, quests] = await Promise.all([
    fetchJson(fetchImpl, `${origin}/api/travel-comments/tree/?travel_id=${id}`),
    fetchAllQuests(fetchImpl, origin),
  ]);
  const fields = Object.fromEntries(RICH_TEXT_FIELDS.map((f) => [f, detail[f] || '']));
  const body = RICH_TEXT_FIELDS.map((f) => fields[f]).join('\n');
  const name = String(detail.name || '');
  const bodyImages = extractImages(body, origin);
  const gallery = (detail.gallery || []).filter((g) => g && g.url).map((g) => ({ ...g, url: absoluteUrl(g.url, origin) }));
  const results = [];

  const authorIds = String(detail.userIds ?? detail.user?.id ?? '').split(',').map((v) => Number(v.trim()));
  results.push(check('author', 'статья автора 1', authorIds.includes(AUTHOR_USER_ID) ? [] : [`userIds=${detail.userIds} — гостевую статью не правим`]));

  const altProblems = [];
  const familyProblems = [];
  const familyWarnings = [];
  for (const img of bodyImages) {
    const where = img.src || '<без src>';
    if (!img.alt) altProblems.push(`${where}: пустой alt`);
    else if (/^изображение$/iu.test(img.alt) || img.alt.toLowerCase() === name.trim().toLowerCase()) altProblems.push(`${where}: alt «${img.alt}» не описывает кадр`);
    if (!img.src || !/^https:\/\/metravel\.by\//i.test(img.src)) familyProblems.push(`${where}: не своё фото metravel.by`);
    else if (/\/address-image\//i.test(img.src)) familyProblems.push(`${where}: address-image в теле умирает с точкой — перезалить в collection=description`);
    else if (!/\/travel-description-image\//i.test(img.src)) familyWarnings.push(`${where}: не travel-description-image`);
  }
  results.push(check('img-alt', 'alt у каждой картинки тела', altProblems));
  results.push(check('img-family', 'в теле только свои travel-description-image', familyProblems, familyWarnings));

  const captionProblems = [];
  for (const img of bodyImages) {
    const hit = findPeopleInCaption(img.alt);
    if (hit) captionProblems.push(`alt «${img.alt}»: «${hit}»`);
  }
  for (const g of gallery) {
    const hit = findPeopleInCaption(g.caption);
    if (hit) captionProblems.push(`галерея ${g.id} «${g.caption}»: «${hit}»`);
  }
  results.push(check('captions-place', 'подписи с точки зрения места, не людей', captionProblems));
  const nameStems = placeNameStems({
    cityName: detail.cityName,
    countryName: detail.countryName,
    points: (detail.travelAddress || []).map((p) => p && p.address),
  });
  const unnamed = [
    ...bodyImages.filter((img) => isUnnamedCaption(img.alt, nameStems)).map((img) => `alt «${img.alt}»`),
    ...gallery.filter((g) => isUnnamedCaption(g.caption, nameStems)).map((g) => `галерея ${g.id} «${g.caption}»`),
  ];
  results.push(check('captions-named', 'подпись называет место, а не описывает кадр', unnamed));
  const galleryFilled = checkGalleryFilled(gallery.length);
  results.push(check('gallery-filled', 'галерея не пустая', galleryFilled.problems, galleryFilled.warnings));
  results.push(check('gallery-captions', 'подписи галереи проставлены',
    gallery.filter((g) => !String(g.caption || '').trim()).map((g) => `галерея ${g.id}: пустая подпись`)));

  if (images) {
    const bodyTargets = bodyImages.filter((img) => img.src && /^https:\/\//i.test(img.src));
    const probed = await mapLimit([...bodyTargets.map((img) => img.src), ...gallery.map((g) => g.url)], IMAGE_CONCURRENCY,
      (url) => probeImage(fetchImpl, url, grayThumbnail));
    const bodyProbes = probed.slice(0, bodyTargets.length).map((p, i) => ({ ...p, where: `тело #${i + 1}` }));
    const galleryProbes = probed.slice(bodyTargets.length).map((p, i) => ({ ...p, where: `галерея ${gallery[i].id}` }));
    results.push(check('img-status', 'каждая картинка тела и галереи отдаёт 200',
      probed.filter((p) => p.status !== 200).map((p) => `${p.url}: ${p.status || p.error}`)));
    const describe = ({ a, b, kind }) => `${a.where} = ${b.where} (${kind}): ${a.url} / ${b.url}`;
    const crossWarnings = findDuplicates([...bodyProbes, ...galleryProbes])
      .filter(({ a, b }) => a.where.startsWith('тело') !== b.where.startsWith('тело'))
      .map(describe);
    const phashNote = probed.some((p) => p.md5) && !probed.some((p) => p.dhash) ? ['перцептивный хэш пропущен: нет ffmpeg'] : [];
    results.push(check('img-duplicates', 'нет дублей кадров (md5 + dhash) в теле и в галерее',
      [...findDuplicates(bodyProbes), ...findDuplicates(galleryProbes)].map(describe), [...crossWarnings, ...phashNote]));
  }

  const headings = headingTexts(fields.description);
  const nearby = headings.filter((h) => /что рядом/iu.test(h)).length;
  results.push(check('nearby', '«Что рядом» ровно один', nearby === 1 ? [] : [`найдено ${nearby}`]));
  results.push(check('genre-2d', 'заголовки по жанру 2d: без <h1>, эмодзи и разделов путеводителя', checkGenreHeadings(fields.description)));
  results.push(check('body-structure', 'без пустых заголовков и задвоенного FAQ', checkBodyStructure(fields.description)));
  const questBlocks = headings.filter((h) => /^квесты по городам рядом$/iu.test(h)).length;
  const questCheck = checkQuestLinks(questLinks(fields.description), quests);
  results.push(check('quests', '«Квесты по городам рядом» ровно один, ссылки из /api/quests/',
    [...(questBlocks === 1 ? [] : [`блоков ${questBlocks}`]), ...questCheck.problems], questCheck.warnings));

  const top = Array.isArray(tree.top_level) ? tree.top_level : [];
  const editorial = top.filter((c) => Number(c.user) === EDITOR_USER_ID);
  results.push(check('editorial-comment', 'комментарий редакции ровно один, от user 120',
    editorial.length === 1 ? [] : [`от user 120: ${editorial.length} (всего верхнего уровня ${top.length})`]));

  results.push(check('created-at', 'created_at, если задан: корректная дата не в будущем; year/month независимы', checkCreatedAt(detail)));
  results.push(check('point-names', 'имена точек — места, без адресов и дублей', checkPointNames(detail.coordsMeTravel || detail.travelAddress)));
  results.push(check('point-photos', 'у каждой точки есть фото', checkPointPhotos(detail.travelAddress)));
  results.push(check('link-anchors', 'якорь ссылки на статью или квест — название, а не «здесь»', checkLinkAnchors(body)));
  results.push(check('in-page-anchors', 'у каждой ссылки #fragment в теле есть цель id',
    checkInPageAnchors(fields.description, detail.rich_text?.description)));

  const patterns = loadPatterns();
  const sourceHits = scanText([name, ...RICH_TEXT_FIELDS.map((f) => fields[f])].join('\n'), patterns, `travel ${id}`);
  results.push(check('sources-by', 'нет запрещённых по Беларуси источников', sourceHits.map((h) => `${h.label}: «${h.match}»`)));
  results.push(check('private-data', 'нет sid=/checkin= в ссылках', findPrivateParams(extractLinks(body)).map((href) => href.slice(0, 160))));
  results.push(check('text-markers', 'нет [уточнить], сентинела и мусора', textMarkers({ ...fields, youtube_link: detail.youtube_link, name })));

  return {
    id: Number(id),
    slug: detail.slug,
    url: `${origin}/travels/${detail.slug}`,
    publish: Boolean(detail.publish),
    moderation: Boolean(detail.moderation),
    images: { body: bodyImages.length, gallery: gallery.length },
    results,
    ok: results.every((r) => r.ok),
  };
}

function formatReport(report) {
  const lines = [`travel ${report.id} ${report.url} (publish=${report.publish}, moderation=${report.moderation}, img тела ${report.images.body}, галерея ${report.images.gallery})`];
  for (const r of report.results) {
    lines.push(`${r.ok ? '✓' : '✗'} ${r.id}: ${r.title}`);
    for (const p of r.problems) lines.push(`    ✗ ${p}`);
    for (const w of r.warnings) lines.push(`    ! ${w}`);
  }
  const failed = report.results.filter((r) => !r.ok).length;
  lines.push(failed ? `ИТОГ: ✗ не прошло проверок: ${failed}` : 'ИТОГ: ✓ все проверки прошли');
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = { images: true, json: false, origin: 'https://metravel.by', id: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--id') args.id = argv[++i];
    else if (argv[i] === '--url') args.origin = String(argv[++i] || '').replace(/\/+$/, '');
    else if (argv[i] === '--json') args.json = true;
    else if (argv[i] === '--no-images') args.images = false;
  }
  return args;
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (!args.id || !/^\d+$/.test(String(args.id))) {
    process.stderr.write('Usage: node scripts/article-acceptance-check.js --id <travelId> [--url https://metravel.by] [--json] [--no-images]\n');
    return 2;
  }
  let report;
  try {
    report = await runChecks({ id: args.id, origin: args.origin, images: args.images });
  } catch (error) {
    process.stderr.write(`article-acceptance-check: ${error.message}\n`);
    return 2;
  }
  process.stdout.write(`${args.json ? JSON.stringify(report, null, 2) : formatReport(report)}\n`);
  return report.ok ? 0 : 1;
}

if (require.main === module) main().then((code) => process.exit(code));

module.exports = {
  DHASH_MAX_DISTANCE,
  PEOPLE_IN_CAPTION_RE,
  absoluteUrl,
  fetchTravelDetail,
  checkBodyStructure,
  checkCreatedAt,
  checkGalleryFilled,
  checkGenreHeadings,
  checkLinkAnchors,
  checkInPageAnchors,
  checkPointPhotos,
  checkPointNames,
  checkQuestLinks,
  dhashFromGray,
  extractImages,
  findDuplicates,
  findPeopleInCaption,
  findPrivateParams,
  formatReport,
  grayThumbnailWithFfmpeg,
  hamming,
  isRawPointName,
  isUnnamedCaption,
  placeNameStems,
  isVagueAnchor,
  questLinks,
  runChecks,
  stripTags,
  textMarkers,
};
