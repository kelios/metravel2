import fs from 'node:fs'
import path from 'node:path'

// Catalog quality covers SSG-only resources too (#2399): SSG prints them.
import { catalogResources as resources } from '@/i18n/ssgResources'
import type { TranslationKey } from '@/i18n/resources'
import { getFixedTranslator, hasTranslation, translate, translatePlural } from '@/i18n/translate'

const SOURCE_ROOTS = [
  'api',
  'app',
  'components',
  'config',
  'constants',
  'context',
  'hooks',
  'screens',
  'services',
  'stores',
  'utils',
]

const walk = (directory: string): string[] => {
  if (!fs.existsSync(directory)) return []
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name)
    if (entry.isDirectory()) return walk(absolute)
    return /\.(?:js|jsx|ts|tsx)$/.test(entry.name) ? [absolute] : []
  })
}

describe('i18n resources', () => {
  it('keeps every Russian namespace populated with non-empty strings', () => {
    for (const [namespace, entries] of Object.entries(resources.ru)) {
      expect(Object.keys(entries).length).toBeGreaterThan(0)
      for (const [key, value] of Object.entries(entries)) {
        expect(`${namespace}:${key}`).not.toContain('undefined')
        expect(typeof value).toBe('string')
        expect(value.trim()).not.toBe('')
      }
    }
  })

  it('keeps every locale structurally identical to the Russian source contract', () => {
    const baseline = resources.ru
    const baselineNamespaces = Object.keys(baseline).sort()

    for (const [locale, localeResources] of Object.entries(resources)) {
      expect({ locale, namespaces: Object.keys(localeResources).sort() }).toEqual({
        locale,
        namespaces: baselineNamespaces,
      })

      for (const namespace of baselineNamespaces) {
        const typedNamespace = namespace as keyof typeof baseline
        expect(Object.keys(localeResources[typedNamespace]).sort()).toEqual(
          Object.keys(baseline[typedNamespace]).sort(),
        )
      }
    }
  })

  it('asks for a place type in the English map filters (#3892)', () => {
    const key = 'map:components.MapPage.FiltersPanelRadiusSection.utochnite_tip_mest_f710a5c5'
    expect(getFixedTranslator('en')(key)).toBe('Choose a place type')
  })

  it.each([
    ['uk', 'Скасувати'],
    ['be', 'Скасаваць'],
  ] as const)('uses the %s verb for cancel actions across every namespace (#2064)', (locale, expected) => {
    const fixedTranslate = getFixedTranslator(locale)
    const cancelKeys: TranslationKey[] = []
    for (const [namespace, entries] of Object.entries(resources.ru)) {
      for (const [key, value] of Object.entries(entries)) {
        // «Отмена » с хвостовым пробелом (MessageBubble) — та же подпись кнопки.
        if (value.trim() === 'Отмена') cancelKeys.push(`${namespace}:${key}` as TranslationKey)
      }
    }

    // #2360: ConfirmDialog, MessageBubble and the other identical buttons share it.
    expect(cancelKeys).toContain('common:action.cancel')
    for (const key of cancelKeys) {
      expect({ key, value: fixedTranslate(key) }).toEqual({ key, value: expected })
    }
  })

  // #2126: «печать» в смысле печати документа переводили как штамп — «Quest stamp»,
  // «Znaczek poszukiwania». Контроль по русскому значению во всех ключах, как у #2064.
  it('translates printing as printing, not as a stamp (#2126)', () => {
    const printKey = 'quests:components.quests.questWizardShell.pechat_kvesta_f66c15e3' as TranslationKey
    expect({
      ru: getFixedTranslator('ru')(printKey),
      be: getFixedTranslator('be')(printKey),
      uk: getFixedTranslator('uk')(printKey),
      pl: getFixedTranslator('pl')(printKey),
      en: getFixedTranslator('en')(printKey),
    }).toEqual({
      ru: 'Печать квеста',
      be: 'Друк квэста',
      uk: 'Друк квесту',
      pl: 'Wydrukuj quest',
      en: 'Print quest',
    })

    const printing = /[Пп]ечат|[Рр]аспечат/
    const notPrinting = /впечатл|отпечат/i
    const forbidden = { en: /\b(?:stamp|seal)/i, pl: /znaczek|pieczęć|pieczec|stempel/i } as const
    const printKeys: TranslationKey[] = []
    for (const [namespace, entries] of Object.entries(resources.ru)) {
      for (const [key, value] of Object.entries(entries)) {
        if (printing.test(value) && !notPrinting.test(value)) {
          printKeys.push(`${namespace}:${key}` as TranslationKey)
        }
      }
    }

    expect(printKeys).toContain(printKey)
    for (const locale of ['en', 'pl'] as const) {
      const fixedTranslate = getFixedTranslator(locale)
      const offenders = printKeys
        .map((key) => ({ key, value: fixedTranslate(key) }))
        .filter(({ value }) => forbidden[locale].test(value))
      expect({ locale, offenders }).toEqual({ locale, offenders: [] })
    }
  })

  it('preserves interpolation placeholders in every translation', () => {
    const placeholderPattern = /\{\{\s*([^}\s]+)\s*\}\}/g
    const placeholders = (value: string) =>
      [...value.matchAll(placeholderPattern)].map((match) => match[1]).sort()

    for (const locale of ['be', 'uk', 'pl', 'en'] as const) {
      for (const [namespace, entries] of Object.entries(resources.ru)) {
        const translatedEntries = resources[locale][namespace as keyof typeof resources.ru]
        for (const [key, sourceValue] of Object.entries(entries)) {
          expect({ locale, namespace, key, placeholders: placeholders(translatedEntries[key as keyof typeof translatedEntries]) }).toEqual({
            locale,
            namespace,
            key,
            placeholders: placeholders(sourceValue),
          })
        }
      }
    }
  })

  it('ships translated Polish and English catalogs without Russian UI residue', () => {
    const executableStylePattern = /(?:^|\n)\s*[.#][\w.{#-][^\n{]*\{|(?:^|\n)\s*@(?:media|supports|keyframes)\b/
    for (const locale of ['pl', 'en'] as const) {
      const residue: string[] = []
      for (const [namespace, entries] of Object.entries(resources[locale])) {
        for (const [key, value] of Object.entries(entries)) {
          // Legacy executable CSS templates are copied byte-for-byte; translating
          // their declarations would corrupt layout rather than localize UI.
          if (executableStylePattern.test(value)) continue
          if (/[\u0400-\u04ff]/.test(value)) residue.push(`${namespace}:${key}`)
        }
      }
      expect({ locale, residue }).toEqual({ locale, residue: [] })
    }
  })

  it('does not leave Russian-only alphabet residue in Belarusian or Ukrainian UI', () => {
    const executableStylePattern = /(?:^|\n)\s*[.#][\w.{#-][^\n{]*\{|(?:^|\n)\s*@(?:media|supports|keyframes)\b/
    const forbiddenLetters = {
      be: /[иъщ]/i,
      uk: /[ыэёъ]/i,
    } as const

    for (const locale of ['be', 'uk'] as const) {
      const residue: string[] = []
      for (const [namespace, entries] of Object.entries(resources[locale])) {
        for (const [key, value] of Object.entries(entries)) {
          if (executableStylePattern.test(value)) continue
          if (forbiddenLetters[locale].test(value)) residue.push(`${namespace}:${key}`)
        }
      }
      expect({ locale, residue }).toEqual({ locale, residue: [] })
    }
  })

  // #1745: на телефоне у /favorites и /calendar нет собственной шапки (#1726),
  // поэтому подпись строки возврата (`navigationStatic:breadcrumb.*` через
  // `hooks/useBreadcrumbModel.ts`) — единственное имя экрана и обязана совпадать
  // с заголовком самого экрана. Значение продублировано в двух словарях (крошка
  // рисуется до подгрузки generated-неймспейсов), так что расхождение молча
  // вернёт пользователю два разных названия одного экрана.
  // Набор путей — `COLLECTION_PATHS` (/favorites, /history, /calendar).
  it('names self-headed collection screens the same way in breadcrumbs and screen titles', () => {
    for (const locale of ['ru', 'be', 'uk', 'pl', 'en'] as const) {
      const bundle = resources[locale]
      expect({
        locale,
        favorites: bundle.navigationStatic['breadcrumb.favorites'],
        history: bundle.navigationStatic['breadcrumb.history'],
        calendar: bundle.navigationStatic['breadcrumb.calendar'],
      }).toEqual({
        locale,
        favorites: bundle.shared['app.tabs.favorites.hochu_poehat_d89b6117'],
        history: bundle.shared['app.tabs.history.vy_smotreli_e2be38ed'],
        calendar: bundle.calendar['app.tabs.calendar.moy_kalendar_f9da1dd3'],
      })
      // CalendarScreen читает заголовок из static-словаря до подгрузки generated.
      expect(bundle.calendarStatic['app.tabs.calendar.moy_kalendar_f9da1dd3']).toBe(
        bundle.calendar['app.tabs.calendar.moy_kalendar_f9da1dd3'],
      )
    }
  })

  it('uses the same English Recently viewed label for the screen, breadcrumb and accessible navigation (#4105)', () => {
    const t = getFixedTranslator('en')
    const label = 'Recently viewed'
    expect(t('shared:app.tabs.history.vy_smotreli_e2be38ed')).toBe(label)
    expect(t('shared:app.tabs.history.vy_smotreli_metravel_b6568942')).toBe(`${label} | MeTravel`)
    expect(t('navigationStatic:breadcrumb.history')).toBe(label)
    expect(t('navigationStatic:components.layout.bottomDockModel.vy_smotreli_b91d245f')).toBe(label)
    expect(t('navigationStatic:components.layout.bottomDockModel.vy_smotreli_istoriya_prosmotrov_1ce8007f')).toBe(label)
  })

  it('keeps layout and executable templates out of translation resources', () => {
    const violations: string[] = []
    for (const [locale, localeResources] of Object.entries(resources)) {
      for (const [namespace, entries] of Object.entries(localeResources)) {
        for (const [key, value] of Object.entries(entries)) {
          const withoutLeadingValues = value
            .trimStart()
            .replace(/^(?:\{\{value\d+\}\}\s*)+/, '')
          const containsLayoutTemplate =
            /<!doctype|<script\b/i.test(value) ||
            /^<(?:[a-z][\w:-]*\b|!doctype)/i.test(withoutLeadingValues) ||
            (/[\r\n]/.test(value) && /<(?:div|section|svg|img|style)\b/i.test(value))
          if (containsLayoutTemplate) violations.push(`${locale}:${namespace}:${key}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('resolves every literal translation key used by application source', () => {
    const unresolved: string[] = []
    const keyPattern = /\b(?:i18nT|translate|translatePlural|hasTranslation)\(\s*['"]([^'"]+)['"]/g

    for (const root of SOURCE_ROOTS) {
      for (const file of walk(path.resolve(process.cwd(), root))) {
        const source = fs.readFileSync(file, 'utf8')
        for (const match of source.matchAll(keyPattern)) {
          const key = match[1] as TranslationKey
          if (!hasTranslation(key)) {
            unresolved.push(`${path.relative(process.cwd(), file)}: ${match[1]}`)
          }
        }
      }
    }

    expect(unresolved).toEqual([])
  })

  it('translates typed keys and interpolation with a fixed locale', () => {
    const fixedRu = getFixedTranslator('ru')
    const fixedBe = getFixedTranslator('be')
    const fixedUk = getFixedTranslator('uk')
    const fixedPl = getFixedTranslator('pl')
    const fixedEn = getFixedTranslator('en')

    expect(translate('common:language.ru')).toBe('Русский')
    expect(
      fixedRu('trips:components.trips.tripFormatting.mest_value1_iz_value2_11fa56e7', {
        value1: 2,
        value2: 5,
      }),
    ).toBe('мест: 2 из 5')
    expect(fixedBe('common:language.settingTitle')).toBe('Мова інтэрфейсу')
    expect(fixedUk('common:language.settingTitle')).toBe('Мова інтерфейсу')
    expect(fixedPl('common:language.settingTitle')).toBe('Język interfejsu')
    expect(fixedEn('common:language.settingTitle')).toBe('Interface language')
  })

  it('uses locale plural rules instead of component-level grammar branches', () => {
    const fixedBe = getFixedTranslator('be')
    const fixedUk = getFixedTranslator('uk')

    expect(translatePlural('travel:components.travel.ValidationFeedback.characterCount', 1)).toBe('1 символ')
    expect(translatePlural('travel:components.travel.ValidationFeedback.characterCount', 2)).toBe('2 символа')
    expect(translatePlural('travel:components.travel.ValidationFeedback.characterCount', 5)).toBe('5 символов')
    expect(translatePlural('export:services.pdfExport.runtime.map.pointNoun', 21)).toBe('точка')
    expect(fixedBe('travel:components.travel.ValidationFeedback.characterCount', { count: 2 })).toBe('2 знакі')
    expect(fixedUk('travel:components.travel.ValidationFeedback.characterCount', { count: 2 })).toBe('2 символи')
  })

  it.each([
    [
      'ru',
      ['1 участник', '2 участника', '5 участников'],
      ['1 едет', '2 едут', '5 едут'],
    ],
    [
      'be',
      ['1 удзельнік', '2 удзельнікі', '5 удзельнікаў'],
      ['1 едзе', '2 едуць', '5 едуць'],
    ],
    [
      'uk',
      ['1 учасник', '2 учасники', '5 учасників'],
      ['1 їде', '2 їдуть', '5 їдуть'],
    ],
    [
      'pl',
      ['1 uczestnik', '2 uczestników', '5 uczestników'],
      ['1 jedzie', '2 jadą', '5 jedzie'],
    ],
    [
      'en',
      ['1 participant', '2 participants', '5 participants'],
      ['1 is going', '2 are going', '5 are going'],
    ],
  ] as const)(
    'keeps planned-trip participant plurals correct in %s',
    (locale, expectedParticipants, expectedGoing) => {
      const fixedTranslate = getFixedTranslator(locale)

      expect(
        [1, 2, 5].map((count) =>
          fixedTranslate('tripsStatic:plan.participants.count', { count }),
        ),
      ).toEqual(expectedParticipants)
      expect(
        [1, 2, 5].map((count) =>
          fixedTranslate('tripsStatic:plan.participants.going', { count }),
        ),
      ).toEqual(expectedGoing)
    },
  )

  // #1335: на устройстве Android печаталось «4 участников» вместо «4 участника» —
  // у Hermes может не быть `Intl.PluralRules`, и i18next выбирал форму `other`.
  // Форму выбирает `selectPluralCategory`, поэтому проверяем без Intl вообще.
  it('picks the plural form without Intl.PluralRules (Hermes on Android)', () => {
    const originalPluralRules = Intl.PluralRules
    // @ts-expect-error — воспроизводим Hermes-окружение без Intl.PluralRules
    delete Intl.PluralRules
    try {
      expect(translatePlural('tripsStatic:plan.participants.count', 1)).toBe('1 участник')
      expect(translatePlural('tripsStatic:plan.participants.count', 4)).toBe('4 участника')
      expect(translatePlural('tripsStatic:plan.participants.count', 5)).toBe('5 участников')
      expect(translatePlural('tripsStatic:plan.participants.going', 1)).toBe('1 едет')
      expect(translatePlural('tripsStatic:plan.participants.going', 2)).toBe('2 едут')
      // #1443: строка недобора точек на частичном финале квеста — тот же путь.
      expect(
        translatePlural('quests:components.quests.questWizardSections.partialNotCredited', 2, {
          value1: 1,
          value2: 9,
        }),
      ).toBe('Пройдено точек: 1 из 9. Квест засчитается, когда пройдёте ещё 2 точки.')
      expect(
        translatePlural('quests:components.quests.questWizardSections.partialNotCredited', 5, {
          value1: 1,
          value2: 9,
        }),
      ).toBe('Пройдено точек: 1 из 9. Квест засчитается, когда пройдёте ещё 5 точек.')
    } finally {
      Intl.PluralRules = originalPluralRules
    }
  })

  it('returns the configured fallback instead of leaking an unknown key', () => {
    expect(translate('common:not-a-real-key' as TranslationKey)).toBe('Перевод недоступен')
  })
})

it('keeps a compact English search label, distinct visible examples and the native prompt (#4013)', () => {
  const t = getFixedTranslator('en')
  expect(t('home:components.home.HomeHeroSearchBar.kuda_hotite_poehat_gorod_ozero_zamok_5ca126e6'))
    .toBe('Try a city, lake or castle.')
  expect(t('home:components.home.HomeHeroSearchBar.poisk_marshrutov_ee35e283')).toBe('Search routes')
  expect(t('home:components.home.HomeHeroSearchBar.kuda_hotite_poehat_5f13aee9'))
    .toBe('Where do you want to go?')
})
