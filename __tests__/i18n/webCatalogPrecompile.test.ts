import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { gzipSync } from 'node:zlib'
import { transformSync, transformFromAstSync, types as t } from '@babel/core'
import ts from 'typescript'

import { compileLocaleCatalog, hashTranslationKey } from '@/i18n/catalogCompiler'
import { resources } from '@/i18n/resources'

const ROOT = path.resolve(__dirname, '../..')
const plugin = require('@/i18n/babel-inline-plugin') as {
  (api: unknown, options: unknown): unknown
  getCatalogRevision: (root: string) => string
  loadRuntimeResources: (root: string, locale: string, revision: string) => Record<string, Record<string, string>>
  loadCatalogs: (root: string, revision: string) => { catalogs: Map<string, Map<string, string>> }
  buildDeferredCatalogBody: (types: typeof t, locale: string, resources: Record<string, Record<string, string>>, estimateReferenceCost?: (count: number) => number) => t.Statement[]
}
const locales = ['be', 'uk', 'pl', 'en'] as const
const rootSource = (locale: string) => fs.readFileSync(path.join(ROOT, `i18n/deferred/locale-${locale}.ts`), 'utf8')
const revision = plugin.getCatalogRevision(ROOT)
const transformRoot = (locale: string, options: { root?: string; revision?: string; env?: string; platform?: string; source?: string } = {}) => {
  const projectRoot = options.root || ROOT
  return transformSync(options.source || rootSource(locale), {
    configFile: false,
    babelrc: false,
    filename: path.join(projectRoot, `i18n/deferred/locale-${locale}.ts`),
    envName: options.env || 'production',
    caller: { name: 'metro', platform: options.platform || 'web' },
    plugins: [[plugin, { projectRoot, precompileDeferredCatalogs: true, catalogRevision: options.revision || revision }]],
  })!.code!
}
const evaluateRoot = (code: string, locale: string): Map<number, { value: string; plurals?: Record<string, string> }> => {
  const result: Record<string, unknown> = {}
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  new Function('exports', 'require', js)(result, () => { throw new Error('Production catalog retained a runtime import') })
  return result[`${locale}Catalog`] as ReturnType<typeof evaluateRoot>
}

const packedParts = (code: string) => {
  const ast = ts.createSourceFile('catalog.ts', code, ts.ScriptTarget.Latest, true)
  const declarations = ast.statements.flatMap(node => ts.isVariableStatement(node) ? [...node.declarationList.declarations] : [])
  const root = declarations.find(node => ts.isIdentifier(node.name) && /^[a-z]{2}Catalog$/.test(node.name.text))
  const call = root?.initializer
  if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || !['unpackDeferredCatalog', 'unpackDeferredCatalogWithCyrillic'].includes(call.expression.text) || call.arguments.length !== 2) throw new Error('Expected packed catalog')
  const [encoded, values] = call.arguments
  if (!ts.isStringLiteral(encoded) || !ts.isArrayLiteralExpression(values)) throw new Error('Expected literal packed data')
  const bytes = Buffer.from(encoded.text, 'base64')
  expect(bytes.length).toBe(values.elements.length * 4)
  return { encoded, values, ast, hashes: Array.from({ length: values.elements.length }, (_, i) => bytes.readUInt32LE(i * 4)) }
}
const packedValueSource = (code: string, key: string) => {
  const { hashes, values, ast } = packedParts(code)
  const index = hashes.indexOf(hashTranslationKey(key))
  if (index < 0) throw new Error('Missing packed key')
  return values.elements[index].getText(ast)
}

type CatalogEntry = { value: string; plurals?: Record<string, string> }
const RUNTIME_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const
// What translate.web.ts renders for an entry: `forms[category] ?? forms.other ?? value`.
const rendered = (entry: CatalogEntry | undefined, category: string) =>
  entry?.plurals ? entry.plurals[category] ?? entry.plurals.other ?? entry.value : entry?.value
