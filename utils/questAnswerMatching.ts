// utils/questAnswerMatching.ts
//
// Сопоставление текстового ответа квеста со словарём шага по профилю языка
// контента (#3816). Единственное место, где решается, совпал ли текстовый
// ввод с `exact`/`exact_any`; числовые типы сюда не приходят.
//
// Проходы для каждого профиля (`utils/questAnswerLanguageProfiles.ts`):
//   1. строгое сравнение после нормализации;
//   2. словоформа языка (#1631 для RU/BE, свой набор для UK/PL, число для EN);
//   3. снятие ОДНОГО ведущего служебного слова или количества («от пули»,
//      «dwa putta») и повтор проходов 1–2 и 4 на остатке;
//   4. описка: одна правка в слове от 8 букв, две — от 13 (`typoBudget`);
//   5. уточнение: «X (Y)» или «X czyli Y» принимается, только если ОБЕ части
//      по отдельности проходят 1–4.
//
// Каждый проход только ДОБАВЛЯЕТ принимаемые вводы: строгое совпадение
// принимается всегда, и никакой следующий проход его не отменяет. Обратная
// сторона — ошибка расширения тихая, игрок о лишнем приёме не сообщит.
// Поэтому у каждого прохода есть граница, которую держат стражи
// `__tests__/utils/questAnswerMatching*.test.ts`:
//   - числа и числительные словами не правятся опечаткой и не сводятся
//     словоформой: другое число — другой ответ (`33` не синоним `6`);
//   - снимается только одно ведущее слово, и остаток не может быть числом;
//   - количество не снимается, если число есть в словаре шага (#2853);
//   - перечисление догадок одной строкой не проходит: в уточнении верны обязаны
//     быть обе части, а поиска ответа внутри фразы нет вовсе;
//   - короткое слово (до 8 букв) опечаток не прощает: `камешки` и `кафешки` — разные слова.

import { parseQuestNumber } from '@/utils/questNumericAnswer'
import { UNIVERSAL_QUEST_ANSWER_NORMALIZER } from '@/utils/questAnswerNormalization'
import {
    QUEST_ANSWER_LANGUAGE_PROFILES,
    questAnswerLanguageProfiles,
    type QuestAnswerLanguageProfile,
} from '@/utils/questAnswerLanguageProfiles'

/** С этой длины слово прощает одну описку. */
export const TYPO_ONE_EDIT_MIN_LENGTH = 8
/** С этой длины — две описки. */
export const TYPO_TWO_EDITS_MIN_LENGTH = 13

/**
 * Сколько правок прощается слову словаря данной длины. Бюджет считается для
 * КАЖДОГО слова: на всю фразу он позволил бы заменить короткое слово целиком
 * (`подъемный кран` при `подъемный крюк`, замер 08.12.2026). Порог 8 букв —
 * тоже замер: при 7 одна замена давала другое слово (`камешки` → `кафешки`).
 */
export function typoBudget(word: string): number {
    if (word.length >= TYPO_TWO_EDITS_MIN_LENGTH) return 2
    if (word.length >= TYPO_ONE_EDIT_MIN_LENGTH) return 1
    return 0
}

/**
 * Расстояние Дамерау–Левенштейна (оптимальное выравнивание строк): вставка,
 * удаление, замена и перестановка соседних букв — по одной правке. Считается
 * с отсечкой: всё, что больше `limit`, возвращается как `limit + 1`.
 */
export function boundedEditDistance(a: string, b: string, limit: number): number {
    if (Math.abs(a.length - b.length) > limit) return limit + 1
    let prevPrev: number[] = []
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
    for (let i = 1; i <= a.length; i += 1) {
        const row = [i]
        let rowMin = i
        for (let j = 1; j <= b.length; j += 1) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1
            let value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost)
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                value = Math.min(value, prevPrev[j - 2] + 1)
            }
            row.push(value)
            if (value < rowMin) rowMin = value
        }
        if (rowMin > limit) return limit + 1
        prevPrev = prev
        prev = row
    }
    return Math.min(prev[b.length], limit + 1)
}

/**
 * Числительные всех языков сайта. Ответ сверяется сразу несколькими профилями
 * (язык контента и русский источник), и профиль, не знающий чужого
 * числительного, исправил бы его опечаткой: `pierwszy` → `pierwsza` под русским
 * правилом. Поэтому число — это число на любом языке.
 */
const ALL_NUMERALS: ReadonlySet<string> = new Set(
    Object.values(QUEST_ANSWER_LANGUAGE_PROFILES).flatMap((profile) => [...profile.numerals]),
)
const foldForNumerals = UNIVERSAL_QUEST_ANSWER_NORMALIZER.normalize

const isNumeralWord = (word: string): boolean =>
    ALL_NUMERALS.has(word) || ALL_NUMERALS.has(foldForNumerals(word)) || parseQuestNumber(word) !== null

const hasNumber = (value: string): boolean => /\d/.test(value) || value.split(' ').some(isNumeralWord)

/** Словарь, разобранный на слова для прохода описки; варианты с числом исключены. */
type TypoVariants = readonly (readonly string[])[]

const typoVariantsOf = (variants: readonly string[]): TypoVariants =>
    variants.filter((variant) => !hasNumber(variant)).map((variant) => variant.split(' '))

