#!/usr/bin/env python3
"""Механический линт пакета поста Instagram @metravelby.

Проверяет то, что можно проверить без глаз, до Visual QA:
  V*  — шаблоны голоса (служебная речь, клише, «Юля прошла» в третьем лице);
        регулярки читаются из блока lint-patterns в docs/INSTAGRAM_CONTENT_SPEC.md,
        отдельной копии правил здесь нет;
  F3  — первая строка подписи: не приветствие, до 125 знаков и не перечень мест через запятую;
  F4  — длина подписи через len() (не `wc -m`: при пустой локали он считает байты), до 900;
        пакет, поставленный до 28.11.2026 (самая ранняя дата в published.md), держится прежних
        правил строкой `lint-allow: F3|F4 <что> — <причина>`: F3 — без проверки длины и перечня,
        F4 — до 1800; без такой даты строка — находка LA, лимиты канона действуют;
        у пакета с reel.mp4 caption.txt и caption.app.txt не длиннее 2200 байт UTF-8 —
        запланированный Reel Instagram режет по байтам; lint-allow: F4 этого не снимает;
  F5  — не больше 2 эмодзи;
  F8  — 3–5 хештегов, все в конце подписи;
  F10 — ответы на задания квеста не раскрыты (если в пакете есть quest_id или адрес квеста и
        локальный scripts/*-quest-data.js с answer_pattern — его читает node); совпадение, которое не
        ответ, снимается строкой `lint-allow: F10 <слово> — <причина>` в package.md;
  F11 — reel.mp4 длится 7–40 с и несёт аудиопоток (если есть ffprobe): тихий Reel — находка,
        трек Epidemic Sound агент скачивает сам (раздел 27); тишина, заказанная владельцем,
        снимается строкой `lint-allow: F11 тишина — <чьё решение и когда>` в package.md;
  F2  — сцена Reel (кикер, заголовок и подзаголовок вместе) держится не меньше
        max(1,5 с + 0,3 с × слов, слов/3). Сцена с подзаголовком держится не меньше 4 с.
        Строка заголовка не длиннее ~7 слов.
        слайд карусели (spec.json) — не больше 2 предложений и 25 слов тела (без кикера и
        заголовка): длиннее — текстовая стена, которую с телефона не читают (замер 18.10.2026:
        принятые слайды 28–49 слов, отвергнутые редактором 60–82); пакет, поставленный до 28.11.2026,
        держится прежних 50 слов и 4 предложений строкой `lint-allow: F2 слайды — <причина>`;
  V3  — при строке «Состав поездки: мы …» глагол похода в единственном числе («я прошла»,
        «стартовала», «ночевала») на слайдах, в подписи и story.md — поход вдвоём рассказан от
        «я»; снимается строкой `lint-allow: V3 <слово> — <причина>` (Юля реально была одна в
        этом эпизоде); глаголы рассказа («рассказываю», «покажу») и чувства («я давно хотела»)
        не ловятся — рассказчик по V3 Юля;
  R27 — rights.json связывает конечные файлы и локальные доказательства прав через SHA-256;
  B1  — запрещённые по Беларуси источники, общий список
        scripts/content-source-denylist.json (тот же, что у scan-content-sources.js);
  R18 — в package.md чек-лист раздела 18: строка на каждый номер V1–V11 и F1–F13
        с отметкой («- V1 да: …», «V10 не применяется»);
  V15 — ритм рассказа в подписи (владелец 28.11.2026: «читаются какие-то короткие фразы»):
        в рассказе подписи (от второй строки до заголовка «Если соберётесь:», а без справки —
        без последнего абзаца-призыва; без строк-пунктов «—», «•», номеров «1.», «Музыка:» и
        хештегов; улыбка «)))» — конец фразы, сокращение «в.» — нет) при 4+ предложениях коротких (до 7 слов) не больше 25 %, а
        длинных (от 15 слов) не меньше трети; ориентир — её статьи: 15–20 % и 40–67 %
        (docs/INSTAGRAM_VOICE_SAMPLES.md);
  R16 — в package.md есть строка «Состав поездки: …» (кто ходил — «мы с Сергеем», «я одна»,
        с Тимом/Джери; раздел 25) — голос «я/мы» в тексте сверяется с ней глазами.

Текст слайдов берётся из spec.json (make-carousel.py, вместе с name точек карты) и
slides.txt (слайды другого скрипта или титры Reel: один слайд — блок через пустую строку).

  python3 scripts/instagram/lint-package.py .codex-temp/instagram/posts/<пакет>
  python3 scripts/instagram/lint-package.py --json <пакет>
  python3 scripts/instagram/lint-package.py --quest-data 'scripts/x-quest-data.js' <пакет>

Выход 0 — находок нет, 1 — есть находки, 2 — ошибка вызова.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC_PATH = os.path.join(ROOT, 'docs', 'INSTAGRAM_CONTENT_SPEC.md')
DENYLIST_PATH = os.path.join(ROOT, 'scripts', 'content-source-denylist.json')
QUEST_DATA_GLOB = os.path.join(ROOT, 'scripts', '*-quest-data.js')

CAPTION_MAX = 900  # канон §6, 28.11.2026
CAPTION_MAX_LEGACY = 1800  # пакет, поставленный до 28.11.2026, с lint-allow: F4
# Подпись Reel длиннее 2200 байт UTF-8 запланированный Reel теряет на выходе: веб и приложение
# режут её по байтам посреди слова, вместе с кредитом трека (09–10.11.2026, #2758 15.12.2026).
# 900 знаков канона в этот предел укладываются, легаси-пакет до 1800 знаков — нет, поэтому
# lint-allow: F4 эту проверку не снимает.
REEL_CAPTION_MAX_BYTES = 2200
FIRST_LINE_MAX = 125  # до «ещё» в ленте, канон §6–7
EMOJI_MAX = 2
HASHTAGS_MIN, HASHTAGS_MAX = 3, 5
REEL_MIN_S, REEL_MAX_S = 7, 40  # канон §4: 12–25 с по умолчанию, до 40 — маршрут целиком
SLIDE_TEXT_KEYS = ('kicker', 'title', 'subtitle', 'text', 'body', 'note', 'items', 'points')
SOURCE_FILES = ('brief.md', 'sources.md', 'package.md', 'article-edits.md')

EMOJI_CHAR = ('[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F000-\U0001F2FF\U00002B00-\U00002BFF'
              '\u231A\u231B\u23E9-\u23F3\u23F8-\u23FA]')
# Модификатор тона кожи и VS16 — часть того же эмодзи, ZWJ-последовательность — одно эмодзи.
EMOJI_TAIL = '[\U0001F3FB-\U0001F3FF]?\uFE0F?'
EMOJI_RE = re.compile('(?:[\U0001F1E6-\U0001F1FF]{2}|[0-9#*]\uFE0F?\u20E3|%s%s(?:\u200D%s%s)*)' % (
    EMOJI_CHAR, EMOJI_TAIL, EMOJI_CHAR, EMOJI_TAIL))
HASHTAG_RE = re.compile(r'(?<![\w#])#[\w]+', re.U)
QUEST_ID_RE = re.compile(r'(?:quest_id\s*[=:]\s*[`"\']?|by-quest-id/)([a-z0-9][a-z0-9-]+)', re.I)
# Адрес квеста по F7 — metravel.by/quests/<city_id>/<quest_id>: квест в пакете находится и без строки quest_id.
QUEST_URL_RE = re.compile(r'\bquests/\d+/([a-z0-9][a-z0-9-]+)', re.I)
ALLOW_RE = re.compile(r'^\s*lint-allow:\s*(F2|F3|F4|F10|F11|V3)\s+(.+?)\s+—\s+\S', re.M)
SLIDE_BODY_KEYS = ('subtitle', 'text', 'body', 'note', 'items', 'points')
SLIDE_WORDS_MAX = 25  # канон §5, 28.11.2026
SLIDE_SENTENCES_MAX = 2
SLIDE_WORDS_MAX_LEGACY, SLIDE_SENTENCES_MAX_LEGACY = 50, 4  # пакет до 28.11.2026 с lint-allow: F2
SENTENCE_END_RE = re.compile(r'[.!?…]+(?:\s+|$)')
# Состав «мы …» без пометки соло: тогда поход, рассказанный от «я», — находка V3.
TRIP_PARTY_WE_RE = re.compile(r'^\s*[-*]?\s*\**Состав поездки\**\s*:\s*\**\s*мы\b', re.M | re.I)
TRIP_PARTY_SOLO_RE = re.compile(r'\b(?:я\s+одна|одна|соло|без\s+Серге)', re.I)
# Глаголы похода/поездки в 1-м лице единственного числа (женский род прошедшего времени);
# глаголы рассказа и чувств сюда не входят.
SOLO_TRIP_VERB_RE = re.compile(
    r'(?<![\w-])(?:сходила|ходила|прошла|пошла|стартовала|ездила|съездила|поехала|приехала|доехала|'
    r'добралась|ночевала|заночевала|зашла|заходила|поднялась|спустилась|гуляла|погуляла|обошла|'
    r'объехала|проехала|прилетела|улетела|долетела|доплыла|припарковалась)(?![\w-])', re.I | re.U)
CHECKLIST_ITEMS = ['V%d' % n for n in range(1, 12)] + ['F%d' % n for n in range(1, 14)]
TRIP_PARTY_RE = re.compile(r'^\s*[-*]?\s*\**Состав поездки\**\s*:\s*\S', re.M | re.I)
# Пункт чек-листа: строка списка «- V1 …» или номер после «·», «;», «.» с отметкой словом, галочкой
# или прочерком — «V2 да (…) · V3 да», «F4 да — 1750 знаков», «V10 неприменимо», «F10 n/a», «F10 — ·».
# Диапазон «V1–V11» и «V2/V3» пунктом не считаются.
CHECKLIST_ITEM_RE = re.compile(
    r'^\s*[-*]\s*\**([VF]\d{1,2})\**(?![\d/–-])'
    r'|(?:^\s*|[·;]\s*|\.\s+)\**([VF]\d{1,2})\**'
    r'(?=\s*[:—–-]?\s*(?:[а-яёА-ЯЁ✓✔]|n/a)|\s*[—–-]\s*(?:[(·;,]|$))', re.M)
BAD_FIRST_LINE_RE = re.compile(r'^\s*(?:(?:всем\s+)?привет\b|итак\b|#|\d{1,2}[./]\d{1,2})', re.I)


def load_spec_patterns(spec_path=SPEC_PATH):
    """Блок ```lint-patterns в ТЗ: строки `ПРАВИЛО :: регулярка :: пояснение`."""
    with open(spec_path, encoding='utf-8') as fh:
        text = fh.read()
    block = re.search(r'```lint-patterns\n(.*?)\n```', text, re.S)
    if not block:
        raise ValueError('в %s нет блока ```lint-patterns' % spec_path)
    patterns = []
    for raw in block.group(1).splitlines():
        line = raw.strip()
        if not line or line.startswith('//'):
            continue
        parts = [part.strip() for part in line.split(' :: ', 2)]
        if len(parts) != 3:
            raise ValueError('строка lint-patterns не в формате `правило :: регулярка :: пояснение`: %s' % line)
        rule, regex, label = parts
        patterns.append({'rule': rule, 're': re.compile(regex, re.I | re.U), 'label': label})
    return patterns


