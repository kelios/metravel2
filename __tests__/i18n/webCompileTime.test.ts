import fs from 'node:fs'
import path from 'node:path'

import { transformSync } from '@babel/core'

import i18n from '@/i18n/instance.web'
import { ruResources } from '@/i18n/locales/ru'
import { resources } from '@/i18n/resources'
import type { TranslationKey } from '@/i18n/resources'
import {
  compileLocaleCatalog,
  getFixedTranslator,
  hashTranslationKey,
  loadWebLocale,
  translate,
  translatePlural,
} from '@/i18n/translate.web'

describe('web compile-time localization', () => {
  it('inlines literal keys before Metro bundles web modules', () => {
    const result = transformSync(
      `
        import { translate as i18nT, translatePlural } from '@/i18n'
        export const language = i18nT('common:language.ru')
        export const characters = translatePlural('travel:components.travel.ValidationFeedback.characterCount', 2)
      `,
      {
        caller: { name: 'metro', platform: 'web' },
        filename: path.resolve(process.cwd(), 'components/__i18n_compile_probe__.tsx'),
      },
    )

    expect(result?.code).not.toContain('common:language.ru')
    expect(result?.code).not.toContain('travel:components.travel.ValidationFeedback.characterCount')
    expect(result?.code).toContain('h:')
    expect(result?.code).toContain('v:')
    expect(result?.code).toContain('p:')
    expect(result?.code).not.toContain('Russian')
    expect(result?.code).not.toContain('Rosyjski')
  })

  it('inlines JSON-backed quest SEO resources before Metro bundles the helper', () => {
    const filename = path.resolve(process.cwd(), 'utils/questSeo.js')
    const result = transformSync(fs.readFileSync(filename, 'utf8'), {
      caller: { name: 'metro', platform: 'web' },
      filename,
    })

    expect(result?.code).not.toContain('seo:utils.questSeo.')
    expect(result?.code).toContain('h:')
    expect(result?.code).toContain('v:')
  })

  it('inlines the actual departure-city picker labels, actions and feedback (#3567)', () => {
    const filename = path.resolve(process.cwd(), 'components/listTravel/DepartureOriginPicker.tsx')
    const result = transformSync(fs.readFileSync(filename, 'utf8'), {
      caller: { name: 'metro', platform: 'web' },
      filename,
    })
    const pickerKeys = Object.keys(ruResources.travel)
      .filter((key) => key.startsWith('components.listTravel.DepartureOriginPicker.'))

    expect(pickerKeys).not.toHaveLength(0)
    const missingKeys = pickerKeys.filter((key) => !result?.code?.includes(`h:${hashTranslationKey(`travel:${key}`)}`))
    expect(missingKeys).toEqual([])
  })

  it('inlines hand-written feature namespaces', () => {
    const result = transformSync(
      `
        import { translate as i18nT } from '@/i18n'
        export const offlineTitle = i18nT('offline:title')
      `,
      {
        caller: { name: 'metro', platform: 'web' },
        filename: path.resolve(process.cwd(), 'components/__offline_i18n_compile_probe__.tsx'),
      },
    )

    expect(result?.code).not.toContain('offline:title')
    expect(result?.code).toContain('h:')
    expect(result?.code).toContain('v:')
  })

  it('keeps interpolation and Russian plural rules in the eager runtime', () => {
    const fixedRu = getFixedTranslator('ru')
    const compiledNoun = {
      h: hashTranslationKey('travel:components.travel.ValidationFeedback.characterCount'),
      v: '{{count}} символов',
      p: { one: '{{count}} символ', few: '{{count}} символа', many: '{{count}} символов', other: '{{count}} символов' },
    } as unknown as TranslationKey

    expect(
      translate('Осталось {{count}}' as TranslationKey, { count: 3 }),
    ).toBe('Осталось 3')
    expect(fixedRu(compiledNoun, { count: 2 })).toBe('2 символа')
    expect(translatePlural(compiledNoun, 2)).toBe('2 символа')
  })

  it('loads every non-default locale outside the eager bundle', async () => {
    const languageName = {
      h: hashTranslationKey('common:language.ru'),
      v: 'Русский',
    } as unknown as TranslationKey

    await loadWebLocale('be')
    expect(getFixedTranslator('be')(languageName)).toBe('Руская')

    await loadWebLocale('uk')
    expect(getFixedTranslator('uk')(languageName)).toBe('Російська')

    await loadWebLocale('en')
    expect(getFixedTranslator('en')(languageName)).toBe('Russian')

    await loadWebLocale('pl')
    expect(getFixedTranslator('pl')(languageName)).toBe('Rosyjski')

    await i18n.changeLanguage('ru')
  })

  it.each(['be', 'uk', 'pl', 'en'] as const)('every Babel-compiled literal key returns %s without parameters', async (locale) => {
    const { loadCatalogs } = require('@/i18n/babel-inline-plugin')
    const catalog: Map<string, string> = loadCatalogs(process.cwd()).catalogs.get('ru')
    const keys = Array.from(catalog.keys())
    // Exercise the actual web transform, including explicit _one/_few forms.
    const result = transformSync(`capture(${JSON.stringify(keys)})`, {
      configFile: false,
      babelrc: false,
      compact: true,
      plugins: [[require('@/i18n/babel-inline-plugin'), { projectRoot: process.cwd() }]],
    })
    let compiled: TranslationKey[] = []
    new Function('capture', result!.code!)((values: TranslationKey[]) => { compiled = values })
    await loadWebLocale(locale)
    const fixed = getFixedTranslator(locale)
    const expected = resources[locale] as unknown as Record<string, Record<string, string>>
    const failures = keys.flatMap((key, index) => {
      const [namespace, resourceKey] = key.split(':')
      const value = fixed(compiled[index])
      return value === expected[namespace][resourceKey] ? [] : [`${key}: ${value}`]
    })
    expect(failures).toEqual([])
  })

  it('keeps literal forms and plural selection when the base key comes last', () => {
    const catalog = compileLocaleCatalog({ probe: {
      noun_other: 'characters', noun_one: 'character', noun: 'characters',
    } })
    expect(catalog.get(hashTranslationKey('probe:noun_one'))?.value).toBe('character')
    expect(catalog.get(hashTranslationKey('probe:noun'))).toEqual({
      value: 'characters', plurals: { one: 'character', other: 'characters' },
    })
  })

  it('does not expose an uninlined translation key to the user', () => {
    expect(translate('common:not-inlined' as TranslationKey)).toBe('Перевод недоступен')
  })

  /**
   * #2072: ключ из шаблонной строки (`t(\`trips:….${action}\`)`) инлайнер не
   * видит — на web все пять кнопок панели оформления получили доступное имя
   * «Перевод недоступен», а jest с рантайм-переводом этого не заметил. Ключи
   * перевода в коде приложения — только литералами.
   */
  it('never builds a translation key from a template literal in app code', () => {
    const root = path.resolve(__dirname, '../..')
    const dirs = ['app', 'components', 'hooks', 'utils', 'screens', 'stores', 'context', 'api', 'services', 'constants']
    const pattern = /\b(?:t|i18nT|translate)\(\s*`[a-zA-Z]+:[^`]*\$\{/
    const offenders: string[] = []
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          if (entry.name !== 'node_modules') walk(full)
        } else if (/\.(ts|tsx)$/.test(entry.name) && pattern.test(fs.readFileSync(full, 'utf8'))) {
          offenders.push(path.relative(root, full))
        }
      }
    }
    dirs.forEach((dir) => walk(path.join(root, dir)))
    expect(offenders).toEqual([])
  })

  /**
   * #1675: инлайнер и рантайм считали имя namespace по-разному, и целый
   * namespace (`questShareStatic`) рендерился на web как «Перевод недоступен».
   * Расхождение спало полгода, потому что на однословных файлах локали
   * (`auth_static`, `home_static`) наивное правило совпадало с camelCase
   * случайно. Гейт сверяет ПОЛНЫЙ список namespace'ов, а не отдельные ключи:
   * иначе следующий двусловный файл повторит ту же историю.
   */
  it('names every namespace exactly as the runtime resolver does', () => {
    const { loadCatalogs } = require('@/i18n/babel-inline-plugin') as {
      loadCatalogs: (root: string) => { catalogs: Map<string, Map<string, string>> }
    }
    const inlined = loadCatalogs(process.cwd()).catalogs.get('ru')!
    const inlinedNamespaces = new Set(
      Array.from(inlined.keys(), (key) => key.slice(0, key.indexOf(':'))),
    )
    const runtimeNamespaces = new Set(Object.keys(ruResources))

    expect(inlinedNamespaces).toEqual(runtimeNamespaces)
  })

  it('inlines the quest share namespace the sheet actually asks for', () => {
    const result = transformSync(
      `
        import { translate as i18nT } from '@/i18n'
        export const button = i18nT('questShareStatic:finaleShare.button')
      `,
      {
        caller: { name: 'metro', platform: 'web' },
        filename: path.resolve(process.cwd(), 'components/__i18n_quest_share_probe__.tsx'),
      },
    )

    // Babel печатает кириллицу в выводе как `\uXXXX`, поэтому текст сверяем
    // после развёртки escape-последовательностей, а не по сырому коду.
    const decoded = (result?.code ?? '').replace(/\\u([0-9a-fA-F]{4})/g, (_match, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    expect(decoded).toContain('Поделиться результатом')
    expect(result?.code).toContain(`h:${hashTranslationKey('questShareStatic:finaleShare.button')}`)
    expect(result?.code).not.toContain('questShareStatic:finaleShare.button')
  })
})