const reachableCategories = (locale: string) => {
  const languageTag = { be: 'be-BY', uk: 'uk-UA', pl: 'pl-PL', en: 'en-US' }[locale]
  return languageTag ? new Intl.PluralRules(languageTag).resolvedOptions().pluralCategories : [...RUNTIME_CATEGORIES]
}
// #4442: deferred maps may drop plural forms the locale never selects or that equal
// the fallback; every rendered string, the key order and plural presence stay equal.
const expectSameRuntimeCatalog = (emitted: Map<number, CatalogEntry>, expected: Map<number, CatalogEntry>, locale: string) => {
  expect([...emitted.keys()]).toEqual([...expected.keys()])
  const categories = reachableCategories(locale)
  for (const [hash, entry] of expected) {
    const actual = emitted.get(hash)!
    expect(actual.value).toBe(entry.value)
    expect(Boolean(actual.plurals)).toBe(Boolean(entry.plurals))
    for (const category of categories) expect(rendered(actual, category)).toBe(rendered(entry, category))
  }
}

describe('production web locale catalog compilation', () => {
  it.each(locales)('ships every %s literal and plural in the exact runtime Map order', (locale) => {
    const actualResources = resources[locale] as unknown as Record<string, Record<string, string>>
    const ordered = plugin.loadRuntimeResources(ROOT, locale, revision)
    // Entry order matters for Map overwrite/collision semantics, not just values.
    expect(Object.entries(ordered).map(([namespace, entries]) => [namespace, Object.entries(entries)]))
      .toEqual(Object.entries(actualResources).map(([namespace, entries]) => [namespace, Object.entries(entries)]))
    const code = transformRoot(locale)
    expect(code).toContain('function unpackDeferredCatalog(')
    const { ast, hashes } = packedParts(code)
    expect(ast.statements.some(ts.isImportDeclaration)).toBe(false)
    expect(code).not.toContain('compileLocaleCatalog')
    const expected = compileLocaleCatalog(actualResources)
    expect(hashes).toEqual([...expected.keys()])
    expect(hashes.some(hash => hash > 0x7fffffff)).toBe(true)
    const emitted = evaluateRoot(code, locale)
    expectSameRuntimeCatalog(emitted, expected, locale)
    expect(new Set(emitted.values()).size).toBe(emitted.size)
    const plurals = [...emitted.values()].flatMap(entry => entry.plurals ? [entry.plurals] : [])
    expect(new Set(plurals).size).toBe(plurals.length)
    // Same restricted standard VM globals as the static-shell boot catalog evaluator,
    // no Node Buffer, browser atob, runtime import, or extra network dependency.
    const sandbox: { exports: Record<string, unknown> } = { exports: {} }
    const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    vm.runInNewContext(js, sandbox, { timeout: 10000 })
    const sandboxMap = sandbox.exports[`${locale}Catalog`] as ReturnType<typeof evaluateRoot>
    expect(JSON.stringify([...sandboxMap])).toBe(JSON.stringify([...emitted]))
    for (const [namespace, entries] of Object.entries(actualResources)) {
      for (const [key, value] of Object.entries(entries)) {
        expect(emitted.get(hashTranslationKey(`${namespace}:${key}`))?.value).toBe(value)
        if (!/_(zero|one|two|few|many|other)$/.test(key)) {
          const pluralForms = Object.fromEntries(Object.entries(entries)
            .filter(([candidate]) => candidate.startsWith(`${key}_`) && /_(zero|one|two|few|many|other)$/.test(candidate) && candidate.slice(0, candidate.lastIndexOf('_')) === key)
            .map(([candidate, translation]) => [candidate.slice(candidate.lastIndexOf('_') + 1), translation]))
          if (Object.keys(pluralForms).length) {
            const expected = { value, plurals: pluralForms }
            for (const category of reachableCategories(locale)) {
              expect(rendered(emitted.get(hashTranslationKey(`${namespace}:${key}`)), category)).toBe(rendered(expected, category))
            }
          }
        }
      }
    }
  })

  const emit = (locale: string, source: Record<string, Record<string, string>>) =>
    transformFromAstSync(t.file(t.program(plugin.buildDeferredCatalogBody(t, locale, source))), undefined, {
      configFile: false, babelrc: false,
    })!.code!

  it.each(['ru', ...locales] as const)('pools only identical games/quests/map copy while preserving every %s entry', locale => {
    const source = resources[locale] as unknown as Record<string, Record<string, string>>
    const code = emit(locale, source)
    expect(code).toContain('const sharedText = [')
    expect(code).not.toContain('compileLocaleCatalog')
    expectSameRuntimeCatalog(evaluateRoot(code, locale), compileLocaleCatalog(source), locale)
    expect(emit(locale, source)).toBe(code)
  })

  it('keeps a deterministic transfer improvement on the actual four deferred catalogs without adding imports', () => {
    const priorCost = (count: number) => count * 5 + 12
    const compact = (locale: string, source: Record<string, Record<string, string>>, cost?: (count: number) => number) =>
      transformFromAstSync(t.file(t.program(plugin.buildDeferredCatalogBody(t, locale, source, cost))), undefined, {
        configFile: false, babelrc: false, compact: true, minified: true,
        generatorOpts: { jsescOption: { minimal: true } },
      })!.code!
    let previousRaw = 0, currentRaw = 0, previousGzip = 0, currentGzip = 0
    for (const locale of locales) {
      const source = plugin.loadRuntimeResources(ROOT, locale, revision)
      const previous = compact(locale, source, priorCost)
      const current = compact(locale, source)
      previousRaw += Buffer.byteLength(previous)
      currentRaw += Buffer.byteLength(current)
      previousGzip += gzipSync(previous).length
      currentGzip += gzipSync(current).length
      const ast = ts.createSourceFile('catalog.ts', current, ts.ScriptTarget.Latest, true)
      expect(ast.statements.some(ts.isImportDeclaration)).toBe(false)
    }
    // This is a relative source-only comparison, not a canonical bundle budget.
    // The true exported input, gzip, Brotli and request gates remain mandatory.
    expect(currentGzip).toBeLessThan(previousGzip)
    expect(currentRaw).toBeLessThanOrEqual(previousRaw * 1.01)
  })

  it('keeps inexpensive repeated markup literal while preserving plural entries and independent records', () => {
    const value = 'Read <b>{{count}} clues</b> before choosing.'
    const source = { gamesStatic: { first: value, second: value },
      quests: { clues: 'Clues', clues_one: 'One <b>clue</b>', clues_other: '{{count}} <b>clues</b>' },
      common: { same: value } }
    const previous = transformFromAstSync(t.file(t.program(plugin.buildDeferredCatalogBody(t, 'en', source, count => count * 5 + 12))), undefined, {
      configFile: false, babelrc: false,
    })!.code!
    const current = emit('en', source)
    expect(previous).toContain('sharedText')
    expect(current).not.toContain('sharedText')
    const map = evaluateRoot(current, 'en')
    expect([...map]).toEqual([...evaluateRoot(previous, 'en')])
    expectSameRuntimeCatalog(map, compileLocaleCatalog(source), 'en')
    const first = map.get(hashTranslationKey('gamesStatic:first'))!
    const second = map.get(hashTranslationKey('gamesStatic:second'))!
    expect(first).not.toBe(second)
    expect(first.value).toBe(value)
    first.value = 'changed'
    expect(second.value).toBe(value)
  })

  it.each(locales)('selects in %s only plural categories that Intl and the Hermes fallback both produce', (locale) => {
    const { selectPluralCategory } = require('@/i18n/pluralRules') as { selectPluralCategory: (count: number, tag: string) => string }
    const tag = { be: 'be-BY', uk: 'uk-UA', pl: 'pl-PL', en: 'en-US' }[locale]
    const counts = [...Array.from({ length: 230 }, (_, index) => index), 1.5, -1, -2, -5, 1001, 1002, 1005]
    const intl = new Set(counts.map((count) => new Intl.PluralRules(tag).select(count)))
    const fallback = new Set(counts.map((count) => {
      const supported = Intl.PluralRules.supportedLocalesOf
      Intl.PluralRules.supportedLocalesOf = () => []
      try { return selectPluralCategory(count, tag) } finally { Intl.PluralRules.supportedLocalesOf = supported }
    }))
    expect(new Set(reachableCategories(locale))).toEqual(new Set([...intl, ...fallback]))
  })

  it('drops English few/many and forms equal to the fallback, but keeps a plural object', () => {
    const source = { travel: {
      trip: 'trips', trip_one: 'trip', trip_few: 'trips', trip_many: 'trips', trip_other: 'trips',
      same: 'x', same_one: 'x', same_other: 'x',
    } }
    const map = evaluateRoot(emit('en', source), 'en')
    expect(map.get(hashTranslationKey('travel:trip'))).toEqual({ value: 'trips', plurals: { one: 'trip' } })
    expect(map.get(hashTranslationKey('travel:same'))).toEqual({ value: 'x', plurals: {} })
    expect(map.get(hashTranslationKey('travel:trip_few'))).toEqual({ value: 'trips' })
    const polish = evaluateRoot(emit('pl', { travel: { n: 'b', n_one: 'o', n_few: 'f', n_many: 'm', n_other: 'b' } }), 'pl')
    expect(polish.get(hashTranslationKey('travel:n'))).toEqual({ value: 'b', plurals: { one: 'o', few: 'f', many: 'm' } })
  })

  it('pools games, quests and map but not unrelated namespaces with the same string', () => {
    const value = 'A long repeated string with exact copy in both namespaces.'
    const source = { common: { a: value, b: value }, travel: { a: value, b: value },
      gamesStatic: { a: value, b: value }, quests: { a: value, b: value }, map: { a: value, b: value } }
    const code = emit('en', source)
    expect(code.split(value)).toHaveLength(6) // four unrelated literals, one scoped pool value
    expect([...evaluateRoot(code, 'en')]).toEqual([...compileLocaleCatalog(source)])
    const onlyCommon = emit('en', { common: source.common })
    expect(onlyCommon).not.toContain('sharedText')
    expect(onlyCommon.split(value)).toHaveLength(3)
  })

  it('packs entries for all namespaces without expanding pooling or sharing records', () => {
    const value = 'A long repeated primitive for actual game and map labels.'
    const source = { gamesStatic: { first: value, second: value, noun: value, noun_other: 'many' },
      gameKitStatic: { first: value }, adventStatic: { first: value }, map: { first: value },
      common: { first: value, noun: value, noun_other: 'many' }, travel: { first: value } }
    const code = emit('en', source)
    const map = evaluateRoot(code, 'en')
    expect([...map]).toEqual([...compileLocaleCatalog(source)])
    expect(packedValueSource(code, 'gamesStatic:first')).toBe('sharedText[0]')
    expect(packedValueSource(code, 'gameKitStatic:first')).toBe(`"${value}"`)
    expect(packedValueSource(code, 'map:first')).toBe('sharedText[0]')
    expect(packedValueSource(code, 'common:first')).toBe(`"${value}"`)
    expect(packedValueSource(code, 'travel:first')).toBe(`"${value}"`)
    expect(packedValueSource(code, 'gamesStatic:noun')).toContain('plurals:')
    expect(packedValueSource(code, 'common:noun')).toContain('plurals:')
    const first = map.get(hashTranslationKey('gamesStatic:first'))!
    const others = ['gamesStatic:second', 'gameKitStatic:first', 'adventStatic:first', 'map:first',
      'common:first', 'travel:first'].map(key => map.get(hashTranslationKey(key))!)
    expect(new Set([first, ...others]).size).toBe(others.length + 1)
    first.value = 'changed'
    for (const entry of others) expect(entry.value).toBe(value)
    const gamePlural = map.get(hashTranslationKey('gamesStatic:noun'))!.plurals!
    const commonPlural = map.get(hashTranslationKey('common:noun'))!.plurals!
    expect(gamePlural).toEqual({ other: 'many' })
    expect(commonPlural).toEqual({ other: 'many' })
    expect(gamePlural).not.toBe(commonPlural)
    gamePlural.other = 'changed'
    expect(commonPlural.other).toBe('many')
  })

  it('keeps a colliding hash out of the pool and preserves its last value and insertion order', () => {
    const value = 'A rather long string shared by two actual game entries and a collision.'
    const source = { gamesStatic: { first: value, second: value, 'other:key': value },
      'gamesStatic:other': { key: value + ' Last value.' } }
    const code = emit('en', source)
    expect(code.split(value)).toHaveLength(3) // scoped shared copy + unscoped colliding entry
    expect(packedValueSource(code, 'gamesStatic:other:key')).toBe(`"${value} Last value."`)
    expect([...evaluateRoot(code, 'en')]).toEqual([...compileLocaleCatalog(source)])
  })

  it.each(['be', 'uk'] as const)('round-trips mixed Unicode, literal markers and independent plural/pooled records in %s', locale => {
    const mixed = 'ABC~~ЁЇ Ж~ў~~ї ґ~<b>{{count}}</b>\n\r\t\0🥾e\u0301\uD800\uDC00\uDFFF'
    const values = [mixed, '~А', 'А~', 'А~Б', 'А~~Б', 'А Б', '~~А~~', 'А', '', 'A~~~', '\u0400\u04FF', '\uD800', '\uDC00']
    const alphabet = Array.from({ length: 0x100 }, (_, index) => String.fromCharCode(0x400 + index))
    let seed = 12345
    const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
    const random = Array.from({ length: 1000 }, () => Array.from({ length: next() % 24 }, () => {
      const unit = next()
      return String.fromCharCode(unit % 2 ? 0x400 + ((unit >>> 1) % 256) : (unit >>> 1) % 65536)
    }).join(''))
    const source = { common: Object.fromEntries([...values, ...alphabet, ...random].map((value, index) => [`v${index}`, value])),
      gamesStatic: { first: mixed, second: mixed, noun: mixed, noun_one: 'А~~Б', noun_other: 'Ёї' } }
    const code = emit(locale, source)
    expect(code).toContain('function unpackDeferredCatalogWithCyrillic(')
    expectSameRuntimeCatalog(evaluateRoot(code, locale), compileLocaleCatalog(source), locale)
    const map = evaluateRoot(code, locale)
    const first = map.get(hashTranslationKey('gamesStatic:first'))!
    const second = map.get(hashTranslationKey('gamesStatic:second'))!
    expect(first).not.toBe(second)
    first.value = 'changed'
    expect(second.value).toBe(mixed)
    const { ast, values: packed } = packedParts(code)
    expect(ast.statements.some(ts.isImportDeclaration)).toBe(false)
    const index = [...compileLocaleCatalog(source).keys()].indexOf(hashTranslationKey('common:v1'))
    const original = packed.elements[index]
    const bad = code.slice(0, original.getStart()) + JSON.stringify('~\u0000') + code.slice(original.getEnd())
    expect(() => evaluateRoot(bad, locale)).toThrow('Invalid packed catalog text')
  })

  it.each(['be', 'uk'] as const)('packs ordinary separators in one reversible %s text run', locale => {
    const separators = ' ,.!?:;—–«»()\n'
    const sentence = `А${separators}Б`
    const source = { common: {
      sentence, separators, latin: 'Google Maps (12), — !',
      markers: `~${separators}~~А~${separators}~Б~`,
      mixed: `А${separators}ABC\t\r🥾{{count}}~Б`,
      noun: sentence, noun_one: `А${separators}А`, noun_other: `Б${separators}Б`,
    } }
    const code = emit(locale, source)
    expect((packedValueSource(code, 'common:sentence').match(/~/g) || [])).toHaveLength(1)
    expect((packedValueSource(code, 'common:separators').match(/~/g) || [])).toHaveLength(1)
    expectSameRuntimeCatalog(evaluateRoot(code, locale), compileLocaleCatalog(source), locale)
    expect(packedParts(code).hashes).toEqual([...compileLocaleCatalog(source).keys()])
    expect(packedParts(code).ast.statements.some(ts.isImportDeclaration)).toBe(false)
  })

  it('preserves every real book-copy token and dispatch mode in the exact production browser registry', () => {
    const filename = path.resolve(ROOT, 'components/books/bookCopy.ts')
    const source = fs.readFileSync(filename, 'utf8')
    const keys = [...source.matchAll(/'books:(\w+)'/g)].map(([, key]) => key)
    expect(keys).toHaveLength(390)
    const transform = (file: string, envName = 'production', platform = 'web') => transformSync(source, {
      configFile: false, babelrc: false, filename: file, envName, caller: { name: 'metro', platform },
      parserOpts: { plugins: ['typescript'] },
      plugins: [[plugin, { projectRoot: ROOT, precompileDeferredCatalogs: true, catalogRevision: revision }]],
    })!.code!
    const ordinary = transform(path.resolve(ROOT, 'components/books/__ordinary_copy_probe__.ts'))
    const packed = transform(filename)
    expect(packed).toContain('function _decodeBookCopyText')
    expect(ordinary).not.toContain('decodeBookCopyText')
    expect(transform(filename, 'development')).not.toContain('decodeBookCopyText')
    expect(transform(filename, 'production', 'ios')).not.toContain('decodeBookCopyText')
    expect(transform(filename, 'production', 'android')).not.toContain('decodeBookCopyText')
    const imports = (code: string) => ts.createSourceFile('copy.ts', code, ts.ScriptTarget.Latest, true)
      .statements.filter(ts.isImportDeclaration).map(node => node.moduleSpecifier.getText())
    expect(imports(packed)).toEqual(imports(ordinary))
    const evaluate = (code: string) => {
      const result: Record<string, unknown> = {}
      const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
      new Function('exports', 'require', js)(result, (name: string) => {
        if (name === '@/i18n') return {
          translate: (...args: unknown[]) => ({ mode: 'literal-or-parameterized', args }),
          translatePlural: (...args: unknown[]) => ({ mode: 'plural', args }),
          formatNumber: (value: number) => String(value),
        }
        if (name === '@/i18n/useLocaleRevision') return { useLocaleRevision: () => undefined }
        throw new Error(`Unexpected book-copy runtime import: ${name}`)
      })
      return result.bookT as (key: string, params?: Record<string, unknown>) => unknown
    }
    const expected = evaluate(ordinary), actual = evaluate(packed)
    for (const key of keys) {
      expect(actual(key)).toEqual(expected(key))
      expect(actual(key, { count: 3, value: 'sample' })).toEqual(expected(key, { count: 3, value: 'sample' }))
    }
    expect(gzipSync(packed).length).toBeLessThan(gzipSync(ordinary).length)
  })

  it('rejects malformed length, alphabet, padding and duplicate packed keys in the emitted decoder', () => {
    const code = emit('en', { common: { a: 'first', b: 'second' } })
    const { encoded, hashes } = packedParts(code)
    const raw = Buffer.alloc(8)
    raw.writeUInt32LE(hashes[0], 0)
    raw.writeUInt32LE(hashes[0], 4)
    const replaceEncoded = (value: string) => code.slice(0, encoded.getStart()) + JSON.stringify(value) + code.slice(encoded.getEnd())
    const invalidPaddingBits = encoded.text.slice(0, -2) + 'B=' // 8-byte payload ends with one '='; low two pad bits must be zero
    for (const bad of [encoded.text.slice(1), '!' + encoded.text.slice(1), invalidPaddingBits, raw.toString('base64')]) {
      expect(() => evaluateRoot(replaceEncoded(bad), 'en')).toThrow('Invalid packed catalog')
    }
    expect([...evaluateRoot(emit('en', {}), 'en')]).toEqual([])
  })

  it.each([
    ['development', 'web'], ['test', 'web'], ['production', 'ios'], ['production', 'android'],
  ])('leaves the resource graph in %s/%s available to the ordinary compiler', (env, platform) => {
    const code = transformRoot('uk', { env, platform })
    expect(code).toContain('../locales/uk')
    expect(code).toContain('../catalogCompiler')
    expect(code).toContain('compileLocaleCatalog(ukResources)')
  })

  it('fails closed if a canonical deferred root gains executable work', () => {
    expect(() => transformRoot('uk', { source: rootSource('uk') + '\nperformUnexpectedWork();\n' }))
      .toThrow('Unexpected deferred catalog module shape')
  })

  it('preserves base-last plurals, explicit suffixes, missing bases and overwrite order', () => {
    const compiled = compileLocaleCatalog({
      first: { noun_other: 'many', noun_one: 'one', noun: 'base', orphan_few: 'orphan', 'second:shared': 'earlier' },
      'first:second': { shared: 'later' },
    })
    expect(compiled.get(hashTranslationKey('first:noun'))).toEqual({ value: 'base', plurals: { other: 'many', one: 'one' } })
    expect(compiled.get(hashTranslationKey('first:noun_one'))).toEqual({ value: 'one' })
    expect(compiled.get(hashTranslationKey('first:orphan_few'))).toEqual({ value: 'orphan' })
    expect(compiled.has(hashTranslationKey('first:orphan'))).toBe(false)
    expect(compiled.get(hashTranslationKey('first:second:shared'))).toEqual({ value: 'later' })
  })
})