def load_denylist(path=DENYLIST_PATH):
    with open(path, encoding='utf-8') as fh:
        data = json.load(fh)
    return [{'rule': 'B1', 're': re.compile(p['regex'], re.I | re.U),
             'label': 'запрещённый по Беларуси источник ' + p['label']} for p in data['patterns']]


def read(path):
    with open(path, encoding='utf-8-sig') as fh:
        return fh.read()


def slide_lines(package):
    """[(источник, номер строки, текст)] — текст, который лежит на слайдах."""
    spec = os.path.join(package, 'spec.json')
    plain = os.path.join(package, 'slides.txt')
    out = []
    if os.path.exists(spec):
        data = json.loads(read(spec))
        for index, slide in enumerate(data.get('slides', []) if isinstance(data, dict) else [], 1):
            for key in SLIDE_TEXT_KEYS:
                value = slide.get(key)
                for item in (value if isinstance(value, list) else [value]):
                    if isinstance(item, dict):  # точка карты: на слайде печатается её name
                        item = item.get('name')
                    if isinstance(item, str) and item.strip():
                        out.append(('spec.json слайд %02d' % index, 0, item))
        for key in ('segments', 'texts'):  # титры Reel из spec монтажа: {"text": …} или строки
            for index, item in enumerate(data.get(key) or [], 1) if isinstance(data, dict) else []:
                text = item.get('text') if isinstance(item, dict) else item
                if isinstance(text, str) and text.strip():
                    out.append(('spec.json титр %02d' % index, 0, text))
    if os.path.exists(plain):  # титры Reel или слайды другого скрипта — рядом со spec.json тоже
        for number, line in enumerate(read(plain).splitlines(), 1):
            if line.strip():
                out.append(('slides.txt', number, line))
    return out


