import fs from 'node:fs'
import path from 'node:path'
import { transformSync, traverse, types as t } from '@babel/core'
import { decodeTranslationHash, hashTranslationKey } from '@/i18n/catalogCompiler'
import { resources, type TranslationKey } from '@/i18n/resources'
import { getFixedTranslator, loadWebLocale } from '@/i18n/translate.web'

const ROOT = path.resolve(__dirname, '../..')
const PREFIX = 'map:screens.tabs.PlacesCatalogMap.'
const names = [
  'clusterAction', 'placeAction', 'spatialCount', 'spatialError', 'spatialLoading',
  'tooDense', 'retry', 'world', 'title', 'selectPlace', 'article',
] as const
const keys = names.map(name => `${PREFIX}${name}`)
const params = { shown: 1052, total: 1052, unknown: 0, count: 284, id: 123 }
type Descriptor = { h: number | string; v: string }

/** Compile the actual web screen, not an isolated fixture of correctly formed keys.
 * Jest's native i18n mock accepts string keys, unlike the production web runtime. */
function compileScreen() {
  const filename = path.join(ROOT, 'components/places/CatalogSpatialMap.web.tsx')
  const result = transformSync(fs.readFileSync(filename, 'utf8'), {
    filename, configFile: false, babelrc: false, ast: true,
    envName: 'production', caller: { name: 'metro', platform: 'web' },
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [[require('@/i18n/babel-inline-plugin'), { projectRoot: ROOT, precompileDeferredCatalogs: true }]],
  })!
  const descriptors = new Map<number, Descriptor>()
  traverse(result.ast!, {
    CallExpression(call) {
      if (!t.isIdentifier(call.node.callee, { name: 't' })) return
      const argument = call.node.arguments[0]
      expect(t.isObjectExpression(argument)).toBe(true)
      if (!t.isObjectExpression(argument)) return
      const fields = Object.fromEntries(argument.properties.flatMap(property => {
        if (!t.isObjectProperty(property) || !t.isIdentifier(property.key)) return []
        const value = property.value
        return t.isStringLiteral(value) || t.isNumericLiteral(value) ? [[property.key.name, value.value]] : []
      }))
      expect(typeof fields.v).toBe('string')
      const descriptor = fields as Descriptor
      const hash = decodeTranslationHash(descriptor.h)
      expect(hash).not.toBeNull()
      descriptors.set(hash!, descriptor)
    },
  })
  expect([...descriptors.keys()].sort((a, b) => a - b)).toEqual(keys.map(hashTranslationKey).sort((a, b) => a - b))
  expect(result.code).not.toContain(PREFIX)
  return descriptors
}

describe('catalog spatial map real web localization (#4633)', () => {
  it('compiles every map action and status into the exact expected descriptor', () => {
    compileScreen()
  })

  it('renders every compiled action and status, including counts, in all five locales', async () => {
    const descriptors = compileScreen()
    for (const locale of ['ru', 'be', 'uk', 'pl', 'en'] as const) {
      await loadWebLocale(locale)
      const translate = getFixedTranslator(locale)
      const dictionary = resources[locale].map as Record<string, string>
      for (const key of keys) {
        const descriptor = descriptors.get(hashTranslationKey(key))!
        const template = dictionary[key.slice('map:'.length)]
        expect(template).toBeTruthy()
        const expected = template.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (_match, field: keyof typeof params) => String(params[field]))
        expect(translate(descriptor as unknown as TranslationKey, params)).toBe(expected)
      }
    }
  })
})