describe('catalog external input revision', () => {
  let fixture: string
  beforeEach(() => {
    fs.mkdirSync(path.join(ROOT, '.codex-temp'), { recursive: true })
    fixture = fs.mkdtempSync(path.join(ROOT, '.codex-temp/i18n-catalog-inputs-'))
    for (const locale of ['ru', ...locales]) {
      const dir = path.join(fixture, 'i18n/locales', locale)
      fs.mkdirSync(path.join(dir, 'generated'), { recursive: true })
      fs.mkdirSync(path.join(dir, 'static'), { recursive: true })
      fs.writeFileSync(path.join(dir, 'index.ts'), `import { common } from './common'; export const ${locale}Resources = { common } as const;`)
      fs.writeFileSync(path.join(dir, 'common.ts'), "import data from './common.json'; export const common = { ...data } as const;")
      fs.writeFileSync(path.join(dir, 'common.json'), JSON.stringify({ value: 'oldvalue' }))
    }
  })
  afterEach(() => fs.rmSync(fixture, { recursive: true, force: true }))

  it('changes the warm-cache revision and both memoized readers for a same-size JSON edit', () => {
    const first = plugin.getCatalogRevision(fixture)
    const before = evaluateRoot(transformRoot('uk', { root: fixture, revision: first }), 'uk')
    expect(plugin.loadCatalogs(fixture, first).catalogs.get('uk')!.get('common:value')).toBe('oldvalue')
    const file = path.join(fixture, 'i18n/locales/uk/common.json')
    const stat = fs.statSync(file)
    fs.writeFileSync(file, JSON.stringify({ value: 'newvalue' }))
    fs.utimesSync(file, stat.atime, stat.mtime)
    const second = plugin.getCatalogRevision(fixture)
    expect(second).not.toBe(first)
    expect(plugin.getCatalogRevision(fixture)).toBe(second)
    const after = evaluateRoot(transformRoot('uk', { root: fixture, revision: second }), 'uk')
    expect(before.get(hashTranslationKey('common:value'))?.value).toBe('oldvalue')
    expect(after.get(hashTranslationKey('common:value'))?.value).toBe('newvalue')
    expect(plugin.loadCatalogs(fixture, second).catalogs.get('uk')!.get('common:value')).toBe('newvalue')
  })

  it('includes import graph wiring, not just leaf values, in the revision', () => {
    const first = plugin.getCatalogRevision(fixture)
    const file = path.join(fixture, 'i18n/locales/pl/index.ts')
    fs.appendFileSync(file, '\n// changed graph source\n')
    expect(plugin.getCatalogRevision(fixture)).not.toBe(first)
  })

  it('invalidates the catalog revision when either shared compiler or build plugin source changes', () => {
    const pluginFile = path.join(fixture, 'i18n/babel-inline-plugin.js')
    const compilerFile = path.join(fixture, 'i18n/catalogCompiler.js')
    fs.copyFileSync(path.join(ROOT, 'i18n/babel-inline-plugin.js'), pluginFile)
    fs.copyFileSync(path.join(ROOT, 'i18n/catalogCompiler.js'), compilerFile)
    const fixturePlugin = require(pluginFile) as typeof plugin
    const first = fixturePlugin.getCatalogRevision(fixture)
    fs.appendFileSync(compilerFile, '\n// compiler revision\n')
    const second = fixturePlugin.getCatalogRevision(fixture)
    expect(second).not.toBe(first)
    fs.appendFileSync(pluginFile, '\n// plugin revision\n')
    expect(fixturePlugin.getCatalogRevision(fixture)).not.toBe(second)
  })

  it('rejects an executable resource expression instead of shipping an incomplete catalog', () => {
    fs.writeFileSync(path.join(fixture, 'i18n/locales/uk/common.ts'), "export const common = { value: readTranslation() }")
    expect(() => plugin.getCatalogRevision(fixture)).toThrow('Unsupported catalog data expression')
  })

  it.each(['__proto__', '"__proto__"'])('rejects object-literal prototype setter syntax %s rather than inventing a translation', (key) => {
    fs.writeFileSync(path.join(fixture, 'i18n/locales/uk/common.ts'), `export const common = { value: 'ok', ${key}: 'not-an-own-key' }`)
    expect(() => plugin.getCatalogRevision(fixture)).toThrow('Unsupported catalog data expression')
  })

  it('preserves __proto__ as ordinary data when spread from JSON', () => {
    fs.writeFileSync(path.join(fixture, 'i18n/locales/uk/common.json'), '{"__proto__":"prototype-label","value":"ok"}')
    const current = plugin.getCatalogRevision(fixture)
    const emitted = evaluateRoot(transformRoot('uk', { root: fixture, revision: current }), 'uk')
    expect(emitted.get(hashTranslationKey('common:__proto__'))).toEqual({ value: 'prototype-label' })
  })

  it('rejects an import that escapes its locale tree', () => {
    fs.writeFileSync(path.join(fixture, 'i18n/locales/uk/index.ts'), "import { common } from '../ru/common'; export const ukResources = { common }")
    expect(() => plugin.getCatalogRevision(fixture)).toThrow('Catalog import escapes locale')
  })
})


// #5236: runtime translation keys are compiled to objects on web. A key
// placed in a TypeScript literal union crashes Metro before TS erasure.
it('compiles the actual quest step upgrade card for production web', () => {
  const filename = path.join(ROOT, 'components/quests/questWizardStepCard.tsx')
  const result = transformSync(fs.readFileSync(filename, 'utf8'), {
    configFile: false,
    babelrc: false,
    filename,
    envName: 'production',
    caller: { name: 'metro', platform: 'web' },
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [[plugin, { projectRoot: ROOT, precompileDeferredCatalogs: true, catalogRevision: revision }]],
  })
  expect(result?.code).toContain(hashTranslationKey('quests:questUpgrade.draftSaveFailed').toString(36))
  expect(result?.code).toContain(hashTranslationKey('quests:questUpgrade.cacheValidationFailed').toString(36))
})
