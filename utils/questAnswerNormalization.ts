// utils/questAnswerNormalization.ts
//
// Нормализация ответа игрока по языку контента квеста (#2196, решение D6 в
// `openspec/changes/add-quest-content-localization/design.md`).
//
// До #2196 правило было одно — русско-белорусское (`normalize` ниже), и оно
// применялось к любому вводу. Для перевода квеста его мало: «orzel» без
// хвостика у буквы не совпадал с «orzeł», «the eagle» — с «eagle». Теперь
// правило выбирается по локали контента шага из реестра, а локаль без записи
// получает универсальное правило — новый язык не требует ни строки кода.
//
// Реестр не держит собственного перечня языков: ключи типизированы
// `SupportedLocale` из `i18n/config.ts`, и тест сверяет их с
// `SUPPORTED_LOCALES`.
//
// Ответ сверяется под правилом локали контента И под правилом источника
// (`ru`): объединённый словарь шага содержит русские варианты, и русские
// правила (ё→е) под польским нормализатором не применились бы.

import type { SupportedLocale } from '@/i18n/config'

/** Язык, на котором авторы пишут квесты; его правило действует всегда. */
export const QUEST_ANSWER_SOURCE_LOCALE = 'ru'

// Дефис в одном слове сохраняет слитное сравнение («тёмно-синий»).
// В фразе он может обозначать границу слов, как тире.

/**
 * Все знаки, которыми клавиатуры ставят апостроф (#5560): iPhone — «’»,
 * украинская раскладка — «ʼ» или «'», иногда «`» и «´». Вид знака не значим.
 * Снимаются ПЕРВЫМ шагом каждого правила: NFKD превращает «´» в пробел и
 * разрывает слово, а сведение алфавитов видит слово целиком.
 */
