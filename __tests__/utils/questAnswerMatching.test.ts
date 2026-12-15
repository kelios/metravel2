/**
 * #3816: проверка текстового ответа по профилю языка контента.
 *
 * Два направления, и оба обязательны. Положительные пары — верные ответы,
 * которые игроки реально писали и получали отказ (квест 250, 08.12.2026, и
 * их аналоги на других языках). Отрицательные — неверные ответы, которые
 * профиль НЕ имеет права принять: ошибка расширения тихая, игрок о лишнем
 * приёме не сообщит, поэтому граница каждого прохода закреплена здесь.
 */
import { SUPPORTED_LOCALES } from '@/i18n/config'
import { buildAnswerChecker } from '@/utils/questAdapters'
import {
  QUEST_ANSWER_LANGUAGE_PROFILES,
  resolveQuestAnswerLanguageProfile,
} from '@/utils/questAnswerLanguageProfiles'
import {
  TYPO_ONE_EDIT_MIN_LENGTH,
  TYPO_TWO_EDITS_MIN_LENGTH,
  boundedEditDistance,
  typoBudget,
} from '@/utils/questAnswerMatching'

const exactAny = (...variants: string[]) => buildAnswerChecker('exact_any', JSON.stringify(variants))

type Case = [locale: string, dictionary: string[], input: string]

describe('реестр языковых профилей', () => {
  it('у каждого языка сайта свой профиль', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(QUEST_ANSWER_LANGUAGE_PROFILES[locale]).toBeDefined()
    }
    expect(Object.keys(QUEST_ANSWER_LANGUAGE_PROFILES).sort()).toEqual([...SUPPORTED_LOCALES].sort())
  })

  it('регион и неизвестный язык разрешаются предсказуемо', () => {
    expect(resolveQuestAnswerLanguageProfile('pl-PL')).toBe(QUEST_ANSWER_LANGUAGE_PROFILES.pl)
    expect(resolveQuestAnswerLanguageProfile(undefined)).toBe(QUEST_ANSWER_LANGUAGE_PROFILES.ru)
    expect(resolveQuestAnswerLanguageProfile('de').id).toBe('universal')
  })

  it('у каждого языка, кроме универсального, есть словоформа, служебные слова и количество', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const profile = QUEST_ANSWER_LANGUAGE_PROFILES[locale]
      expect(profile.wordForms).not.toBeNull()
      expect(profile.countWords.size).toBeGreaterThan(0)
      expect(profile.clarificationConnectors.length).toBeGreaterThan(0)
    }
  })
})