def scan(lines, patterns):
    hits = []
    for source, number, text in lines:
        for p in patterns:
            for m in p['re'].finditer(text):
                hits.append(finding(source, number, p['rule'], '%s: «%s»' % (p['label'], m.group(0))))
    return hits


def finding(source, line, rule, message):
    return {'source': source, 'line': line, 'rule': rule, 'message': message}


# Перечень мест в крючке — оглавление, а не крючок (канон §7): после двоеточия (или во всей строке,
# если двоеточия нет) три и больше пунктов через «, » и «и», каждый — название (есть слово с
# заглавной буквы), и ни одной цифры («перевал Брона, Щавница и Косяж»). Крючок с числами
# («2 часа автобусом, 11 км и вид на Татры») и десятичная «11,5 км» перечнем не считаются.
LIST_ITEM_SPLIT_RE = re.compile(r',\s+|\s+и\s+')


def is_place_list(first_line):
    segment = first_line.rsplit(':', 1)[1] if ':' in first_line else first_line
    if re.search(r'\d', segment):
        return False
    items = [item.strip(' —–-«»"') for item in LIST_ITEM_SPLIT_RE.split(segment.strip())]
    items = [item for item in items if item]
    # Пункт — название: в нём есть слово с заглавной («перевал Брона», «Щавница»).
    return len(items) >= 3 and all(re.search(r'(?:^|\s)[A-ZА-ЯЁŁŚŻŹĆŃÓ]', item) for item in items)


def check_caption(caption, allowed=frozenset()):
    hits = []
    text = caption.strip()
    lines = text.split('\n')
    if BAD_FIRST_LINE_RE.search(lines[0]):
        hits.append(finding('caption.txt', 1, 'F3', 'первая строка начинается не с места: «%s»' % lines[0][:40]))
    if 'F3' not in allowed:
        if len(lines[0]) > FIRST_LINE_MAX:
            hits.append(finding('caption.txt', 1, 'F3', 'крючок %d знаков, предел %d (до «ещё» в ленте)' % (len(lines[0]), FIRST_LINE_MAX)))
        if is_place_list(lines[0]):
            hits.append(finding('caption.txt', 1, 'F3', 'крючок — перечень мест через запятую: «%s»' % lines[0][:60]))
    caption_max = CAPTION_MAX_LEGACY if 'F4' in allowed else CAPTION_MAX
    if len(text) > caption_max:
        hits.append(finding('caption.txt', 0, 'F4', 'подпись %d знаков, предел %d' % (len(text), caption_max)))
    emoji = EMOJI_RE.findall(text)
    if len(emoji) > EMOJI_MAX:
        hits.append(finding('caption.txt', 0, 'F5', 'эмодзи %d (%s), предел %d' % (len(emoji), ' '.join(emoji), EMOJI_MAX)))
    tags = HASHTAG_RE.findall(text)
    if not HASHTAGS_MIN <= len(tags) <= HASHTAGS_MAX:
        hits.append(finding('caption.txt', 0, 'F8', 'хештегов %d, нужно %d–%d' % (len(tags), HASHTAGS_MIN, HASHTAGS_MAX)))
    # Хештеги — только последним абзацем: всё выше пустой строки перед ним — текст.
    tail_start = len(lines)
    while tail_start > 0 and lines[tail_start - 1].strip():
        tail_start -= 1
    for number, line in enumerate(lines[:tail_start], 1):
        if HASHTAG_RE.search(line):
            hits.append(finding('caption.txt', number, 'F8', 'хештег не в конце подписи: «%s»' % line[:50]))
    return hits