const matchesWithTypo = (input: string, variants: TypoVariants): boolean => {
    if (variants.length === 0 || hasNumber(input)) return false
    const inputWords = input.split(' ')
    return variants.some((variantWords) => {
        // Описка не склеивает и не разрывает слова: «krzyz muszla» не станет
        // однословным ответом за счёт пробела.
        if (variantWords.length !== inputWords.length) return false
        let edited = false
        const allWithinBudget = variantWords.every((target, i) => {
            const word = inputWords[i]
            if (word === target) return true
            const budget = typoBudget(target)
            if (budget === 0) return false
            edited = true
            return boundedEditDistance(word, target, budget) <= budget
        })
        return allWithinBudget && edited
    })
}

export type QuestTextAnswerOptions = {
    /**
     * В словаре шага есть число, которого нет среди текстовых вариантов
     * (числовой вариант `exact_any`): количество перед ответом не снимается
     * (#2853). Число внутри текстового варианта («две пули») чекер находит сам.
     */
    countsMatter?: boolean
}

/**
 * Одно ведущее служебное слово или количество. Остаток, который сам является
 * количеством («от 6», «и пять»), не снимается; остаток, где число лишь
 * встречается («от 1917 года»), снимается, как до #3816.
 */
export function stripLeadingAnswerWord(
    value: string,
    profile: QuestAnswerLanguageProfile,
    options: QuestTextAnswerOptions = {},
): string {
    const words = value.split(' ')
    if (words.length < 2) return value
    const [first] = words
    const isCount = profile.countWords.has(first) || /^\d+$/.test(first)
    if (!profile.leadingWords.has(first) && !(isCount && !options.countsMatter)) return value
    const rest = words.slice(1).join(' ')
    if (parseQuestNumber(rest) !== null) return value
    return rest
}

type NormalizedMatcher = (normalizedInput: string) => boolean

const createNormalizedMatcher = (
    variants: readonly string[],
    profile: QuestAnswerLanguageProfile,
    options: QuestTextAnswerOptions,
): NormalizedMatcher => {
    const exact = new Set(variants)
    const typoVariants = profile.typos ? typoVariantsOf(variants) : []
    // «две пули» в словаре — количество часть ответа, как и числовой вариант (#2853).
    const stripOptions = { countsMatter: options.countsMatter || variants.some(hasNumber) }
    const core = (value: string): boolean =>
        exact.has(value)
        || (profile.wordForms?.matchesAnyWordForm(value, variants) ?? false)
        || matchesWithTypo(value, typoVariants)
    return (value) => {
        if (!value) return false
        if (core(value)) return true
        const stripped = stripLeadingAnswerWord(value, profile, stripOptions)
        return stripped !== value && core(stripped)
    }
}

const PARENTHESIZED = /^([^()]+)\(([^()]+)\)\s*$/

/**
 * Ответ с уточнением → две части или `null`. Скобки ищутся в сыром вводе
 * (нормализация их снимает), связки — в нормализованном, по границе слов.
 */
export function splitClarification(
    rawInput: string,
    profile: QuestAnswerLanguageProfile,
): [string, string] | null {
    const bracket = PARENTHESIZED.exec(rawInput.trim())
    if (bracket) {
        const outer = profile.normalize(bracket[1])
        const inner = profile.normalize(bracket[2])
        return outer && inner ? [outer, inner] : null
    }
    const normalized = profile.normalize(rawInput)
    for (const connector of profile.clarificationConnectors) {
        const marker = ` ${connector} `
        const at = normalized.indexOf(marker)
        if (at <= 0) continue
        const head = normalized.slice(0, at)
        const tail = normalized.slice(at + marker.length)
        if (head && tail) return [head, tail]
    }
    return null
}

/**
 * Чекер текстового ответа по словарю шага. Словарь нормализуется под каждым
 * профилем один раз, при первом обращении; пустые после нормализации варианты
 * выкидываются — иначе словарь с `"-"` принимал бы любой ввод, схлопнувшийся
 * в пустую строку (аудит прода 06.08.2026).
 */
export function createQuestTextAnswerMatcher(
    rawVariants: readonly string[],
    options: QuestTextAnswerOptions = {},
): (input: string, contentLocale?: string | null) => boolean {
    const cache = new Map<QuestAnswerLanguageProfile, NormalizedMatcher>()
    const matcherFor = (profile: QuestAnswerLanguageProfile): NormalizedMatcher => {
        let matcher = cache.get(profile)
        if (!matcher) {
            const variants = [...new Set(rawVariants.map((v) => profile.normalize(v)).filter((v) => v.length > 0))]
            matcher = createNormalizedMatcher(variants, profile, options)
            cache.set(profile, matcher)
        }
        return matcher
    }

    return (input, contentLocale) => {
        const profiles = questAnswerLanguageProfiles(contentLocale)
        if (profiles.some((profile) => matcherFor(profile)(profile.normalize(input)))) return true
        return profiles.some((profile) => {
            const parts = splitClarification(input, profile)
            if (!parts) return false
            const matcher = matcherFor(profile)
            return parts.every((part) => matcher(part))
        })
    }
}
