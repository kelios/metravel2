import fs from 'node:fs'
import path from 'node:path'

import { transformSync } from '@babel/core'

import i18n from '@/i18n/instance.web'
import { ruResources } from '@/i18n/locales/ru'
import { resources } from '@/i18n/resources'
import { decodeTranslationHash } from '@/i18n/catalogCompiler'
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


  it('inlines every literal in the mode-specific book copy registry', () => {
    const filename = path.resolve(process.cwd(), 'components/books/bookCopy.ts')
    const source = fs.readFileSync(filename, 'utf8')
    const keys = [...source.matchAll(/'books:(\w+)'/g)].map(([, key]) => `books:${key}`)
    expect(keys).toHaveLength(382)
    const result = transformSync(source, {caller: {name: 'metro', platform: 'web'}, filename})
    for (const key of keys) {
      expect(result?.code).not.toContain(key)
      expect(result?.code).toContain(`h:${hashTranslationKey(key)}`)
    }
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

  it.each(['ru', 'be', 'uk', 'pl', 'en'] as const)('every legacy and compact Babel-compiled literal key returns %s without parameters', async (locale) => {
    const { loadCatalogs } = require('@/i18n/babel-inline-plugin')
    const catalog: Map<string, string> = loadCatalogs(process.cwd()).catalogs.get('ru')
    const keys = Array.from(catalog.keys())
    // Exercise the actual web transform, including explicit _one/_few forms.
    const compile = (production: boolean) => {
      const result = transformSync(`capture(${JSON.stringify(keys)})`, {
        configFile: false,
        babelrc: false,
        compact: true,
        envName: production ? 'production' : 'test',
        caller: { name: 'metro', platform: 'web' },
        plugins: [[require('@/i18n/babel-inline-plugin'), { projectRoot: process.cwd(), precompileDeferredCatalogs: production }]],
      })
      let compiled: Array<{ h: string | number; v: string; p?: unknown }> = []
      new Function('capture', result!.code!)((values: typeof compiled) => { compiled = values })
      return compiled
    }
    const legacy = compile(false)
    const compact = compile(true)
    // #4442: compact keeps only the plural forms that change `p[category] ?? p.other ?? v`;
    // the rendered text for every count is compared below.
    expect(compact.map(({ h, v }) => ({ h, v }))).toEqual(legacy.map((entry) => ({ h: entry.h.toString(36), v: entry.v })))
    expect(compact.every((entry, index) => Object.keys(entry.p ?? {}).length <= Object.keys(legacy[index].p ?? {}).length)).toBe(true)
    expect(compact.map((entry) => decodeTranslationHash(entry.h))).toEqual(legacy.map((entry) => entry.h))
    await loadWebLocale(locale)
    const fixed = getFixedTranslator(locale)
    const expected = resources[locale] as unknown as Record<string, Record<string, string>>
    const failures = keys.flatMap((key, index) => {
      const [namespace, resourceKey] = key.split(':')
      const older = legacy[index]
      const newer = compact[index]
      const oldValue = fixed(older as unknown as TranslationKey)
      const newValue = fixed(newer as unknown as TranslationKey)
      if (older.p) {
        for (const count of [0, 1, 2, 5, 11, 21, 100, 1.5]) {
          if (fixed(older as unknown as TranslationKey, { count }) !== fixed(newer as unknown as TranslationKey, { count })) return [`${key}: plural ${count}`]
        }
      }
      return oldValue === expected[namespace][resourceKey] && newValue === oldValue ? [] : [`${key}: ${oldValue} / ${newValue}`]
    })
    expect(failures).toEqual([])
  })

  it('accepts only canonical uint32 packed hashes and preserves numeric hashes', () => {
    for (const hash of [0, 1, 35, 36, 0x7fffffff, 0x80000000, 0xffffffff]) {
      expect(decodeTranslationHash(hash)).toBe(hash)
      expect(decodeTranslationHash(hash.toString(36))).toBe(hash)
    }
    for (const invalid of [-1, 0x100000000, 1.5, NaN, Infinity, null, '', '00', 'A', '1!', '1 ', '+1', '-1', '1z141z4']) {
      expect(decodeTranslationHash(invalid)).toBeNull()
    }
  })

  it.each([['development', 'web'], ['test', 'web'], ['production', 'ios'], ['production', 'android']])(
    'does not compact inline hashes for %s/%s', (env, platform) => {
      const hash = hashTranslationKey('common:language.ru')
      const result = transformSync('capture("common:language.ru")', {
        configFile: false, babelrc: false, compact: true,
        envName: env, caller: { name: 'metro', platform },
        plugins: [[require('@/i18n/babel-inline-plugin'), { projectRoot: process.cwd(), precompileDeferredCatalogs: true }]],
      })
      expect(result?.code).toContain(`h:${hash}`)
    },
  )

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