RHYTHM_MIN_SENTENCES = 4
RHYTHM_SHORT_WORDS = 7
RHYTHM_LONG_WORDS = 15
RHYTHM_SHORT_MAX = 0.25
RHYTHM_LONG_MIN = 1 / 3
# Кандидат на конец предложения — пробел после .!?… (можно с закрывающей кавычкой) или после
# скобки перед заглавной буквой: у Юли улыбка «)))» часто заканчивает фразу без точки («и
# угораздило же))) Когда кончился асфальт…»). Скобка режет только когда она лишняя, то есть
# улыбка, а не конец пояснения «(маленькая Прага) Вроцлав»; точка не режет после сокращения.
SENTENCE_GAP_RE = re.compile(r'(?:(?<=[.!?…])|(?<=[.!?…][»"])|(?<=\)))\s+(?=[«"(]?[А-ЯЁA-Z0-9])')
ABBREVIATION_END_RE = re.compile(r'(?:^|[\s(«"])(?:в|вв|ул|св|им|т\.\s?е|т\.\s?д|т\.\s?п)\.$',
                                 re.IGNORECASE)
WORD_RE = re.compile(r'[\wёЁ]+(?:-[\wёЁ]+)*')
# Заголовок справки — «Если соберётесь…» с двоеточием до конца первой фразы («Если соберётесь:»,
# «Если соберётесь (цены на 2026):», «Если соберётесь: кошки в рюкзак»); абзац рассказа, начатый
# теми же словами («Если соберётесь зимой, берите термос…»), справкой не считается.
PRACTICAL_BLOCK_RE = re.compile(r'^\s*если\s+собер[её]тесь[^.!?\n]*:', re.IGNORECASE)
# Призыв в конце подписи без справки: ссылка на сайт или «отправьте/сохраните» — короткий по природе.
CTA_PARAGRAPH_RE = re.compile(r'metravel\.by|\b(?:отправь|сохрани)(?:те)?\b', re.IGNORECASE)
LIST_LINE_RE = re.compile(r'^\s*[—–\-•·*]\s')
NUMBERED_MARKER_RE = re.compile(r'^\s*\d{1,2}[.)]\s+')


def split_sentences(text):
    """Делит абзац на предложения с учётом улыбок «)))», сокращений и кавычек."""
    sentences, start = [], 0
    for gap in SENTENCE_GAP_RE.finditer(text):
        piece = text[start:gap.start()]
        if piece.endswith(')') and piece.count(')') <= piece.count('(') and piece[-2:-1] not in '.!?…':
            continue
        if piece.endswith('.') and ABBREVIATION_END_RE.search(piece):
            continue
        sentences.append(piece)
        start = gap.end()
    sentences.append(text[start:])
    return [s.strip() for s in sentences if WORD_RE.search(s)]


def caption_story_sentences(caption):
    """Предложения рассказа подписи: без первой строки-хука, пунктов, музыки и хештегов.

    Рассказ кончается на заголовке «Если соберётесь:»: справка и призыв после него («Координаты —
    на metravel.by. Отправьте тому, с кем поедете.») короткие по природе и в ритм не входят. Если
    справки нет, из рассказа выпадает последний абзац-призыв."""
    body = '\n'.join(caption.strip().split('\n')[1:])
    story, practical = [], False
    for paragraph in re.split(r'\n\s*\n', body):
        block = paragraph.strip()
        if block and PRACTICAL_BLOCK_RE.match(block.split('\n')[0]):
            practical = True
            break
        if not block or HASHTAG_RE.match(block) or block.startswith('Музыка:'):
            continue
        story.append(block)
    if not practical and len(story) > 1 and CTA_PARAGRAPH_RE.search(story[-1]):
        story.pop()
    sentences = []
    for block in story:
        lines = [NUMBERED_MARKER_RE.sub('', line) for line in block.split('\n') if not LIST_LINE_RE.match(line)]
        sentences += split_sentences(' '.join(lines))
    return sentences


def check_rhythm(caption):
    """V15: рубленый ритм подписи — много коротких утверждений и мало живых длинных фраз."""
    sentences = caption_story_sentences(caption)
    if len(sentences) < RHYTHM_MIN_SENTENCES:
        return []
    lengths = [len(WORD_RE.findall(s)) for s in sentences]
    short = sum(1 for n in lengths if n <= RHYTHM_SHORT_WORDS) / len(lengths)
    long_ = sum(1 for n in lengths if n >= RHYTHM_LONG_WORDS) / len(lengths)
    hits = []
    if short > RHYTHM_SHORT_MAX:
        hits.append(finding('caption.txt', 0, 'V15', 'рубленый ритм: коротких предложений (до %d слов) %d %% из %d, '
                            'предел %d %% — связать в живые фразы по docs/INSTAGRAM_VOICE_SAMPLES.md'
                            % (RHYTHM_SHORT_WORDS, round(short * 100), len(lengths), round(RHYTHM_SHORT_MAX * 100))))
    if long_ < RHYTHM_LONG_MIN:
        hits.append(finding('caption.txt', 0, 'V15', 'рубленый ритм: длинных предложений (от %d слов) %d %% из %d, '
                            'нужно не меньше трети — у Юли 40–67 %%' % (RHYTHM_LONG_WORDS, round(long_ * 100), len(lengths))))
    return hits


def quest_ids(package):
    ids = set()
    for name in SOURCE_FILES + ('caption.txt',):
        path = os.path.join(package, name)
        if os.path.exists(path):
            text = read(path)
            ids.update(m.lower() for m in QUEST_ID_RE.findall(text) + QUEST_URL_RE.findall(text))
    return ids


