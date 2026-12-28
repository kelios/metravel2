/**
 * #4403: two web-only resolver routes keep unused or duplicated vendor code out
 * of the web export without changing what the code does.
 *
 * - `@cantoo/pdf-lib` imports only `converter` from the culori barrel. Its own
 *   import goes to `metro-stubs/pdf-lib-culori.js`, which registers every colour
 *   mode through culori's `bootstrap/all.js` and exports only `converter`.
 * - quill-delta requires the standalone `lodash.isequal` / `lodash.clonedeep`,
 *   while quill already ships lodash-es (#2360). Both resolve to CommonJS shims
 *   over the lodash-es modules, so the editor carries one copy.
 *
 * The routes are safe only while the stubs cover what the vendors import and
 * behave like the modules they replace; these checks fail first.
 */

import fs from 'fs'
import path from 'path'

import { makeTempDir, runNodeCli } from './cli-test-utils'

const ROOT = path.resolve(__dirname, '..', '..')
const NODE_MODULES = path.join(ROOT, 'node_modules')
const CULORI_STUB_REL = 'metro-stubs/pdf-lib-culori.js'
const PDF_LIB_DIR = path.join(NODE_MODULES, '@cantoo', 'pdf-lib')
const CULORI_DIR = path.dirname(require.resolve('culori/package.json'))

const listJsFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listJsFiles(full)
    return /\.(c|m)?js$/.test(entry.name) ? [full] : []
  })

const runNodeModule = (source: string): any => {
  const result = runNodeCli(['--input-type=module', '-e', source], {}, { cwd: ROOT })
  if (result.status !== 0) throw new Error(`node exited with ${result.status}: ${result.stderr}`)
  return JSON.parse(result.stdout)
}

const toFileUrl = (file: string) => `file://${file.split(path.sep).join('/')}`

