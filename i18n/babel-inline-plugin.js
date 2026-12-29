/* global Buffer, module, process, require, __filename */

const fs = require('fs')
const path = require('path')
const ts = require('typescript')
const crypto = require('crypto')
const { parse } = require('@babel/parser')
const { compileLocaleCatalog, hashTranslationKey } = require('./catalogCompiler')

const cache = new Map()
const runtimeResourceCache = new Map()
const TRANSLATE_IMPORTS = new Set(['translate', 'translatePlural'])
const PLURAL_SUFFIXES = ['one', 'few', 'many', 'other', 'zero', 'two']
// Scope of the Russian plural forms inlined into production web call sites (#4442).
const INLINE_PLURAL_SCOPE = 'inline'

// These catalogs are data modules, not executable build plugins. Resolve their
// real import/spread order without evaluating arbitrary TypeScript expressions.
const readRuntimeResourceGraph = (projectRoot, locale) => {
  if (!['ru', 'be', 'uk', 'pl', 'en'].includes(locale)) throw new Error(`Unknown catalog locale: ${locale}`)
  const localeRoot = path.resolve(projectRoot, 'i18n', 'locales', locale)
  const files = new Map()
  const modules = new Map()
  const visiting = new Set()
  const load = (filePath) => {
    if (!filePath.startsWith(`${localeRoot}${path.sep}`)) throw new Error(`Catalog import escapes locale: ${filePath}`)
    if (visiting.has(filePath)) throw new Error(`Circular catalog import: ${filePath}`)
    if (modules.has(filePath)) return modules.get(filePath)
    visiting.add(filePath)
    const source = fs.readFileSync(filePath, 'utf8')
    files.set(filePath, source)
    if (filePath.endsWith('.json')) {
      const result = { default: JSON.parse(source) }
      modules.set(filePath, result)
      visiting.delete(filePath)
      return result
    }
    const ast = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    if (ast.parseDiagnostics.length) throw new Error(`Invalid catalog TypeScript: ${filePath}`)
    const bindings = new Map()
    const exported = {}
    const fail = () => { throw new Error(`Unsupported catalog data expression: ${filePath}`) }
    const evaluate = (node) => {
      const expression = unwrapExpression(node)
      if (expression && (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression))) return expression.text
      if (expression && ts.isIdentifier(expression) && bindings.has(expression.text)) return bindings.get(expression.text)
      if (!expression || !ts.isObjectLiteralExpression(expression)) return fail()
      const result = {}
      const assign = (key, value) => Object.defineProperty(result, key, { value, enumerable: true, configurable: true, writable: true })
      for (const property of expression.properties) {
        if (ts.isSpreadAssignment(property)) {
          const spread = evaluate(property.expression)
          if (!spread || typeof spread !== 'object' || Array.isArray(spread)) return fail()
          for (const [key, value] of Object.entries(spread)) assign(key, value)
        } else if (ts.isShorthandPropertyAssignment(property) && !property.objectAssignmentInitializer) {
          assign(property.name.text, evaluate(property.name))
        } else if (ts.isPropertyAssignment(property) && (ts.isStringLiteral(property.name) || ts.isIdentifier(property.name))) {
          // Object-literal __proto__ is a prototype setter, unlike JSON/spread data.
          if (property.name.text === '__proto__') return fail()
          assign(property.name.text, evaluate(property.initializer))
        } else return fail()
      }
      return result
    }
    for (const statement of ast.statements) {
      if (ts.isImportDeclaration(statement)) {
        const clause = statement.importClause
        if (clause?.isTypeOnly) continue
        if (!clause || !ts.isStringLiteral(statement.moduleSpecifier) || !statement.moduleSpecifier.text.startsWith('.')) return fail()
        const target = path.resolve(path.dirname(filePath), statement.moduleSpecifier.text)
        const resolved = [target, `${target}.ts`, path.join(target, 'index.ts')]
          .find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile())
        if (!resolved) return fail()
        const imported = load(resolved)
        if (clause.name) {
          if (!Object.prototype.hasOwnProperty.call(imported, 'default')) return fail()
          bindings.set(clause.name.text, imported.default)
        }
        if (clause.namedBindings) {
          if (!ts.isNamedImports(clause.namedBindings)) return fail()
          for (const item of clause.namedBindings.elements) {
            if (item.isTypeOnly) continue
            const name = item.propertyName?.text || item.name.text
            if (!Object.prototype.hasOwnProperty.call(imported, name)) return fail()
            bindings.set(item.name.text, imported[name])
          }
        }
      } else if (ts.isVariableStatement(statement) && (statement.declarationList.flags & ts.NodeFlags.Const)) {
        for (const declaration of statement.declarationList.declarations) {
          if (!ts.isIdentifier(declaration.name)) return fail()
          const value = evaluate(declaration.initializer)
          bindings.set(declaration.name.text, value)
          if (ts.getCombinedModifierFlags(statement) & ts.ModifierFlags.Export) exported[declaration.name.text] = value
        }
      } else if (!ts.isTypeAliasDeclaration(statement) && !ts.isInterfaceDeclaration(statement) && !ts.isEmptyStatement(statement)) return fail()
    }
    modules.set(filePath, exported)
    visiting.delete(filePath)
    return exported
  }
  const resources = load(path.join(localeRoot, 'index.ts'))[`${locale}Resources`]
  if (!resources || typeof resources !== 'object' || !Object.keys(resources).length) throw new Error(`Missing runtime catalog: ${locale}`)
  for (const entries of Object.values(resources)) {
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) || Object.values(entries).some((value) => typeof value !== 'string')) {
      throw new Error(`Non-string runtime catalog data: ${locale}`)
    }
  }
  return { resources, files }
}