# Data-файл квеста — JS-модуль (`value: JSON.stringify([...])`, многострочные объекты, кавычки
# обоих видов), поэтому ответы берёт сам node, а не регулярка по исходнику.
NODE_ANSWERS_JS = r'''
const [file, id] = process.argv.slice(1);
const out = [];
const take = (p) => {
  if (!p || typeof p !== 'object') return;
  if (p.type === 'exact') out.push(p.value);
  if (p.type === 'exact_any') out.push(...(Array.isArray(p.value) ? p.value : JSON.parse(p.value)));
};
const walk = (node, inside) => {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, inside));
  if (!node || typeof node !== 'object') return;
  const here = inside || node.quest_id === id;
  if (here && node.answer_pattern) take(node.answer_pattern);
  Object.values(node).forEach((n) => walk(n, here));
};
walk(require(file), false);
process.stdout.write(JSON.stringify(out.filter((v) => typeof v === 'string')));
'''


def normalize_answer_text(text):
    """Сравнение без регистра, «ё» и дефисов: в data-файлах ответы записаны «огнем», «сине зеленый»."""
    return re.sub(r'[\s\-‐‑]+', ' ', text.lower().replace('ё', 'е')).strip()


def quest_answers(quest_id, data_glob=QUEST_DATA_GLOB):
    """(ответы exact/exact_any, ошибки) из локального data-файла квеста; пусто, если файла нет."""
    marker = re.compile(r'quest_id[\'"]?\s*:\s*[\'"]%s[\'"]' % re.escape(quest_id))
    answers, errors = set(), []
    for path in sorted(glob.glob(data_glob)):
        if not marker.search(read(path)):
            continue
        if not shutil.which('node'):
            errors.append('node не найден — ответы квеста %s не проверены' % quest_id)
            continue
        run = subprocess.run(['node', '-e', NODE_ANSWERS_JS, os.path.abspath(path), quest_id],
                             capture_output=True, text=True, check=False)
        if run.returncode != 0:
            errors.append('не прочитан %s: %s' % (os.path.basename(path), (run.stderr.strip().splitlines() or ['?'])[-1]))
            continue
        answers.update(normalize_answer_text(v) for v in json.loads(run.stdout or '[]'))
    # Короткие числа и однобуквенные ответы встречаются в любом тексте — шум, а не утечка.
    return {a for a in answers if len(a) >= 4 or (a.isdigit() and len(a) >= 3)}, errors


def allowed_answers(package):
    """`lint-allow: F10 <слово> — <причина>` в package.md: совпадение, которое не ответ."""
    path = os.path.join(package, 'package.md')
    if not os.path.exists(path):
        return set()
    return {normalize_answer_text(word.strip('«»"\' ')) for rule, word in ALLOW_RE.findall(read(path)) if rule == 'F10'}


LEGACY_RULES = ('F2', 'F3', 'F4')
LEGACY_CUTOFF = (2026, 11, 28)  # канон от 28.11.2026: прежние лимиты — только у пакетов, поставленных раньше
DATE_RE = re.compile(r'\b(\d{1,2})\.(\d{1,2})\.(20\d\d)\b')
SCHEDULED_LINE_RE = re.compile(r'^\s*[-*]?\s*(?:Поставлено|Путь:)')


def legacy_allows(package):
    """`lint-allow: F2|F3|F4` возвращает прежние лимиты только пакету, который уже стоял в расписании
    до 28.11.2026: самая ранняя дата в published.md — раньше этого дня. Иначе строка сама — находка LA,
    а лимиты канона действуют."""
    asked = {rule for rule in LEGACY_RULES if lint_allows(package, rule)}
    if not asked:
        return set(), None
    path = os.path.join(package, 'published.md')
    dates = []
    if os.path.exists(path):
        # Дата постановки — только из строк «Поставлено …» и «Путь: … <дата>», а не любая дата файла
        # («как в посте 20.11.2026» не делает новый пакет старым).
        lines = [line for line in read(path).splitlines() if SCHEDULED_LINE_RE.match(line)]
        dates = [(int(y), int(m), int(d)) for line in lines for d, m, y in DATE_RE.findall(line)]
    if dates and min(dates) < LEGACY_CUTOFF:
        return asked, None
    return set(), finding('package.md', 0, 'LA', 'lint-allow %s — только для пакета, поставленного до 28.11.2026 '
                          '(дата постановки в published.md); лимиты канона действуют' % '/'.join(sorted(asked)))


def lint_allows(package, rule):
    """Слова из строк `lint-allow: <rule> <слово> — <причина>` в package.md."""
    path = os.path.join(package, 'package.md')
    if not os.path.exists(path):
        return set()
    return {word.strip('«»"\' ').lower() for found, word in ALLOW_RE.findall(read(path)) if found == rule}


def trip_party_line(package):
    path = os.path.join(package, 'package.md')
    if not os.path.exists(path):
        return ''
    m = TRIP_PARTY_RE.search(read(path))
    if not m:
        return ''
    text = read(path)
    return text[m.start():text.find('\n', m.start()) if text.find('\n', m.start()) != -1 else len(text)]


def check_voice_party(package, lines):
    """V3: состав «мы …» (без «одна»/«без Сергея»), а поход рассказан от «я» — «я прошла»,
    «стартовала», «ночевала» на слайде, в подписи или story.md."""
    party = trip_party_line(package)
    if not party or not TRIP_PARTY_WE_RE.search(party) or TRIP_PARTY_SOLO_RE.search(party):
        return []
    allowed = lint_allows(package, 'V3')
    hits = []
    for source, number, text in lines:
        for m in SOLO_TRIP_VERB_RE.finditer(text):
            if m.group(0).lower() in allowed:
                continue
            hits.append(finding(source, number, 'V3',
                                'поход вдвоём («%s») рассказан от «я»: «%s» — переписать от «мы» или '
                                'lint-allow: V3 %s — <почему Юля была одна>' % (
                                    party.split(':', 1)[1].strip().strip('*')[:40], m.group(0), m.group(0))))
    return hits