describe('web vendor single-copy stubs (#4403)', () => {
  let resolveRequest: (ctx: any, name: string, platform: string) => any

  beforeAll(() => {
    jest.resetModules()
    resolveRequest = require(path.join(ROOT, 'metro.config.js'))?.resolver?.resolveRequest
  })

  const ctxFrom = (originModulePath: string) => ({
    originModulePath,
    customResolverOptions: { environment: 'client' },
    resolveRequest: (_c: any, name: string) => ({ filePath: `ORIG:${name}`, type: 'sourceFile' }),
  })
  const pdfLibColors = path.join(PDF_LIB_DIR, 'es', 'api', 'colors.js')
  const culoriStub = path.join(ROOT, CULORI_STUB_REL)

  describe('exact packed Advent fallback for production browser only', () => {
    const owner = path.join(ROOT, 'services/advent/loadCampaign.ts')
    const moduleName = '@/data/advent/2026.json'
    const browser = { ...ctxFrom(owner), dev: false }

    it('replaces only the audited browser importer and preserves source values and property order', () => {
      expect(resolveRequest(browser, moduleName, 'web').filePath).toBe(path.join(ROOT, 'metro-stubs/advent-campaign-web.js'))
      expect(resolveRequest({ ...browser, dev: true }, moduleName, 'web').filePath).toBe(`ORIG:${moduleName}`)
      for (const environment of ['node', 'react-server']) {
        expect(resolveRequest({ ...browser, customResolverOptions: { environment } }, moduleName, 'web').filePath).toBe(`ORIG:${moduleName}`)
      }
      for (const platform of ['android', 'ios']) expect(resolveRequest(browser, moduleName, platform).filePath).toBe(`ORIG:${moduleName}`)
      expect(resolveRequest({ ...ctxFrom(path.join(ROOT, 'app/+html.tsx')), dev: false }, moduleName, 'web').filePath).toBe(`ORIG:${moduleName}`)
      const canonical = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/advent/2026.json'), 'utf8'))
      const unpacked = require('../../metro-stubs/advent-campaign-web.js')
      expect(unpacked).toEqual(canonical)
      expect(JSON.stringify(unpacked)).toBe(JSON.stringify(canonical))
      const { assertPackedCampaign } = require('../../scripts/lib/advent-campaign-packing.js')
      expect(() => assertPackedCampaign(ROOT)).not.toThrow()
    })

    it('routes the actual production Babel-rewritten request, not just its source alias', () => {
      const { transformSync } = require('@babel/core')
      const transformed = transformSync(fs.readFileSync(owner, 'utf8'), {
        cwd: ROOT, filename: owner, configFile: path.join(ROOT, 'babel.config.js'), babelrc: false,
        envName: 'production', caller: { name: 'metro', platform: 'web', supportsStaticESM: true },
      })?.code ?? ''
      const request = transformed.match(/from\s*["']([^"']+\/advent\/2026\.json)["']/)?.[1]
      expect(request).toBe('../../data/advent/2026.json')
      if (request !== '../../data/advent/2026.json') throw new Error('Unexpected production Advent dependency')
      expect(resolveRequest(browser, request, 'web').filePath).toBe(path.join(ROOT, 'metro-stubs/advent-campaign-web.js'))
      expect(resolveRequest({ ...browser, dev: true }, request, 'web').filePath).toBe(`ORIG:${request}`)
      for (const environment of ['node', 'react-server']) {
        expect(resolveRequest({ ...browser, customResolverOptions: { environment } }, request, 'web').filePath).toBe(`ORIG:${request}`)
      }
      for (const platform of ['android', 'ios']) expect(resolveRequest(browser, request, platform).filePath).toBe(`ORIG:${request}`)
      const unknownOwner = { ...ctxFrom(path.join(ROOT, 'services/advent/unknown.ts')), dev: false }
      expect(resolveRequest(unknownOwner, request, 'web').filePath).toBe(`ORIG:${request}`)
      expect(resolveRequest(browser, '../../data/advent/2026.browser-packed.json', 'web').filePath).toBe('ORIG:../../data/advent/2026.browser-packed.json')
    })

    it('round-trips Unicode, keeps answer property order, and rejects stale source or data', () => {
      const { generatePackedCampaign, assertPackedCampaign } = require('../../scripts/lib/advent-campaign-packing.js')
      const { unpackCampaign } = require('../../metro-stubs/advent-campaign-codec.js')
      const raw = { doors: [{ answer: 'Ёї~~ А~Б — «текст»\n\0🥾\uD800', answer_pattern: ['~Ё', 'Ё~', 'A~~Б', '\u0400\u04FF'], day: 1 }] }
      const bytes = Buffer.from(JSON.stringify(raw))
      const result = generatePackedCampaign(bytes)
      expect(generatePackedCampaign(bytes)).toBe(result)
      expect(JSON.stringify(unpackCampaign(JSON.parse(result).payload))).toBe(JSON.stringify(raw))
      expect(() => generatePackedCampaign(Buffer.from('{"__proto__":{"a":1}}'))).toThrow('Unsupported packed Advent object key')
      const temp = makeTempDir('advent-packed-')
      try {
        fs.mkdirSync(path.join(temp, 'data/advent'), { recursive: true })
        fs.writeFileSync(path.join(temp, 'data/advent/2026.json'), bytes)
        const packed = path.join(temp, 'data/advent/2026.browser-packed.json')
        fs.writeFileSync(packed, result)
        expect(() => assertPackedCampaign(temp)).not.toThrow()
        fs.appendFileSync(packed, ' ')
        expect(() => assertPackedCampaign(temp)).toThrow('Stale packed Advent fallback')
        fs.writeFileSync(packed, result)
        fs.appendFileSync(path.join(temp, 'data/advent/2026.json'), '\n')
        expect(() => assertPackedCampaign(temp)).toThrow('Stale packed Advent fallback')
      } finally { fs.rmSync(temp, { recursive: true, force: true }) }
    })
  })

  describe('pdf cover standalone production browser build (#5275)', () => {
    const owner = path.join(ROOT, 'services/book/readyBooks/pdfCoverVendor.ts')
    const standalone = path.join(path.dirname(require.resolve('@cantoo/pdf-lib')), '../dist/pdf-lib.esm.min.js')
    const browser = { ...ctxFrom(owner), dev: false }

    it('uses the pinned distribution only for the cover vendor in production web client exports', () => {
      expect(resolveRequest(browser, '@cantoo/pdf-lib', 'web').filePath).toBe(standalone)
      expect(fs.existsSync(standalone)).toBe(true)
      expect(resolveRequest({ ...browser, dev: true }, '@cantoo/pdf-lib', 'web').filePath).toBe('ORIG:@cantoo/pdf-lib')
      for (const environment of ['node', 'react-server']) {
        const server = { ...browser, customResolverOptions: { environment } }
        expect(resolveRequest(server, '@cantoo/pdf-lib', 'web').filePath).toBe('ORIG:@cantoo/pdf-lib')
      }
      for (const platform of ['ios', 'android']) {
        expect(resolveRequest(browser, '@cantoo/pdf-lib', platform).filePath).toBe('ORIG:@cantoo/pdf-lib')
      }
      expect(resolveRequest({ ...browser, originModulePath: path.join(ROOT, 'utils/other.ts') }, '@cantoo/pdf-lib', 'web').filePath)
        .toBe('ORIG:@cantoo/pdf-lib')
    })

    it('exposes the same complete public export set without external imports', () => {
      const result = runNodeModule(`
        import { createRequire } from 'node:module'
        import { readFileSync } from 'node:fs'
        const require = createRequire(${JSON.stringify(path.join(ROOT, 'package.json'))})
        const source = readFileSync(${JSON.stringify(standalone)}, 'utf8')
        const standalone = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
        console.log(JSON.stringify({
          regular: Object.keys(require('@cantoo/pdf-lib')).sort(),
          standalone: Object.keys(standalone).sort()
        }))
      `)
      expect(result.regular).toContain('PDFDocument')
      expect(result.regular).toContain('rgb')
      expect(result.standalone).toEqual(result.regular)
    })
  })

  describe('pdf-lib culori stub', () => {
    it('routes only pdf-lib’s own web culori import to the stub', () => {
      expect(resolveRequest(ctxFrom(pdfLibColors), 'culori', 'web').filePath).toBe(culoriStub)

      expect(resolveRequest(ctxFrom(path.join(ROOT, 'utils', 'any.ts')), 'culori', 'web').filePath).toBe('ORIG:culori')
      expect(resolveRequest(ctxFrom(pdfLibColors), 'culori', 'ios').filePath).toBe('ORIG:culori')
      expect(resolveRequest(ctxFrom(pdfLibColors), 'culori', 'android').filePath).toBe('ORIG:culori')
    })

    it('resolves the stub’s culori/src imports inside the culori package, and only for the stub', () => {
      const stubSource = fs.readFileSync(culoriStub, 'utf8')
      const specifiers = [...stubSource.matchAll(/^(?:import|export)[^'\n]*'([^']+)'/gm)].map((m) => m[1])
      expect(specifiers).toEqual(['culori/src/bootstrap/all.js', 'culori/src/converter.js'])
      for (const specifier of specifiers) {
        const resolved = resolveRequest(ctxFrom(culoriStub), specifier, 'web').filePath
        expect(resolved).toBe(path.join(CULORI_DIR, specifier.slice('culori/'.length)))
        expect(fs.existsSync(resolved)).toBe(true)
      }
      expect(
        resolveRequest(ctxFrom(pdfLibColors), 'culori/src/converter.js', 'web').filePath,
      ).toBe('ORIG:culori/src/converter.js')
    })

    it('exports every name pdf-lib imports from culori', () => {
      const imported = new Set<string>()
      const otherForms: string[] = []
      for (const file of listJsFiles(PDF_LIB_DIR)) {
        const source = fs.readFileSync(file, 'utf8')
        const named = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]culori['"]/g)]
        for (const match of named) {
          for (const specifier of match[1].split(',')) {
            const name = specifier.trim().split(/\s+as\s+/)[0]
            if (name) imported.add(name)
          }
        }
        const references = source.match(/['"]culori['"]/g)?.length ?? 0
        // CommonJS builds require the culori bundle, which the web export never uses.
        const isCommonJsBuild = /[\\/]cjs[\\/]/.test(file)
        if (!isCommonJsBuild && references !== named.length) otherForms.push(path.relative(ROOT, file))
      }
      // Control: an empty scan would prove nothing.
      expect([...imported]).toEqual(['converter'])
      expect(otherForms).toEqual([])
    })

    it('registers the barrel’s colour modes, so converter parses every colour as before', () => {
      const barrel = fs.readFileSync(path.join(CULORI_DIR, 'src', 'index.js'), 'utf8')
      const all = fs.readFileSync(path.join(CULORI_DIR, 'src', 'bootstrap', 'all.js'), 'utf8')
      const useModes = (source: string) => [...source.matchAll(/useMode\((\w+)\)/g)].map((m) => m[1])
      expect(useModes(barrel).length).toBeGreaterThan(20)
      expect(useModes(all)).toEqual(useModes(barrel))

      const samples = [
        '#ff8000', '#f80', '#ff800080', 'rebeccapurple', 'transparent', 'rgb(10 20 30 / 50%)',
        'rgba(10, 20, 30, 0.5)', 'hsl(120deg 50% 50%)', 'hwb(200 10% 20%)', 'lab(50% 40 -20)',
        'lch(60% 40 120)', 'oklab(0.6 0.1 -0.1)', 'oklch(0.7 0.1 200)', 'color(display-p3 0.2 0.4 0.6)',
        'color(rec2020 0.3 0.3 0.3)', 'color(--cubehelix 120 1 0.5)', 'not-a-colour', '',
      ]
      const result = runNodeModule(`
        import { createRequire } from 'module'
        await import(${JSON.stringify(toFileUrl(path.join(CULORI_DIR, 'src', 'bootstrap', 'all.js')))})
        const { default: converter } = await import(${JSON.stringify(toFileUrl(path.join(CULORI_DIR, 'src', 'converter.js')))})
        const barrel = createRequire(${JSON.stringify(path.join(ROOT, 'package.json'))})('culori')
        const samples = ${JSON.stringify(samples)}
        const stub = converter('rgb'), full = barrel.converter('rgb')
        console.log(JSON.stringify(samples.map((s) => [stub(s) ?? null, full(s) ?? null])))
      `)
      expect(result).toHaveLength(samples.length)
      for (const [index, [stubbed, original]] of result.entries()) {
        expect({ sample: samples[index], value: stubbed }).toEqual({ sample: samples[index], value: original })
      }
      // Control: the samples really exercise parsing.
      expect(result.filter(([, original]: any[]) => original !== null).length).toBeGreaterThan(14)
    })
  })

  describe('quill-delta lodash shims', () => {
    const quillDelta = path.join(NODE_MODULES, 'quill-delta', 'dist', 'Delta.js')
    const shims = {
      'lodash.clonedeep': { file: 'metro-stubs/lodash.clonedeep.js', target: 'lodash-es/cloneDeep.js' },
      'lodash.isequal': { file: 'metro-stubs/lodash.isequal.js', target: 'lodash-es/isEqual.js' },
    }

    it('resolves the standalone packages to the lodash-es shims on web only', () => {
      for (const [name, { file, target }] of Object.entries(shims)) {
        expect(resolveRequest(ctxFrom(quillDelta), name, 'web').filePath).toBe(path.join(ROOT, file))
        expect(resolveRequest(ctxFrom(quillDelta), name, 'ios').filePath).toBe(`ORIG:${name}`)
        const source = fs.readFileSync(path.join(ROOT, file), 'utf8')
        expect(source).toContain(`module.exports = require('${target}').default`)
        expect(fs.existsSync(path.join(NODE_MODULES, target))).toBe(true)
      }
    })

    it('covers every lodash package quill-delta requires', () => {
      const required = new Set<string>()
      for (const file of listJsFiles(path.join(NODE_MODULES, 'quill-delta', 'dist'))) {
        const source = fs.readFileSync(file, 'utf8')
        for (const match of source.matchAll(/require\(["'](lodash[^"']*)["']\)/g)) required.add(match[1])
      }
      expect([...required].sort()).toEqual(Object.keys(shims).sort())
    })

    it('behaves like the standalone packages on Delta-shaped values', () => {
      const result = runNodeModule(`
        import { createRequire } from 'module'
        const require = createRequire(${JSON.stringify(path.join(ROOT, 'package.json'))})
        const { default: isEqual } = await import(${JSON.stringify(toFileUrl(path.join(NODE_MODULES, 'lodash-es', 'isEqual.js')))})
        const { default: cloneDeep } = await import(${JSON.stringify(toFileUrl(path.join(NODE_MODULES, 'lodash-es', 'cloneDeep.js')))})
        const legacyIsEqual = require('lodash.isequal'), legacyCloneDeep = require('lodash.clonedeep')
        const ops = [
          { insert: 'Hello', attributes: { bold: true, color: '#f00' } },
          { insert: { image: 'https://example.test/a.jpg' }, attributes: { width: '120' } },
          { retain: 3, attributes: { list: { type: 'ordered', depth: [1, 2] } } },
          { delete: 2 },
          { insert: '\\n', attributes: null },
        ]
        const pairs = [
          [ops, JSON.parse(JSON.stringify(ops))], [ops[0], ops[1]], [{ a: undefined }, {}], [[1, 2], [2, 1]],
          [new Date(0), new Date(0)], [NaN, NaN], [{ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] }], [null, undefined],
        ]
        const clones = ops.map((op) => { const copy = cloneDeep(op); return [copy !== op, legacyIsEqual(copy, legacyCloneDeep(op))] })
        console.log(JSON.stringify({
          equal: pairs.map(([a, b]) => [isEqual(a, b), legacyIsEqual(a, b)]),
          clones,
        }))
      `)
      for (const [shim, legacy] of result.equal) expect(shim).toBe(legacy)
      expect(result.equal.some(([value]: boolean[]) => value)).toBe(true)
      expect(result.equal.some(([value]: boolean[]) => !value)).toBe(true)
      expect(result.clones).toEqual(result.clones.map(() => [true, true]))
    })
  })

  // #4442: pdf-lib's ESM import and node-html-better-parser's require() picked the
  // two flavours of html-entities' conditional exports, so pdfCoverVendor carried
  // both entity tables. Web resolves every request to the one CommonJS build.
  describe('html-entities single copy (#4442)', () => {
    const cjsEntry = require.resolve('html-entities')
    const parserEntry = path.join(NODE_MODULES, 'node-html-better-parser', 'dist', 'src', 'index.js')
    const pdfLibImporters = listJsFiles(path.join(PDF_LIB_DIR, 'es'))
      .filter((file) => /from ['"]html-entities['"]/.test(fs.readFileSync(file, 'utf8')))

    it('routes the ESM and the CommonJS importer to the same CommonJS entry on web only', () => {
      expect(cjsEntry).toMatch(/html-entities[\\/]dist[\\/]commonjs[\\/]index\.js$/)
      expect(pdfLibImporters.length).toBeGreaterThan(0)
      for (const origin of [...pdfLibImporters, parserEntry]) {
        expect(resolveRequest(ctxFrom(origin), 'html-entities', 'web').filePath).toBe(cjsEntry)
        expect(resolveRequest(ctxFrom(origin), 'html-entities', 'android').filePath).toBe('ORIG:html-entities')
      }
    })

    it('uses the exact production browser shim only for its three audited importers', () => {
      const shim = path.join(ROOT, 'metro-stubs/html-entities-web.js')
      const importers = [parserEntry, path.join(ROOT, 'utils/editorVisibleText.ts'),
        path.join(ROOT, 'services/offline/offlineAssetHelpers.ts')]
      for (const origin of importers) {
        const ctx = { ...ctxFrom(origin), dev: false }
        expect(resolveRequest(ctx, 'html-entities', 'web').filePath).toBe(shim)
        expect(resolveRequest({ ...ctx, dev: true }, 'html-entities', 'web').filePath).toBe(cjsEntry)
        for (const environment of ['node', 'react-server']) {
          expect(resolveRequest({ ...ctx, customResolverOptions: { environment } }, 'html-entities', 'web').filePath).toBe(cjsEntry)
        }
        expect(resolveRequest(ctx, 'html-entities', 'android').filePath).toBe('ORIG:html-entities')
        expect(resolveRequest(ctx, 'html-entities', 'ios').filePath).toBe('ORIG:html-entities')
      }
      expect(resolveRequest({ ...ctxFrom(path.join(ROOT, 'utils/other.ts')), dev: false }, 'html-entities', 'web').filePath).toBe(cjsEntry)
      expect(resolveRequest({ ...ctxFrom(shim), dev: false }, 'entities/decode', 'web').filePath).toBe(require.resolve('entities/decode'))
    })

    it('preserves actual legacy HTML entity consumer behavior, including the complete named table and malformed/numeric cases', () => {
      const result = runNodeCli([path.join(ROOT, 'scripts/verify-html-entities-web-shim.js')], {}, { cwd: ROOT })
      expect(result.stderr).toBe('')
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Exact html-entities production-browser consumer parity')
    })

    it('exports from the CommonJS build every name the ESM importers use', () => {
      const names = new Set(pdfLibImporters.flatMap((file) => [
        ...fs.readFileSync(file, 'utf8').matchAll(/import\s*\{([^}]*)\}\s*from ['"]html-entities['"]/g),
      ].flatMap((match) => match[1].split(',').map((name) => name.trim().split(/\s+as\s+/)[0]).filter(Boolean))))
      expect(names.size).toBeGreaterThan(0)
      const cjs = require(cjsEntry)
      for (const name of names) expect(typeof cjs[name]).toBe('function')
      expect(cjs.encode('<a & b>')).toBe('&lt;a &amp; b&gt;')
    })
  })
})