// Computed once at Metro/Babel configuration startup for an immutable build.
// The revision is also the memo key: tests and successive builds cannot reuse
// a flattened or ordered catalog from a different set of external inputs.
const getCatalogRevision = (projectRoot) => {
  const graphs = ['ru', 'be', 'uk', 'pl', 'en'].map((locale) => [locale, readRuntimeResourceGraph(projectRoot, locale)])
  const inputs = new Map(graphs.flatMap(([, graph]) => [...graph.files]))
  // The existing inline-key reader also scans runtime TS files directly. Keep
  // those inputs in the key even if a future index stops importing one of them.
  const collect = (directory) => {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      if (item.isDirectory() && item.name !== 'ssg') collect(path.join(directory, item.name))
      else if (item.isFile() && /\.(ts|json)$/.test(item.name)) {
        const file = path.join(directory, item.name)
        inputs.set(file, fs.readFileSync(file, 'utf8'))
      }
    }
  }
  // readCatalogs inlines every locale directory it finds, not only the five
  // runtime graphs: a new locale must move the warm-cache revision too (#2982).
  const localesRoot = path.join(projectRoot, 'i18n', 'locales')
  for (const entry of fs.readdirSync(localesRoot, { withFileTypes: true })) {
    if (entry.isDirectory()) collect(path.join(localesRoot, entry.name))
  }
  for (const file of [__filename, require.resolve('./catalogCompiler')]) inputs.set(file, fs.readFileSync(file, 'utf8'))
  const digest = crypto.createHash('sha256')
  for (const [file, source] of [...inputs].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const relative = file.startsWith(`${projectRoot}${path.sep}`) ? path.relative(projectRoot, file) : path.basename(file)
    digest.update(JSON.stringify([relative.replace(/\\/g, '/'), source]))
  }
  const revision = digest.digest('hex')
  for (const [locale, graph] of graphs) runtimeResourceCache.set(`${projectRoot}\0${locale}\0${revision}`, graph.resources)
  return revision
}

const loadRuntimeResources = (projectRoot, locale, revision) => {
  if (!revision) throw new Error('Production catalog input revision is required')
  const key = `${projectRoot}\0${locale}\0${revision}`
  if (!runtimeResourceCache.has(key) && getCatalogRevision(projectRoot) !== revision) {
    throw new Error('Catalog input revision changed during production transform')
  }
  return runtimeResourceCache.get(key)
}