describe('верный ответ в форме игрока принимается', () => {
  const accepted: Case[] = [
    // PL — квест 250, 08.12.2026: все эти вводы получили отказ.
    ['pl', ['muszla św. Jakuba'], 'muszlę św. Jakuba'],
    ['pl', ['muszla świętego Jakuba'], 'muszlę świętego Jakuba'],
    ['pl', ['aniołki', 'putta'], 'dwa putta'],
    ['pl', ['aniołki', 'putta'], 'dwa aniołki'],
    ['pl', ['aniołki', 'putta'], 'putta (aniołki)'],
    ['pl', ['aniołki', 'putta'], 'putta czyli aniołki'],
    ['pl', ['dzieci'], 'dziećmi'],
    ['pl', ['krucyfiks'], 'krucifiks'],
    ['pl', ['krucyfiks'], 'krucyfis'],
    ['pl', ['aniołek'], 'aniołków'],
    ['pl', ['chłopiec'], 'chłopca'],
    ['pl', ['ognista kula'], 'ognistą kulę'],
    // UK
    ['uk', ['хлопець'], 'хлопця'],
    ['uk', ['ангели'], 'ангел'],
    ['uk', ['ангел'], 'два ангели'],
    ['uk', ['мушля', 'черепашка'], 'мушля (черепашка)'],
    ['uk', ['мушля', 'черепашка'], 'мушля тобто черепашка'],
    ['uk', ['розпʼяття'], 'розпяттям'],
    // EN
    ['en', ['angel'], 'angels'],
    ['en', ['cross'], 'crosses'],
    ['en', ['city'], 'cities'],
    ['en', ['wolf'], 'wolves'],
    ['en', ['lion'], 'two lions'],
    ['en', ['crucifix', 'cross'], 'crucifix (cross)'],
    ['en', ['crucifix'], 'crusifix'],
    // RU / BE — прежнее поведение (#1631, #1927) и новое
    ['ru', ['пули'], 'пуля'],
    ['ru', ['пули'], 'от пули'],
    ['ru', ['пуля'], 'две пули'],
    ['ru', ['обломок'], 'три обломка'],
    ['ru', ['ракушка', 'раковина'], 'ракушка (раковина)'],
    ['ru', ['ракушка', 'раковина'], 'ракушка то есть раковина'],
    ['ru', ['бирюзовая'], 'бирюзованя'],
    ['be', ['куля'], 'дзве кулі'],
    ['be', ['папараць кветка'], 'папараць кветкі'],
  ]

  it.each(accepted)('[%s] словарь %j принимает «%s»', (locale, dictionary, input) => {
    expect(exactAny(...dictionary)(input, locale)).toBe(true)
  })

  it('текстовый exact проверяется тем же профилем', () => {
    expect(buildAnswerChecker('exact', 'muszla św. Jakuba')('muszlę św. Jakuba', 'pl')).toBe(true)
  })
})

describe('неверный ответ отклоняется', () => {
  const rejected: Case[] = [
    // PL — неверные ответы реальных игроков квеста 250 (точки 8 и 9), 08.12.2026.
    ['pl', ['muszla', 'muszla św. Jakuba'], 'gwiazda'],
    ['pl', ['muszla', 'muszla św. Jakuba'], 'kolumna maryjna'],
    ['pl', ['muszla', 'muszla św. Jakuba'], 'łacina'],
    ['pl', ['muszla', 'muszla św. Jakuba'], 'mdcc'],
    ['pl', ['ognista kula', 'kula'], 'jajo'],
    ['pl', ['ognista kula', 'kula'], 'niebo'],
    // перечисление догадок одной строкой
    ['pl', ['muszla'], 'muszla gwiazda'],
    ['pl', ['muszla'], 'gwiazda (muszla)'],
    ['pl', ['muszla'], 'muszla czyli gwiazda'],
    ['ru', ['ракушка'], 'ракушка звезда'],
    ['ru', ['ракушка'], 'звезда (ракушка)'],
    // короткое слово опечаток не прощает
    ['pl', ['kula'], 'kola'],
    ['ru', ['кафешки'], 'камешки'],
    ['ru', ['подъемный крюк'], 'подъемный кран'],
    ['en', ['part'], 'party'],
    ['en', ['kitchen'], 'kittens'],
    // числа и числительные — другой ответ, а не форма или описка
    ['pl', ['pierwsza'], 'pierwszy'],
    ['ru', ['пять'], 'пятый'],
    ['en', ['three'], 'thre'],
    ['ru', ['восемнадцать'], 'восемьнадцать'],
    // разные слова с общим началом
    ['uk', ['черепашка'], 'черепаха'],
    ['pl', ['kot'], 'koty kota'],
  ]

  it.each(rejected)('[%s] словарь %j отклоняет «%s»', (locale, dictionary, input) => {
    expect(exactAny(...dictionary)(input, locale)).toBe(false)
  })

  it('количество не снимается, когда в словаре есть число: оно и есть ответ (#2853)', () => {
    const check = exactAny('2', 'putta')
    expect(check('dwa', 'pl')).toBe(true)
    expect(check('putta', 'pl')).toBe(true)
    expect(check('trzy putta', 'pl')).toBe(false)
    expect(check('dwa putta', 'pl')).toBe(false)
  })

  it('количество в текстовом варианте словаря — тоже число (#2853)', () => {
    const check = exactAny('пули', 'две пули')
    expect(check('пули', 'ru')).toBe(true)
    expect(check('две пули', 'ru')).toBe(true)
    expect(check('три пули', 'ru')).toBe(false)
    expect(exactAny('putta', 'dwa putta')('trzy putta', 'pl')).toBe(false)
  })

  it('снимается только одно ведущее слово, и не до пустого или числового остатка', () => {
    expect(exactAny('putta')('dwa dwa putta', 'pl')).toBe(false)
    expect(exactAny('putta')('dwa', 'pl')).toBe(false)
    expect(exactAny('пули')('от 6', 'ru')).toBe(false)
    expect(exactAny('пули')('пять 6', 'ru')).toBe(false)
  })

  it('служебное слово перед ответом с числом снимается, как до #3816 (#1927)', () => {
    expect(exactAny('1917 года', 'революция')('от 1917 года', 'ru')).toBe(true)
    expect(exactAny('лев', 'два льва')('и два льва', 'ru')).toBe(true)
    expect(exactAny('одно окно', 'окно')('и одно окно', 'ru')).toBe(true)
    expect(exactAny('пятый')('и пятый', 'ru')).toBe(true)
  })
})