export const ANSWER_APOSTROPHES = /['’‘ʼ`´]/g;

/**
 * Остальная незначимая пунктуация (#5561): телефон сам ставит «ёлочки» и
 * “лапки”. Набор один на все правила языков: два списка уже расходились.
 * Дефис и тире сюда не входят, у них своё правило.
 */
export const ANSWER_PUNCTUATION = /[.,;:!?…"„“”«»‹›‚()[\]/]/g;

// Латинские и кириллические буквы, которые выглядят одинаково (#3191).
// Мультиязычная клавиатура телефона подставляет латинскую «i» в белорусское
// «вінцэнт», а глазом слово не отличить. Регистр различаем: заглавная «H»
// похожа на «Н», строчная «h» на «н» — нет, поэтому сведение идёт ДО
// `toLowerCase`.
const LATIN_TO_CYRILLIC: Readonly<Record<string, string>> = {
    a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у',
    A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', I: 'І', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У',
};
const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = Object.fromEntries(
    Object.entries(LATIN_TO_CYRILLIC).map(([latin, cyrillic]) => [cyrillic, latin]),
);
const CYRILLIC_LETTER = /[\u0400-\u04FF\u0500-\u052F]/g;
const LATIN_LETTER = /[A-Za-z\u00C0-\u024F]/g;
// Группа латинских букв со своими комбинируемыми знаками (в т.ч. i + U+0307
// после lower-case турецкой İ). Не захватываем й, ў, ї и их знаки (#5351).
const LATIN_DIACRITIC_CLUSTER = /(?:\p{Script=Latin}[\u0300-\u036f]*)+/gu;
/** Слово из букв обоих алфавитов; дефис и пробел — границы («SPA-центр» не слово-подменыш). */
const MIXED_SCRIPT_WORD = /[A-Za-z\u00C0-\u024F\u0400-\u04FF\u0500-\u052F]+/g;

/**
 * Слово, где алфавиты перемешаны, сводится к алфавиту большинства его букв:
 * «вiнцэнт» (латинская i) → «вінцэнт», «flеur» (кириллическая е) → «fleur».
 * Слово одного алфавита не меняется, поэтому «cat» и «pizza» остаются как есть.
 * Ничья — к кириллице, языку источника квестов.
 */
function foldToMajorityScript(word: string): string {
    const cyrillic = word.match(CYRILLIC_LETTER)?.length ?? 0;
    const latin = word.match(LATIN_LETTER)?.length ?? 0;
    if (!cyrillic || !latin) return word;
    const table = cyrillic >= latin ? LATIN_TO_CYRILLIC : CYRILLIC_TO_LATIN;
    let folded = '';
    for (const letter of word) folded += table[letter] ?? letter;
    return folded;
}

/**
 * Нормализация ответа (дублирует логику из data файлов).
 * Косметика обеих сторон сравнения: буквы-подменыши в слове смешанного
 * алфавита (#3191), регистр, пробелы, пунктуация, «ё»→«е», белорусские
 * «і»→«и» и «э»→«е», служебное «ад»→«от» (#1927). Не стеммер.
 *
 * Правило локалей `ru`/`be`; через правило источника действует для ответа
 * на любом языке. Цепочку зеркалит `scripts/lib/questAnswerNormalize.js`
 * — паритет сторожит `__tests__/scripts/scanQuestAnswerReachability.test.ts`.
 */
export function normalize(s: string): string {
    return s
        .replace(ANSWER_APOSTROPHES, '')
        .replace(MIXED_SCRIPT_WORD, foldToMajorityScript)
        .toLowerCase()
        .replace(LATIN_DIACRITIC_CLUSTER, stripLatinDiacritics)
        .replace(/[–—]/g, ' ')
        .replace(/-/g, /\S\s+\S/.test(s) ? ' ' : '')
        .replace(ANSWER_PUNCTUATION, '')
        .replace(/\s+/g, ' ')
        .replace(/ё/g, 'е')
        .replace(/і/g, 'и')
        .replace(/э/g, 'е')
        .replace(/(^| )ад(?= |$)/g, '$1от')
        .trim();
}

export type QuestAnswerNormalizer = {
    /** Симметричная косметика: применяется и к вводу, и к эталону. */
    normalize: (value: string) => string;
};

const COMBINING_MARKS = /[̀-ͯ]/g;

// Буквы, которые NFKD не раскладывает на «база + знак».
const UNDECOMPOSABLE_LETTERS: Readonly<Record<string, string>> = {
    ł: 'l',
    ø: 'o',
    đ: 'd',
    ı: 'i',
    ß: 'ss',
    æ: 'ae',
    œ: 'oe',
};
const UNDECOMPOSABLE_PATTERN = new RegExp(`[${Object.keys(UNDECOMPOSABLE_LETTERS).join('')}]`, 'g');

const collapse = (value: string): string =>
    value
        .toLowerCase()
        .replace(ANSWER_APOSTROPHES, '')
        .replace(/[–—]/g, ' ')
        .replace(/-/g, /\S\s+\S/.test(value) ? ' ' : '')
        .replace(ANSWER_PUNCTUATION, '')
        .replace(/\s+/g, ' ')
        .trim();

const stripDiacritics = (value: string): string => {
    const folded = value.replace(UNDECOMPOSABLE_PATTERN, (letter) => UNDECOMPOSABLE_LETTERS[letter] ?? letter);
    try {
        return folded.normalize('NFKD').replace(COMBINING_MARKS, '');
    } catch {
        // Движок без Unicode-нормализации: остаются явные замены выше.
        return folded;
    }
};

// Правила кириллических локалей используют ту же косметику только для
// латиницы; без Unicode normalize оставляем прежнее поведение.
function stripLatinDiacritics(value: string): string {
    return typeof value.normalize === 'function' ? stripDiacritics(value) : value;
}

/** Универсальное правило: регистр, пунктуация, пробелы, диакритика. */
const universalNormalize = (value: string): string =>
    collapse(stripDiacritics(value.toLowerCase().replace(ANSWER_APOSTROPHES, '')));

const ENGLISH_ARTICLE = /^(the|an|a) (?=\S)/;

const SOURCE_NORMALIZER: QuestAnswerNormalizer = { normalize };

export const UNIVERSAL_QUEST_ANSWER_NORMALIZER: QuestAnswerNormalizer = { normalize: universalNormalize };

/** Собственные правила языков. Локаль без записи получает универсальное. */
export const QUEST_ANSWER_NORMALIZERS: Readonly<Partial<Record<SupportedLocale, QuestAnswerNormalizer>>> = {
    ru: SOURCE_NORMALIZER,
    be: SOURCE_NORMALIZER,
    // Апостроф снимает `collapse`; ґ→г.
    uk: { normalize: (value) => collapse(value).replace(LATIN_DIACRITIC_CLUSTER, stripLatinDiacritics).replace(/ґ/g, 'г') },
    pl: UNIVERSAL_QUEST_ANSWER_NORMALIZER,
    en: { normalize: (value) => universalNormalize(value).replace(ENGLISH_ARTICLE, '') },
};

/** Правило локали контента; `pl-PL` → `pl`, неизвестная локаль → универсальное. */
export function resolveQuestAnswerNormalizer(locale?: string | null): QuestAnswerNormalizer {
    const language = String(locale ?? QUEST_ANSWER_SOURCE_LOCALE).trim().toLowerCase().split(/[-_]/)[0];
    return Object.prototype.hasOwnProperty.call(QUEST_ANSWER_NORMALIZERS, language)
        ? QUEST_ANSWER_NORMALIZERS[language as SupportedLocale]!
        : UNIVERSAL_QUEST_ANSWER_NORMALIZER;
}

/** Нормализация ответа под правилом локали. */
export function normalizeQuestAnswer(input: string, locale?: string | null): string {
    return resolveQuestAnswerNormalizer(locale).normalize(input);
}