const unwrapExpression = (expression) => {
  let current = expression
  while (
    current &&
    (ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isParenthesizedExpression(current))
  ) {
    current = current.expression
  }
  return current
}

const readObjectEntries = (filePath) => {
  const source = fs.readFileSync(filePath, 'utf8')
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  )
  const entries = new Map()
  const jsonImports = new Map()

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    const importName = statement.importClause?.name?.text
    const importPath = statement.moduleSpecifier
    if (
      !importName ||
      !ts.isStringLiteral(importPath) ||
      !importPath.text.endsWith('.json')
    ) {
      continue
    }
    jsonImports.set(
      importName,
      path.resolve(path.dirname(filePath), importPath.text),
    )
  }

  const visit = (node) => {
    const initializer = ts.isVariableDeclaration(node)
      ? unwrapExpression(node.initializer)
      : undefined
    if (initializer && ts.isObjectLiteralExpression(initializer)) {
      for (const property of initializer.properties) {
        if (
          ts.isSpreadAssignment(property) &&
          ts.isIdentifier(property.expression)
        ) {
          const jsonPath = jsonImports.get(property.expression.text)
          if (!jsonPath) continue
          const jsonEntries = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
          for (const [key, value] of Object.entries(jsonEntries)) {
            if (typeof value === 'string') entries.set(key, value)
          }
          continue
        }
        if (!ts.isPropertyAssignment(property)) continue
        const name = property.name
        const value = property.initializer
        if (
          (ts.isStringLiteral(name) || ts.isIdentifier(name)) &&
          (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value))
        ) {
          entries.set(name.text, value.text)
        }
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return entries
}

/** `quest_share` → `questShare`: имя namespace обязано совпасть с ключом рантайма. */
const toCamelCase = (value) =>
  value.replace(/_([a-z0-9])/g, (_match, character) => character.toUpperCase())

/**
 * SSG-only resources (#2399) live in `i18n/locales/<locale>/ssg/*_ssg.ts`
 * and get a `…Ssg` namespace. Runtime resources (`i18n/locales/<locale>/index.ts`)
 * never import them, so they are absent from the client locale chunks; the web
 * inliner reads the runtime set only, and the SSG generator reads both through
 * `loadSsgCatalogs`.
 */
const SSG_ONLY_NAMESPACE_SUFFIX = 'Ssg'
const isSsgOnlyNamespace = (namespace) => namespace.endsWith(SSG_ONLY_NAMESPACE_SUFFIX)

const readCatalogs = (projectRoot, { includeSsgOnly, revision = '' }) => {
  const cacheKey = `${projectRoot}\0${includeSsgOnly ? 'ssg' : 'runtime'}\0${revision}`
  const cached = cache.get(cacheKey)
  if (cached) return cached

  const localesRoot = path.join(projectRoot, 'i18n', 'locales')
  const localeCodes = fs
    .readdirSync(localesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((left, right) =>
      left === 'ru' ? -1 : right === 'ru' ? 1 : left.localeCompare(right),
    )
  const catalogs = new Map()

  for (const locale of localeCodes) {
    const localeRoot = path.join(localesRoot, locale)
    const catalog = new Map()
    const sources = [
      {
        directory: path.join(localeRoot, 'generated'),
        namespace: (name) => name.replace(/_\d+$/, ''),
      },
      {
        directory: path.join(localeRoot, 'static'),
        // Рантайм регистрирует статические каталоги camelCase-ключом:
        // `quest_share_static.ts` → `questShareStatic` (см.
        // `i18n/locales/<locale>/static/index.ts`). Отбрасывания `_static`
        // хватало только однословным именам — двусловный файл получал
        // `quest_shareStatic`, которого в рантайме нет, и весь namespace
        // печатался на web как «Перевод недоступен» (#1675).
        namespace: (name) => `${toCamelCase(name.replace(/_static$/, ''))}Static`,
      },
      ...(includeSsgOnly
        ? [{
            directory: path.join(localeRoot, 'ssg'),
            namespace: (name) =>
              `${toCamelCase(name.replace(/_ssg$/, ''))}${SSG_ONLY_NAMESPACE_SUFFIX}`,
          }]
        : []),
    ]

    for (const source of sources) {
      for (const fileName of fs.readdirSync(source.directory)) {
        if (!fileName.endsWith('.ts') || fileName === 'index.ts') continue
        const stem = fileName.slice(0, -3)
        const namespace = source.namespace(stem)
        for (const [key, value] of readObjectEntries(
          path.join(source.directory, fileName),
        )) {
          catalog.set(`${namespace}:${key}`, value)
        }
      }
    }

    // Hand-written feature namespaces (for example `offline.ts`) live next to
    // common.ts. They are part of runtime resources too and therefore must be
    // available to the web compile-time inliner just like generated chunks.
    for (const fileName of fs.readdirSync(localeRoot)) {
      if (!fileName.endsWith('.ts') || fileName === 'index.ts' || fileName === 'common.ts') continue
      const namespace = fileName.slice(0, -3)
      for (const [key, value] of readObjectEntries(path.join(localeRoot, fileName))) {
        catalog.set(`${namespace}:${key}`, value)
      }
    }

    for (const [key, value] of readObjectEntries(
      path.join(localeRoot, 'common.ts'),
    )) {
      catalog.set(`common:${key}`, value)
    }
    catalogs.set(locale, catalog)
  }

  const result = { localeCodes, catalogs }
  cache.set(cacheKey, result)
  return result
}

/** Runtime catalogs: exactly what `i18n/resources.ts` ships to the client. */
const loadCatalogs = (projectRoot, revision) => readCatalogs(projectRoot, { includeSsgOnly: false, revision })

/** Runtime plus SSG-only catalogs, for the SSG generator and its tests. */
const loadSsgCatalogs = (projectRoot) => readCatalogs(projectRoot, { includeSsgOnly: true })

const getImportedName = (callPath) => {
  const callee = callPath.get('callee')
  if (!callee.isIdentifier()) return null
  const binding = callPath.scope.getBinding(callee.node.name)
  if (!binding?.path.isImportSpecifier()) return null

  const declaration = binding.path.parentPath
  if (!declaration.isImportDeclaration()) return null
  const source = declaration.node.source.value
  if (source !== '@/i18n' && source !== '@/i18n/translate') return null

  const imported = binding.path.node.imported
  return imported.type === 'Identifier' ? imported.name : imported.value
}

const buildCompiledTranslation = (t, key, localeCodes, catalogs, compactHash, emitText = value => t.stringLiteral(value)) => {
  const values = localeCodes.map((locale) => [locale, catalogs.get(locale).get(key)])
  if (values.some(([, value]) => value === undefined)) return null

  const sourceCatalog = catalogs.get('ru')
  const sourceForms = PLURAL_SUFFIXES.flatMap((suffix) => {
    const value = sourceCatalog.get(`${key}_${suffix}`)
    return value === undefined ? [] : [[suffix, value]]
  })
  // #4442: production web inlines `p` into every call site (release total). The
  // runtime reads it as `p[category] ?? p.other ?? v` for any locale whose loaded
  // catalog has no forms, so only forms that change that result are kept.
  const pluralForms = compactHash && sourceForms.length
    ? Object.entries(pruneUnreachablePlurals(INLINE_PLURAL_SCOPE, {
      value: sourceCatalog.get(key), plurals: Object.fromEntries(sourceForms),
    }).plurals)
    : sourceForms

  return t.objectExpression([
    t.objectProperty(t.identifier('h'), compactHash
      ? t.stringLiteral(hashTranslationKey(key).toString(36))
      : t.numericLiteral(hashTranslationKey(key))),
    t.objectProperty(t.identifier('v'), emitText(sourceCatalog.get(key))),
    ...(pluralForms.length === 0
      ? []
      : [
          t.objectProperty(
            t.identifier('p'),
            t.objectExpression(
              pluralForms.map(([suffix, value]) =>
                t.objectProperty(t.identifier(suffix), emitText(value)),
              ),
            ),
          ),
        ]),
  ])
}

// #4442: categories the web runtime can select for a deferred locale. Intl.PluralRules
// and the i18n/pluralRules.js fallbacks agree on them (guarded by a test); English
// never selects `few`/`many`, which the locale files still carry for every plural.
const REACHABLE_PLURAL_CATEGORIES = Object.freeze({
  en: ['one', 'other'],
  be: ['one', 'few', 'many', 'other'],
  uk: ['one', 'few', 'many', 'other'],
  pl: ['one', 'few', 'many', 'other'],
  // Inlined Russian `p` serves every locale (its own or a missing deferred form):
  // the union of all their categories, Russian included.
  [INLINE_PLURAL_SCOPE]: ['one', 'few', 'many', 'other'],
})

// translate.web.ts selects `forms[category] ?? forms.other ?? value`. Keep only the
// forms that change that result: unreachable categories and copies of the fallback
// go. The plurals object itself stays (even empty): without it the runtime would
// fall back to the inlined Russian forms of the call site.
const pruneUnreachablePlurals = (locale, entry) => {
  const reachable = REACHABLE_PLURAL_CATEGORIES[locale]
  if (!reachable || !entry.plurals) return entry
  const fallback = entry.plurals.other ?? entry.value
  const plurals = {}
  for (const category of reachable) {
    const selected = category === 'other' ? fallback : entry.plurals[category] ?? fallback
    if (selected !== (category === 'other' ? entry.value : fallback)) plurals[category] = selected
  }
  return { value: entry.value, plurals }
}

// Pack the existing unsigned Map keys in their exact insertion order. Each
// locale keeps its own vector, so no extra shared chunk/request is introduced.
const encodeDeferredCatalogHashes = (entries) => {
  const bytes = Buffer.alloc(entries.length * 4)
  for (let index = 0; index < entries.length; index++) {
    const hash = entries[index][0]
    if (!Number.isInteger(hash) || hash < 0 || hash > 0xffffffff) throw new Error('Invalid deferred catalog hash')
    bytes.writeUInt32LE(hash, index * 4)
  }
  return bytes.toString('base64')
}

// Emitted verbatim into each production-web deferred module. A small local
// decoder, not a browser-global atob or a runtime dependency: the existing
// post-export boot-subset VM has neither Buffer nor atob. No translation or
// record sharing is introduced, and every key is recovered unsigned.
function unpackDeferredCatalog(encoded, values) {
  const bytes = values.length * 4
  const padding = (3 - bytes % 3) % 3
  const end = encoded.length - padding
  if (encoded.length !== Math.ceil(bytes / 3) * 4 || encoded.slice(end) !== '='.repeat(padding)) {
    throw new Error('Invalid packed catalog length')
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const result = new Map()
  let bits = 0, acc = 0, word = 0, written = 0, row = 0
  for (let index = 0; index < end; index++) {
    const digit = alphabet.indexOf(encoded[index])
    if (digit < 0) throw new Error('Invalid packed catalog digit')
    acc = (acc << 6) | digit
    bits += 6
    if (bits >= 8) {
      bits -= 8
      word |= ((acc >>> bits) & 255) << ((written % 4) * 8)
      written++
      if (written % 4 === 0) {
        const hash = word >>> 0
        if (row >= values.length || result.has(hash)) throw new Error('Invalid packed catalog key')
        const value = values[row++]
        result.set(hash, typeof value === 'string' ? { value } : value)
        word = 0
      }
    }
    // Retain only the not-yet-consumed bits and verify canonical padding below.
    acc &= (1 << bits) - 1
  }
  if (written !== bytes || row !== values.length || acc !== 0) throw new Error('Invalid packed catalog data')
  return result
}

// Production BE/UK catalogues contain long Cyrillic runs. Keep ordinary text
// separators in the same reversible ASCII run (as the Advent fallback does),
// avoiding repeated run boundaries without changing text, hashes, Map order,
// plural records, or introducing a new runtime module/request.
// A tilde opens/closes a run; a literal tilde in plain text is doubled.
// Characters outside the explicit alphabet (including arbitrary Unicode and
// lone UTF-16 surrogates) keep their original code units.
const CYRILLIC_TEXT = 'ЁЄІЇАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщыьэюяёєіїўґ ,.!?:;—–«»()\n'
const CYRILLIC_DIGITS = "!#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwx"
function packDeferredCyrillicText(text) {
  let packed = '', run = false
  for (const char of text) {
    const index = CYRILLIC_TEXT.indexOf(char)
    if (index >= 0) {
      if (!run) { packed += '~'; run = true }
      packed += CYRILLIC_DIGITS[index]
    } else {
      if (run) { packed += '~'; run = false }
      packed += char === '~' ? '~~' : char
    }
  }
  return packed
}

// Emitted as a closed local function only for these two locale modules. Fast
// path for unchanged non-Cyrillic strings; otherwise one linear pass with no
// decompressor, browser globals, or additional resource allocation beyond the
// decoded string itself. A final unterminated run ends at the string boundary.
function decodeDeferredCyrillicText(packed) {
  if (!packed.includes('~')) return packed
  let text = '', run = false
  for (let index = 0; index < packed.length; index++) {
    const char = packed[index]
    if (char === '~') {
      if (!run && packed[index + 1] === '~') { text += '~'; index++ }
      else run = !run
    } else if (run) {
      const digit = CYRILLIC_DIGITS.indexOf(char)
      if (digit < 0) throw new Error('Invalid packed catalog text')
      text += CYRILLIC_TEXT[digit]
    } else text += char
  }
  return text
}

// Hash validation and independent object allocation remain in the original
// decoder. Decode its private records in place before exposing the Map.
function unpackDeferredCatalogWithCyrillic(encoded, values) {
  const result = unpackDeferredCatalog(encoded, values)
  for (const entry of result.values()) {
    entry.value = decodeDeferredCyrillicText(entry.value)
    if (entry.plurals) {
      for (const key of Object.keys(entry.plurals)) entry.plurals[key] = decodeDeferredCyrillicText(entry.plurals[key])
    }
  }
  return result
}

// Game, quest and map labels (including explicit plural suffixes) often carry
// identical copy. Share immutable repeated strings in the deferred module
// while preserving the exact Map order and every independent plural object.
// Pool references can shrink source bytes while increasing transfer bytes: gzip
// already compresses nearby repeated literals particularly effectively. Charge
// references for that lost locality as well as their spelling. This calibrated
// estimate keeps existing namespace/hash boundaries and uses no runtime import.
const estimateDeferredPoolReferenceCost = (count) => count * 15 + 30
const buildDeferredCatalogBody = (t, locale, resources, estimateReferenceCost = estimateDeferredPoolReferenceCost) => {
  const entries = [...compileLocaleCatalog(resources)].map(([hash, entry]) => [hash, pruneUnreachablePlurals(locale, entry)])
  const scopedKeys = (namespaces) => {
    const scope = new Set(namespaces)
    const selected = Object.fromEntries(Object.entries(resources).filter(([namespace]) => scope.has(namespace)))
    const keys = new Set(compileLocaleCatalog(selected).keys())
    // Any colliding hash with an unscoped namespace stays in original form.
    const other = Object.fromEntries(Object.entries(resources).filter(([namespace]) => !scope.has(namespace)))
    for (const hash of compileLocaleCatalog(other).keys()) keys.delete(hash)
    return keys
  }
  const sharedKeys = scopedKeys(['gamesStatic', 'quests', 'map'])
  // #5275 generalizes the #4284 pair/object factory to every nonplural
  // record. String pooling remains scoped; each factory call creates fresh
  // records and preserves Map insertion order, including colliding hashes.
  const frequency = new Map()
  for (const [hash, entry] of entries) {
    if (!sharedKeys.has(hash)) continue
    for (const value of [entry.value, ...Object.values(entry.plurals || {})]) {
      frequency.set(value, (frequency.get(value) || 0) + 1)
    }
  }
  // A deterministic, compiler-owned estimate; production never supplies a
  // different cost. Keeping this input pure lets source tests compare the old
  // and current representation on exactly the same resource graph.
  const values = [...frequency].filter(([value, count]) =>
    count > 1 && Buffer.byteLength(JSON.stringify(value)) * (count - 1) > estimateReferenceCost(count)
  ).map(([value]) => value)
  const indices = new Map(values.map((value, index) => [value, index]))
  const pool = t.identifier('sharedText')
  const useCyrillicPacking = locale === 'be' || locale === 'uk'
  const packText = useCyrillicPacking ? packDeferredCyrillicText : value => value
  const literalValue = value => t.valueToNode(packText(value))
  const literal = (value) => indices.has(value)
    ? t.memberExpression(t.cloneNode(pool), t.numericLiteral(indices.get(value)), true)
    : literalValue(value)
  const emit = ([hash, entry]) => {
    if (!entry.plurals) return sharedKeys.has(hash) ? literal(entry.value) : literalValue(entry.value)
    if (!sharedKeys.has(hash) || ![entry.value, ...Object.values(entry.plurals || {})].some(value => indices.has(value))) {
      return useCyrillicPacking ? t.valueToNode({ value: packText(entry.value), plurals: Object.fromEntries(
        Object.entries(entry.plurals).map(([key, value]) => [key, packText(value)]),
      ) }) : t.valueToNode(entry)
    }
    return t.objectExpression([
      t.objectProperty(t.identifier('value'), literal(entry.value)),
      t.objectProperty(t.identifier('plurals'), t.objectExpression(
        Object.entries(entry.plurals).map(([key, value]) => t.objectProperty(t.identifier(key), literal(value))),
      )),
    ])
  }
  const body = values.length
    ? [t.variableDeclaration('const', [t.variableDeclarator(pool, t.valueToNode(values.map(packText)))])]
    : []
  // The decoder body is fixed compiler-owned source, not a resource string.
  // Reparse it as a new AST per transform so Babel/Metro may minify normally.
  body.push(...parse(unpackDeferredCatalog.toString()).program.body)
  if (useCyrillicPacking) {
    body.push(t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier('CYRILLIC_TEXT'), t.stringLiteral(CYRILLIC_TEXT)),
      t.variableDeclarator(t.identifier('CYRILLIC_DIGITS'), t.stringLiteral(CYRILLIC_DIGITS)),
    ]))
    body.push(...parse(decodeDeferredCyrillicText.toString()).program.body)
    body.push(...parse(unpackDeferredCatalogWithCyrillic.toString()).program.body)
  }
  body.push(t.exportNamedDeclaration(t.variableDeclaration('const', [t.variableDeclarator(
    t.identifier(`${locale}Catalog`), t.callExpression(t.identifier(useCyrillicPacking ? 'unpackDeferredCatalogWithCyrillic' : 'unpackDeferredCatalog'), [
      t.stringLiteral(encodeDeferredCatalogHashes(entries)), t.arrayExpression(entries.map(emit)),
    ]),
  )])))
  return body
}

