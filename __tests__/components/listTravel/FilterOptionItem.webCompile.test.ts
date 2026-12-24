import fs from 'node:fs'
import path from 'node:path'
import { transformSync } from '@babel/core'
import { getFixedTranslator, loadWebLocale } from '@/i18n/translate.web'
import type { TranslationKey } from '@/i18n/resources'

it('compiles the actual filter count key into five-locale web plural data (#4856)', async () => {
  const source = fs.readFileSync(path.resolve(process.cwd(), 'components/listTravel/filters/FilterOptionItem.tsx'), 'utf8')
  const key = source.match(/t\('(travel:components\.listTravel\.filters\.FilterOptionItem\.matchCount)'/)?.[1]
  expect(key).toBeTruthy()
  const result = transformSync(`capture(${JSON.stringify(key)})`, {
    configFile: false, babelrc: false, envName: 'production',
    caller: { name: 'metro', platform: 'web' },
    plugins: [[require('@/i18n/babel-inline-plugin'), { projectRoot: process.cwd(), precompileDeferredCatalogs: true }]],
  })
  let compiled!: TranslationKey
  new Function('capture', result!.code!)((value: TranslationKey) => { compiled = value })
  const expected = {
    ru: ['0 совпадений', '1 совпадение', '2 совпадения', '5 совпадений', '181 совпадение'],
    be: ['0 супадзенняў', '1 супадзенне', '2 супадзенні', '5 супадзенняў', '181 супадзенне'],
    uk: ['0 збігів', '1 збіг', '2 збіги', '5 збігів', '181 збіг'],
    pl: ['0 dopasowań', '1 dopasowanie', '2 dopasowania', '5 dopasowań', '181 dopasowań'],
    en: ['0 matches', '1 match', '2 matches', '5 matches', '181 matches'],
  } as const
  for (const locale of ['ru', 'be', 'uk', 'pl', 'en'] as const) {
    await loadWebLocale(locale)
    const t = getFixedTranslator(locale)
    expect([0, 1, 2, 5, 181].map(count => t(compiled, { count, value: String(count) }))).toEqual(expected[locale])
  }
  expect(typeof compiled).toBe('object')
})
