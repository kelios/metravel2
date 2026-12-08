// utils/questAnswerLanguageProfiles.ts
//
// Языковые профили проверки текстового ответа квеста (#3816).
//
// До #3816 особенности языка знало только русско-белорусское правило: падежи
// (#1631) и ведущее «от/и» (#1927). Польский, украинский и английский квесты
// сравнивали ответ дословно, поэтому 08.12.2026 польская группа на квесте 250
// получила 13 отказов на верные ответы: `muszlę św. Jakuba` при словаре
// `muszla św. Jakuba`, `dwa putta`, `putta (aniołki)`, `krucifiks`.
//
// Профиль собирает всё, чем язык отличается, в одном месте:
//   - `normalize` — симметричная косметика (`utils/questAnswerNormalization.ts`);
//   - `wordForms` — правило словоформы: окончания своего словоизменения или,
//     для английского, единственное и множественное число;
//   - `leadingWords` / `countWords` — одно ведущее служебное слово или
//     количество, которое игрок ставит перед ответом («от пули», «dwa putta»);
//   - `clarificationConnectors` — связка ответа с уточнением («X czyli Y»);
//   - `numerals` — числительные словами: с ними работает только строгое
//     сравнение, другое число — другой ответ;
//   - `typos` — допускает ли язык описку в длинном ответе.
//
// Как профиль применяется — `utils/questAnswerMatching.ts`. Новый язык сайта
// без записи здесь получает универсальный профиль: дословное сравнение без
// диакритики плюс опечатки; тест сверяет реестр с `SUPPORTED_LOCALES`.

import type { SupportedLocale } from '@/i18n/config'
import {
    MAX_ENDING_LENGTH,
    MIN_COMMON_PREFIX,
    MIN_WORD_LENGTH,
    RU_BE_WORD_FORM_RULE,
    createEndingWordFormRule,
    createWordFormMatcher,
    type SingleWordFormRule,
    type WordFormMatcher,
} from '@/utils/questAnswerMorphology'
import {
    QUEST_ANSWER_NORMALIZERS,
    QUEST_ANSWER_SOURCE_LOCALE,
    UNIVERSAL_QUEST_ANSWER_NORMALIZER,
} from '@/utils/questAnswerNormalization'

export type QuestAnswerLanguageProfile = {
    /** Код профиля для отладки и тестов. */
    id: string
    normalize: (value: string) => string
    /** Правило словоформы или `null`, если у языка его нет. */
    wordForms: WordFormMatcher | null
    /** Ведущее служебное слово, снимаемое перед ответом («от пули», «od kul»). */
    leadingWords: ReadonlySet<string>
    /**
     * Количество перед ответом («dwa putta», «two angels»). Снимается, только если
     * в словаре шага нет чисел: там количество и есть ответ (#2853).
     * Список свой, а не `parseQuestNumber`: тот не знает собирательных и
     * «оба» (`dwoje`, `oba`, `обидва`, `both`) и свёрнутых форм профиля
     * (`piec` после снятия диакритики) — проверено 08.12.2026.
     */
    countWords: ReadonlySet<string>
    /** Связки «ответ — уточнение» в нормализованной записи. */
    clarificationConnectors: readonly string[]
    /** Числительные словами в нормализованной записи (порядковые и количественные). */
    numerals: ReadonlySet<string>
    /** Допуск описки в длинном ответе (`utils/questAnswerMatching.ts` → `typoBudget`). */
    typos: boolean
}

const words = (source: string): ReadonlySet<string> => new Set(source.split(' ').filter(Boolean))

// ── RU / BE ─────────────────────────────────────────────────────────────────
// Нормализация общая (і→и, э→е, «ад»→«от»), поэтому и профиль общий: слова
// ниже записаны уже в нормализованном виде.

const RU_BE_COUNTS =
    'два две три четыре пять шесть семь восемь девять десять оба обе ' +
    'дзве тры чатыры пяць шесць абодва абедзве'
const RU_BE_ORDINALS =
    'первый первая первое второй вторая второе третий третья третье четвертый четвертая ' +
    'пятый пятая шестой шестая седьмой седьмая восьмой восьмая девятый девятая десятый десятая ' +
    'перши першая други другая трети трецяя чацверты чацвертая пяты пятая'

const RU_BE_PROFILE: QuestAnswerLanguageProfile = {
    id: 'ru-be',
    normalize: QUEST_ANSWER_NORMALIZERS.ru!.normalize,
    wordForms: createWordFormMatcher(RU_BE_WORD_FORM_RULE),
    // «от/и» — #1927; количество — #3816 («две пули» при словаре «пули»).
    leadingWords: words('от и'),
    countWords: words(RU_BE_COUNTS),
    clarificationConnectors: ['то есть', 'иначе говоря', 'гета значыць'],
    numerals: words(`${RU_BE_COUNTS} ${RU_BE_ORDINALS} один одна одно адзин адна адно`),
    typos: true,
}