function inlineLocalizedTranslations(api, options = {}) {
  const { types: t } = api
  const precompile = options.precompileDeferredCatalogs === true
    && api.env('production') && api.caller((caller) => caller?.platform === 'web')
  return {
    name: 'metravel-inline-localized-translations',
    visitor: {
      Program(programPath, state) {
        const projectRoot = state.opts.projectRoot || process.cwd()
        const filename = state.filename || ''
        if (filename.includes(`${path.sep}i18n${path.sep}locales${path.sep}`)) return

        const deferred = /^(be|uk|pl|en)$/.exec(path.basename(filename, '.ts').replace(/^locale-/, ''))
        if (precompile && deferred && filename === path.resolve(projectRoot, 'i18n', 'deferred', `locale-${deferred[1]}.ts`)) {
          const locale = deferred[1]
          const body = programPath.node.body
          const namedImport = (node, source, name) => t.isImportDeclaration(node) && node.source.value === source && node.specifiers.length === 1 && t.isImportSpecifier(node.specifiers[0]) && t.isIdentifier(node.specifiers[0].imported, { name }) && t.isIdentifier(node.specifiers[0].local, { name })
          const exported = body[2]
          const declaration = t.isExportNamedDeclaration(exported) && exported.declaration
          const variable = t.isVariableDeclaration(declaration, { kind: 'const' }) && declaration.declarations.length === 1 && declaration.declarations[0]
          if (body.length !== 3 || !namedImport(body[0], '../catalogCompiler', 'compileLocaleCatalog') || !namedImport(body[1], `../locales/${locale}`, `${locale}Resources`) || !variable || !t.isIdentifier(variable.id, { name: `${locale}Catalog` }) || !t.isCallExpression(variable.init) || !t.isIdentifier(variable.init.callee, { name: 'compileLocaleCatalog' }) || variable.init.arguments.length !== 1 || !t.isIdentifier(variable.init.arguments[0], { name: `${locale}Resources` })) {
            throw programPath.buildCodeFrameError(`Unexpected deferred catalog module shape: ${locale}`)
          }
          const resources = loadRuntimeResources(projectRoot, locale, state.opts.catalogRevision)
          programPath.node.body = buildDeferredCatalogBody(t, locale, resources)
          return
        }

        const { localeCodes, catalogs } = loadCatalogs(projectRoot, state.opts.catalogRevision)
        const sourceCatalog = catalogs.get('ru')

        // The large, static book-copy registry owns hundreds of Russian fallback
        // strings. Decode the same reversible representation locally at module
        // initialization; callers still receive ordinary {h,v,p} records. Keep
        // the change on this exact production-web module, with no imported codec,
        // new request, or effect on native/dev and other call sites.
        const bookDecoder = precompile && filename === path.resolve(projectRoot, 'components/books/bookCopy.ts')
          ? programPath.scope.generateUidIdentifier('decodeBookCopyText')
          : null
        let bookPackingUsed = false
        const emitText = value => {
          // Keep unrelated Latin-only values literal. A complete Cyrillic
          // subset retains compression locality across short and long labels.
          if (bookDecoder && /[\u0400-\u04ff]/.test(value)) {
            bookPackingUsed = true
            return t.callExpression(t.cloneNode(bookDecoder), [t.stringLiteral(packDeferredCyrillicText(value))])
          }
          return t.stringLiteral(value)
        }

        programPath.traverse({
          CallExpression(callPath) {
            const importedName = getImportedName(callPath)
            if (!TRANSLATE_IMPORTS.has(importedName)) return

            const firstArgument = callPath.get('arguments.0')
            if (!firstArgument?.isStringLiteral()) return
            const compiled = buildCompiledTranslation(
              t,
              firstArgument.node.value,
              localeCodes,
              catalogs,
              precompile,
              emitText,
            )
            if (compiled) firstArgument.replaceWith(compiled)
          },
          StringLiteral(stringPath) {
            if (!sourceCatalog.has(stringPath.node.value)) return
            const compiled = buildCompiledTranslation(
              t,
              stringPath.node.value,
              localeCodes,
              catalogs,
              precompile,
              emitText,
            )
            if (compiled) stringPath.replaceWith(compiled)
          },
        })
        if (bookPackingUsed) {
          const decoder = parse(decodeDeferredCyrillicText.toString()).program.body[0]
          decoder.id = t.cloneNode(bookDecoder)
          decoder.body.body.unshift(t.variableDeclaration('const', [
            t.variableDeclarator(t.identifier('CYRILLIC_TEXT'), t.stringLiteral(CYRILLIC_TEXT)),
            t.variableDeclarator(t.identifier('CYRILLIC_DIGITS'), t.stringLiteral(CYRILLIC_DIGITS)),
          ]))
          programPath.node.body.push(decoder)
        }
      },
    },
  }
}

module.exports = inlineLocalizedTranslations
// The production SSG generator reads the same RU baseline as the web inliner.
// Exporting the existing catalog reader keeps static HTML and hydrated SEO copy
// on one source without teaching a second parser about TypeScript resources.
module.exports.loadCatalogs = loadCatalogs
module.exports.loadSsgCatalogs = loadSsgCatalogs
module.exports.isSsgOnlyNamespace = isSsgOnlyNamespace
module.exports.getCatalogRevision = getCatalogRevision
module.exports.loadRuntimeResources = loadRuntimeResources
module.exports.buildDeferredCatalogBody = buildDeferredCatalogBody