describe('границы допуска опечатки', () => {
  it('бюджет по длине слова', () => {
    expect(typoBudget('x'.repeat(TYPO_ONE_EDIT_MIN_LENGTH - 1))).toBe(0)
    expect(typoBudget('x'.repeat(TYPO_ONE_EDIT_MIN_LENGTH))).toBe(1)
    expect(typoBudget('x'.repeat(TYPO_TWO_EDITS_MIN_LENGTH - 1))).toBe(1)
    expect(typoBudget('x'.repeat(TYPO_TWO_EDITS_MIN_LENGTH))).toBe(2)
  })

  it('порог одной правки держится на границе: 7 букв — нет, 8 — да', () => {
    // «katedra» — 7 букв, «kamienica» — 9; в обоих одна замена.
    expect(exactAny('katedra')('katadra', 'pl')).toBe(false)
    expect(exactAny('kamienica')('kamienika', 'pl')).toBe(true)
  })

  it('порог двух правок: 12 букв — одна, 13 — две', () => {
    expect(exactAny('przedmiescie')('przedmjeszcie', 'pl')).toBe(false)
    expect(exactAny('przedmiesciem')('przedmjeszciem', 'pl')).toBe(true)
  })

  it('расстояние Дамерау–Левенштейна: перестановка соседних — одна правка, отсечка по пределу', () => {
    expect(boundedEditDistance('krucyfiks', 'krucyfiks', 1)).toBe(0)
    expect(boundedEditDistance('krucyfiks', 'kruycfiks', 1)).toBe(1)
    expect(boundedEditDistance('krucyfiks', 'krucifiks', 1)).toBe(1)
    expect(boundedEditDistance('krucyfiks', 'krucyfis', 1)).toBe(1)
    expect(boundedEditDistance('krucyfiks', 'kaktus', 2)).toBe(3)
  })
})

// #4238 rollout samples. Check the same strings against the server's
// matches_answer without published variants before switching the public API.
it.each([
  ['ru', 'пули', 'пуля', 'бирюзовая', 'бирюзованя'],
  ['be', 'папараць кветка', 'папараць кветкі', 'папараць', 'папаряць'],
  ['uk', 'хлопець', 'хлопця', 'скульптура', 'скульптюра'],
  ['pl', 'chłopiec', 'chłopca', 'krucyfiks', 'krucifiks'],
  ['en', 'angel', 'angels', 'crucifix', 'crusifix'],
])('legacy %s accepts both an inflection and a typo', (locale, noun, form, word, typo) => {
  expect(exactAny(noun)(form, locale)).toBe(true)
  expect(exactAny(word)(typo, locale)).toBe(true)
})