// ── UK ──────────────────────────────────────────────────────────────────────
// Нормализация украинская: і, ї, є остаются буквами, апостроф снят, ґ→г.

const UK_ENDINGS: ReadonlySet<string> = new Set([
    '',
    // іменники
    'а', 'я', 'и', 'і', 'ї', 'у', 'ю', 'е', 'є', 'о', 'ь',
    'ою', 'ею', 'єю', 'ом', 'ем', 'єм', 'ам', 'ям', 'ах', 'ях', 'ів', 'їв', 'ей',
    'ами', 'ями',
    // прикметники
    'ий', 'ій', 'ої', 'ей', 'им', 'ім', 'их', 'іх', 'ого', 'ому', 'ими', 'іми',
])

const UK_COUNTS = 'два дві три чотири пять шість сім вісім девять десять обидва обидві'
const UK_ORDINALS =
    'перший перша перше другий друга друге третій третя третє четвертий четверта ' +
    'пятий пята шостий шоста сьомий сьома восьмий восьма девятий девята десятий десята'
const UK_NUMERALS = words(`${UK_COUNTS} ${UK_ORDINALS} один одна одне`)

const UK_PROFILE: QuestAnswerLanguageProfile = {
    id: 'uk',
    normalize: QUEST_ANSWER_NORMALIZERS.uk!.normalize,
    wordForms: createWordFormMatcher(createEndingWordFormRule({
        endings: UK_ENDINGS,
        numerals: UK_NUMERALS,
        minWordLength: MIN_WORD_LENGTH,
        minCommonPrefix: MIN_COMMON_PREFIX,
        maxEndingLength: MAX_ENDING_LENGTH,
        // Беглий голосний: «замочок» → «замочка», «хлопець» → «хлопця».
        fleetingVowelStem: (word) => {
            const match = /^(.{2,}?)(?:о|е)(к)$/.exec(word) ?? /^(.{2,}?)е(ць)$/.exec(word)
            if (!match) return null
            return match[2] === 'ць' ? `${match[1]}ц` : match[1] + match[2]
        },
    })),
    leadingWords: words('від і й'),
    countWords: words(UK_COUNTS),
    clarificationConnectors: ['тобто', 'інакше кажучи'],
    numerals: UK_NUMERALS,
    typos: true,
}

// ── PL ──────────────────────────────────────────────────────────────────────
// Нормализация снимает диакритику (ą→a, ę→e, ó→o, ł→l, ś/ć/ń/ź/ż без знака),
// поэтому окончания записаны без неё: `muszlę` → `muszle`, `aniołków` → `aniolkow`.

const PL_ENDINGS: ReadonlySet<string> = new Set([
    '',
    // rzeczowniki
    'a', 'e', 'i', 'y', 'o', 'u', 'ie', 'ia', 'iu', 'io',
    'em', 'om', 'ow', 'mi', 'iem', 'ach', 'ami', 'iom',
    // przymiotniki
    'ego', 'emu', 'ej', 'ym', 'im', 'ych', 'ich', 'ymi', 'imi',
])

const PL_COUNTS = 'dwa dwie dwoje trzy troje cztery czworo piec szesc siedem osiem dziewiec dziesiec oba obie obydwa obydwie'
const PL_ORDINALS =
    'pierwszy pierwsza pierwsze drugi druga drugie trzeci trzecia trzecie czwarty czwarta czwarte ' +
    'piaty piata piate szosty szosta siodmy siodma osmy osma dziewiaty dziewiata dziesiaty dziesiata'
const PL_NUMERALS = words(`${PL_COUNTS} ${PL_ORDINALS} jeden jedna jedno`)

const PL_PROFILE: QuestAnswerLanguageProfile = {
    id: 'pl',
    normalize: QUEST_ANSWER_NORMALIZERS.pl!.normalize,
    wordForms: createWordFormMatcher(createEndingWordFormRule({
        endings: PL_ENDINGS,
        numerals: PL_NUMERALS,
        minWordLength: MIN_WORD_LENGTH,
        minCommonPrefix: MIN_COMMON_PREFIX,
        maxEndingLength: MAX_ENDING_LENGTH,
        // Ruchome e: `aniołek` → `aniołka`, `kwiatek` → `kwiatka`, `chłopiec` → `chłopca`.
        fleetingVowelStem: (word) => {
            const match = /^(.{2,}?)(?:ie|e)(k|c)$/.exec(word)
            return match ? match[1] + match[2] : null
        },
    })),
    leadingWords: words('od i'),
    countWords: words(PL_COUNTS),
    clarificationConnectors: ['czyli', 'tzn', 'to jest', 'inaczej mowiac'],
    numerals: PL_NUMERALS,
    typos: true,
}