SERGEI_RE = re.compile(r'(?:мы|нам|нас|нами)\s+с\s+Серге', re.IGNORECASE)


def check_sergei_repeat(package, caption):
    """V12 (владелец 26.10.2026): «мы с Сергеем» — не больше одного слайда и одного раза в подписи."""
    hits = []
    spec = os.path.join(package, 'spec.json')
    if os.path.exists(spec):
        data = json.loads(read(spec))
        slides = [i for i, slide in enumerate(data.get('slides', []) if isinstance(data, dict) else [], 1)
                  if SERGEI_RE.search(' '.join(str(slide.get(k, '')) for k in SLIDE_TEXT_KEYS))]
        if len(slides) > 1:
            hits.append(finding('spec.json', 0, 'V12', '«мы с Сергеем» на слайдах %s — оставить один раз, '
                                'дальше «мы», «я», «Сергей» в действии' % ', '.join(map(str, slides))))
    count = len(SERGEI_RE.findall(caption))
    if count > 1:
        hits.append(finding('caption.txt', 0, 'V12', '«мы с Сергеем» в подписи %d раза — оставить один' % count))
    return hits


def check_slide_density(package, legacy=False):
    """F2 для карусели: слайд spec.json — не больше SLIDE_SENTENCES_MAX предложений и
    SLIDE_WORDS_MAX слов тела (subtitle/text/body/note/items/points; кикер и заголовок не считаются);
    legacy — пакет до 28.11.2026 с lint-allow: F2, прежние 50 слов и 4 предложения."""
    spec = os.path.join(package, 'spec.json')
    if not os.path.exists(spec):
        return []
    words_max = SLIDE_WORDS_MAX_LEGACY if legacy else SLIDE_WORDS_MAX
    sentences_max = SLIDE_SENTENCES_MAX_LEGACY if legacy else SLIDE_SENTENCES_MAX
    data = json.loads(read(spec))
    hits = []
    for index, slide in enumerate(data.get('slides', []) if isinstance(data, dict) else [], 1):
        parts = []
        for key in SLIDE_BODY_KEYS:
            value = slide.get(key)
            for item in (value if isinstance(value, list) else [value]):
                if isinstance(item, dict):
                    item = item.get('name')
                if isinstance(item, str) and item.strip():
                    parts.append(item.strip())
        body = ' '.join(parts)
        if not body:
            continue
        words = len(body.split())
        sentences = len([part for part in SENTENCE_END_RE.split(body) if part.strip()])
        where = 'spec.json слайд %02d' % index
        if words > words_max:
            hits.append(finding(where, 0, 'F2', '%d слов на слайде, предел %d — разнести на два слайда или '
                                'убрать лишнее в подпись' % (words, words_max)))
        if sentences > sentences_max:
            hits.append(finding(where, 0, 'F2', '%d предложений на слайде, предел %d' % (sentences, sentences_max)))
    return hits


def check_quest_answers(package, lines, data_glob=QUEST_DATA_GLOB):
    hits = []
    allowed = allowed_answers(package)
    for quest_id in sorted(quest_ids(package)):
        answers, errors = quest_answers(quest_id, data_glob)
        hits += [finding('quest-data', 0, 'F10', message) for message in errors]
        answers -= allowed
        for source, number, text in lines:
            low = normalize_answer_text(text)
            for answer in sorted(answers):
                if re.search(r'(?<!\w)%s(?!\w)' % re.escape(answer), low):
                    hits.append(finding(source, number, 'F10', 'ответ задания квеста %s: «%s»' % (quest_id, answer)))
    return hits


TITLE_MIN_S, TITLE_PER_WORD_S, TITLE_MAX_WORDS = 1.5, 0.3, 7
SCENE_SUBTITLE_MIN_S = 4.0
REEL_LAYER_KEYS = ('kicker', 'title', 'subtitle')
REEL_TIME_RANGE_RE = re.compile(r'^\s*([\d.]+)\s*[-–]\s*([\d.]+)\s*$')


def check_checklist(package):
    """Раздел 18: creator проходит V1–V11 и F1–F13 строкой на номер в package.md;
    раздел 25: строка «Состав поездки: …» (R16)."""
    path = os.path.join(package, 'package.md')
    if not os.path.exists(path):
        return [finding('package.md', 0, 'R18', 'нет package.md с чек-листом V1–V11, F1–F13')]
    text = read(path)
    hits = []
    if not TRIP_PARTY_RE.search(text):
        hits.append(finding('package.md', 0, 'R16', 'нет строки «Состав поездки: …» (кто ходил — раздел 25)'))
    present = {a or b for a, b in CHECKLIST_ITEM_RE.findall(text)}
    missing = [item for item in CHECKLIST_ITEMS if item not in present]
    if missing:
        hits.append(finding('package.md', 0, 'R18', 'в чек-листе нет строк: %s' % ', '.join(missing)))
    return hits


def reel_word_count(text):
    """Слова сцены: знак без буквы и цифры (точка-разделитель «·», тире) словом не считается."""
    return sum(1 for token in str(text).replace('\n', ' ').split() if any(ch.isalnum() for ch in token))