// ── EN ──────────────────────────────────────────────────────────────────────
// Падежей нет; словоформа — единственное и множественное число.

const EN_NUMERALS = words(
    'one two three four five six seven eight nine ten both ' +
    'first second third fourth fifth sixth seventh eighth ninth tenth',
)

/** `angels` → `angel`, `crosses` → `cross`, `cities` → `city`, `wolves` → `wolf`. */
export const singularizeEnglish = (word: string): string => {
    if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
    if (word.length > 4 && word.endsWith('ves')) return `${word.slice(0, -3)}f`
    if (/(?:ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2)
    if (word.endsWith('fe')) return `${word.slice(0, -2)}f`
    if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1)
    return word
}

const EN_WORD_FORM_RULE: SingleWordFormRule = (input, variant) => {
    if (input === variant) return true
    if (input.length < MIN_WORD_LENGTH || variant.length < MIN_WORD_LENGTH) return false
    if (/\d/.test(input) || /\d/.test(variant)) return false
    if (EN_NUMERALS.has(input) || EN_NUMERALS.has(variant)) return false
    return singularizeEnglish(input) === singularizeEnglish(variant)
}

const EN_PROFILE: QuestAnswerLanguageProfile = {
    id: 'en',
    normalize: QUEST_ANSWER_NORMALIZERS.en!.normalize,
    wordForms: createWordFormMatcher(EN_WORD_FORM_RULE),
    leadingWords: words('and'),
    countWords: words('two three four five six seven eight nine ten both'),
    clarificationConnectors: ['ie', 'that is', 'aka', 'in other words'],
    numerals: EN_NUMERALS,
    typos: true,
}

// ── Универсальный ───────────────────────────────────────────────────────────

const UNIVERSAL_PROFILE: QuestAnswerLanguageProfile = {
    id: 'universal',
    normalize: UNIVERSAL_QUEST_ANSWER_NORMALIZER.normalize,
    wordForms: null,
    leadingWords: new Set(),
    countWords: new Set(),
    clarificationConnectors: [],
    numerals: new Set(),
    typos: true,
}

/** Профили языков сайта. Ключи типизированы `SupportedLocale`. */
export const QUEST_ANSWER_LANGUAGE_PROFILES: Readonly<Record<SupportedLocale, QuestAnswerLanguageProfile>> = {
    ru: RU_BE_PROFILE,
    be: RU_BE_PROFILE,
    uk: UK_PROFILE,
    pl: PL_PROFILE,
    en: EN_PROFILE,
}

/** Профиль локали контента; `pl-PL` → `pl`, неизвестная локаль → универсальный. */
export function resolveQuestAnswerLanguageProfile(locale?: string | null): QuestAnswerLanguageProfile {
    const language = String(locale ?? QUEST_ANSWER_SOURCE_LOCALE).trim().toLowerCase().split(/[-_]/)[0]
    return Object.prototype.hasOwnProperty.call(QUEST_ANSWER_LANGUAGE_PROFILES, language)
        ? QUEST_ANSWER_LANGUAGE_PROFILES[language as SupportedLocale]
        : UNIVERSAL_PROFILE
}

// Прежнее совпадение составных слов: «северо-запад» и «северозапад».
const COMPOUND_PROFILES = new Map<QuestAnswerLanguageProfile, QuestAnswerLanguageProfile>(
    [UNIVERSAL_PROFILE, ...Object.values(QUEST_ANSWER_LANGUAGE_PROFILES)].map((profile) => [
        profile,
        { ...profile, id: `${profile.id}+compound`, normalize: (value: string) => profile.normalize(value.replace(/[–—-]/g, '')) },
    ]),
)

const SOURCE_PROFILE = QUEST_ANSWER_LANGUAGE_PROFILES.ru

/**
 * Профили, по которым проверяется ответ шага: язык контента и язык источника
 * `ru` — объединённый словарь шага содержит русские варианты (#2196), — плюс
 * их варианты со слитными составными словами.
 */
export function questAnswerLanguageProfiles(contentLocale?: string | null): readonly QuestAnswerLanguageProfile[] {
    const content = resolveQuestAnswerLanguageProfile(contentLocale)
    const base = content === SOURCE_PROFILE ? [SOURCE_PROFILE] : [content, SOURCE_PROFILE]
    return [...base, ...base.map((profile) => COMPOUND_PROFILES.get(profile)!)]
}