def reel_item_span(item, cursor):
    """(t0, t1, следующий курсор). Без абсолютных границ клипы идут по порядку."""
    t0, t1 = item.get('t0'), item.get('t1')
    if t0 not in (None, '') and t1 not in (None, ''):
        t0, t1 = float(t0), float(t1)
        return t0, t1, max(cursor, t1)
    span = REEL_TIME_RANGE_RE.match(str(item.get('t', '')))
    if span:
        t0, t1 = float(span.group(1)), float(span.group(2))
        return t0, t1, max(cursor, t1)
    dur = item.get('dur', item.get('duration'))
    if dur not in (None, ''):
        t1 = cursor + float(dur)
        return cursor, t1, max(cursor, t1)
    return None


def reel_layer_spans(data, source):
    """Непрерывные интервалы слоёв и находки F2 для некорректных интервалов."""
    if isinstance(data, list):
        data = {'segments': data}
    if not isinstance(data, dict):
        return [], []
    spans = []
    hits = []
    cursor = 0.0
    for item in (data.get('segments') or []) + (data.get('texts') or []):
        if not isinstance(item, dict):
            continue
        placed = reel_item_span(item, cursor)
        if placed is None:
            continue
        t0, t1, cursor = placed
        layers = []
        for key in (*REEL_LAYER_KEYS, 'text'):
            line = item.get(key)
            if isinstance(line, str) and reel_word_count(line):
                layer = 'title' if key == 'text' else key
                layers.append((layer, ' '.join(line.split())))
        if not layers:
            continue
        if t1 <= t0:
            label = ' / '.join(dict.fromkeys(text for _key, text in layers))
            hits.append(finding(source, 0, 'F2',
                                'титр «%s» имеет неверный интервал %.1f–%.1f с. Конец должен быть позже начала'
                                % (label, t0, t1)))
            continue
        spans.extend([t0, t1, layer, text] for layer, text in layers)
    spans.sort(key=lambda span: (span[2], span[3], span[0]))
    merged = []
    for t0, t1, key, text in spans:
        if merged and merged[-1][2:] == [key, text] and t0 <= merged[-1][1] + 1e-3:
            merged[-1][1] = max(merged[-1][1], t1)
        else:
            merged.append([t0, t1, key, text])
    return merged, hits


def reel_visible_scenes(spans):
    """Отрезки, внутри которых набор одновременно видимых слоёв не меняется."""
    bounds = sorted({t for span in spans for t in span[:2]})
    scenes = []
    order = {key: index for index, key in enumerate(REEL_LAYER_KEYS)}
    for t0, t1 in zip(bounds, bounds[1:]):
        if t1 - t0 <= 1e-6:
            continue
        mid = (t0 + t1) / 2.0
        active = [span for span in spans if span[0] <= mid < span[1]]
        if not active:
            continue
        signature = tuple(sorted({(span[2], span[3]) for span in active}, key=lambda layer: (order[layer[0]], layer[1])))
        if scenes and scenes[-1][2] == signature and abs(scenes[-1][1] - t0) < 1e-3:
            scenes[-1][1] = t1
        else:
            scenes.append([t0, t1, signature])
    return scenes


def reel_scene_need(words, has_subtitle):
    """Минимум для чтения полного текста сцены по правилу F2."""
    need = max(TITLE_MIN_S + TITLE_PER_WORD_S * words, words / 3.0)
    if has_subtitle:
        need = max(need, SCENE_SUBTITLE_MIN_S)
    return need


def check_reel_titles(package):
    """F2 для Reel: слова кикера, заголовка и подзаголовка, видимые одновременно.
    Spec монтажа лежит в пакете или в build/. Без тайминга проверяется slides.txt."""
    spans = []
    hits = []
    for name in ('spec.json', os.path.join('build', 'spec.json')):
        path = os.path.join(package, name)
        if os.path.exists(path):
            try:
                spans, hits = reel_layer_spans(json.loads(read(path)), name)
            except ValueError:
                continue
            if spans or hits:
                break
    plain = os.path.join(package, 'slides.txt')
    if not spans and not hits and os.path.exists(os.path.join(package, 'reel.mp4')):
        if not os.path.exists(plain):
            return [finding('reel.mp4', 0, 'F2', 'титры Reel не найдены: нет spec.json (segments/texts с dur, '
                                                 't0/t1 или t) и slides.txt — линт их не проверил')]
        blocks = [block.strip() for block in re.split(r'\n\s*\n', read(plain)) if block.strip()]
        for index, text in enumerate(blocks, 1):
            words = reel_word_count(text)
            if words > TITLE_MAX_WORDS:
                hits.append(finding('spec.json титр %02d' % index, 0, 'F2',
                                    'титр «%s» — %d слов, предел ~%d' % (text.replace('\n', ' / '), words, TITLE_MAX_WORDS)))
        return hits
    previous_end = None
    previous_layers = ()
    for index, (t0, t1, layers) in enumerate(reel_visible_scenes(spans), 1):
        words = sum(reel_word_count(text) for _key, text in layers)
        shown = t1 - t0
        label = ' / '.join(text for _key, text in layers)
        has_subtitle = any(key == 'subtitle' for key, _text in layers)
        need = reel_scene_need(words, has_subtitle)
        source = 'spec.json титр %02d' % index
        if shown + 1e-6 < need:
            hits.append(finding(source, 0, 'F2',
                                'титр «%s» %.1f–%.1f с, %d слов, держится %.1f с, нужно ≥ %.1f с'
                                % (label, t0, t1, words, shown, need)))
        for key, text in layers:
            line_words = reel_word_count(text)
            continued = previous_end == t0 and (key, text) in previous_layers
            if key == 'title' and line_words > TITLE_MAX_WORDS and not continued:
                hits.append(finding(source, 0, 'F2',
                                    'титр «%s» — %d слов, предел ~%d' % (text, line_words, TITLE_MAX_WORDS)))
        previous_end, previous_layers = t1, layers
    return hits


def check_reel(package):
    reel = os.path.join(package, 'reel.mp4')
    if not os.path.exists(reel) or not shutil.which('ffprobe'):
        return []
    probe = subprocess.run(
        ['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', reel],
        capture_output=True, text=True, check=False)
    if probe.returncode != 0:
        return [finding('reel.mp4', 0, 'F11', 'ffprobe не прочитал файл')]
    data = json.loads(probe.stdout or '{}')
    hits = []
    try:
        duration = float(data.get('format', {}).get('duration') or 0)
    except ValueError:  # ffprobe отдаёт «N/A», если длина не читается
        duration = 0.0
    if not REEL_MIN_S <= duration <= REEL_MAX_S:
        hits.append(finding('reel.mp4', 0, 'F11', 'длина %.1f с, нужно %d–%d' % (duration, REEL_MIN_S, REEL_MAX_S)))
    has_audio = any(s.get('codec_type') == 'audio' for s in data.get('streams', []))
    if not has_audio and 'тишина' not in lint_allows(package, 'F11'):
        hits.append(finding('reel.mp4', 0, 'F11',
                            'Reel без звука: скачать трек Epidemic Sound самому и вшить (раздел 27); '
                            'тишина по решению владельца — lint-allow: F11 тишина — <чьё решение и когда>'))
    return hits


def check_rights(package):
    if not shutil.which('node'):
        return [finding('rights.json', 0, 'R27', 'node не найден — права не проверены')]
    run = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'lib', 'instagramRights.js'),
                          os.path.join(os.path.abspath(package), 'rights.json')],
                         capture_output=True, text=True, check=False)
    if run.returncode != 0:
        return [finding('rights.json', 0, 'R27', run.stderr.strip() or 'проверка прав не прошла')]
    return []


def check_reel_caption_bytes(package):
    if not os.path.exists(os.path.join(package, 'reel.mp4')):
        return []
    hits = []
    for name in ('caption.txt', 'caption.app.txt'):
        path = os.path.join(package, name)
        if not os.path.exists(path):
            continue
        size = len(read(path).strip().encode('utf-8'))
        if size > REEL_CAPTION_MAX_BYTES:
            hits.append(finding(name, 0, 'F4', 'подпись Reel %d байт UTF-8, предел %d: запланированный Reel '
                                'Instagram обрежет её по байтам (docs/INSTAGRAM_OPERATIONS.md)'
                                % (size, REEL_CAPTION_MAX_BYTES)))
    return hits


def lint_package(package, spec_path=SPEC_PATH, denylist_path=DENYLIST_PATH, data_glob=QUEST_DATA_GLOB):
    caption_path = os.path.join(package, 'caption.txt')
    if not os.path.exists(caption_path):
        return [finding('caption.txt', 0, 'F0', 'нет caption.txt')]
    voice = load_spec_patterns(spec_path)
    belarus = load_denylist(denylist_path)
    caption = read(caption_path)
    caption_lines = [('caption.txt', n, line) for n, line in enumerate(caption.splitlines(), 1)]
    public = caption_lines + slide_lines(package)
    sources = []
    for name in SOURCE_FILES:
        path = os.path.join(package, name)
        if os.path.exists(path):
            sources += [(name, n, line) for n, line in enumerate(read(path).splitlines(), 1)]
    story_path = os.path.join(package, 'story.md')
    story = [('story.md', n, line) for n, line in enumerate(read(story_path).splitlines(), 1)] if os.path.exists(story_path) else []
    allowed, refused = legacy_allows(package)
    hits_allow = [refused] if refused else []
    hits = hits_allow + check_caption(caption, allowed)
    hits += check_rhythm(caption)
    if not os.path.exists(story_path):
        # Шаблон 18.1, проверка 4 (владелец 26.10.2026 о слайде катка: «что даёт эта информация
        # пользователю, где наша история?»): пост без story.md собран из описаний кадров.
        hits.append(finding('story.md', 0, 'S1', 'нет story.md: пост собран без нашей истории (шаблон 18.1, проверка 4)'))
    hits += scan(public, voice)
    hits += check_voice_party(package, public + story)
    hits += check_slide_density(package, legacy='F2' in allowed)
    hits += check_sergei_repeat(package, caption)
    hits += scan(public + sources, belarus)
    hits += check_quest_answers(package, public, data_glob)
    hits += check_reel(package)
    hits += check_reel_caption_bytes(package)
    hits += check_reel_titles(package)
    hits += check_checklist(package)
    hits += check_rights(package)
    return hits


def main(argv):
    args = list(argv)
    as_json = '--json' in args
    data_glob = QUEST_DATA_GLOB
    if '--quest-data' in args:
        index = args.index('--quest-data')
        data_glob = args[index + 1] if index + 1 < len(args) else ''
        del args[index:index + 2]
    targets = [a for a in args if a != '--json']
    if len(targets) != 1 or not os.path.isdir(targets[0]) or not data_glob:
        sys.stderr.write('usage: lint-package.py [--json] [--quest-data <glob>] <папка пакета>\n')
        return 2
    try:
        hits = lint_package(targets[0], data_glob=data_glob)
    except (OSError, ValueError, re.error) as error:  # битый spec.json, блок lint-patterns, denylist
        sys.stderr.write('lint-package.py: %s\n' % error)
        return 2
    if as_json:
        print(json.dumps(hits, ensure_ascii=False, indent=2))
    else:
        for h in hits:
            where = h['source'] + (':%d' % h['line'] if h['line'] else '')
            print('%s [%s] %s' % (where, h['rule'], h['message']))
        print('%s: %d находок' % (os.path.basename(os.path.normpath(targets[0])), len(hits)))
    return 1 if hits else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
