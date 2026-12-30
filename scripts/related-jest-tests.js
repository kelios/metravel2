'use strict'

/**
 * Jest-тесты, связанные с изменёнными файлами (#3468, RED-TEST-ON-MAIN-OUTSIDE-GATE-001).
 * Правило и замеры — `scripts/pre-push-guards.js` → `RELATED_TESTS_RULE`; запуск —
 * шаг `pre-push-guards` (`scripts/run-pre-push-guards.js`) и `npm run test:related`.
 *
 * Выбирается объединение источников:
 *   graph        — тесты, которые импортируют изменённый модуль напрямую или
 *                  транзитивно: граф зависимостей самого Jest
 *                  (`jest --listTests --findRelatedTests`), а не свой разбор импортов;
 *   mocks        — тесты, которые подменяют изменённый модуль (`jest.mock`,
 *                  `jest.doMock` по пути). Граф их не гарантирует: на 22.11.2026
 *                  в репозитории 57 пар «тест → подменённый модуль» вне графа
 *                  (платформенные файлы `*.web.tsx`, модуль за другой подменой);
 *   docContracts — тесты, читающие изменённый документ по литералу пути (#3371);
 *   dataSuites   — собственный набор данных вместо графа (локали → `__tests__/i18n`);
 *   treeScanners — тесты, которые сами обходят каталог (`RELATED_TESTS_RULE.treeScanners`):
 *                  нарушение приносит новый файл, граф импортов его не видит (#3682);
 *   patchContracts — тесты, которые грузят пакет изменённого `patches/*.patch` или читают
 *                  его установленные файлы: `node_modules` в граф Jest не входит (#3929);
 *   scriptContracts — тесты исполняемого файла без расширения (`githooks/pre-push`): строят
 *                  путь к его каталогу сами или через загрузчик из `scripts/` — модуль, который
 *                  этот путь строит (`install-git-hooks.js` → `HOOKS_DIR`), и граф загрузчика.
 *
 * Потолок: граф больше `RELATED_TESTS_RULE.ceiling` не усекается молча — идут
 * только обязательные (изменённые тесты, mocks, docContracts, dataSuites,
 * treeScanners, patchContracts, scriptContracts), а
 * отчёт называет число незапущенных и команду, которой их прогнать. Так же
 * называется весь остальной набор, когда diff меняет конфигурацию Jest
 * (`RELATED_TESTS_RULE.wholeSuiteInputs`): `full` тогда запускает набор целиком.
 */

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
const { createHash } = require('crypto')
const { RELATED_TESTS_RULE } = require('./pre-push-guards')

// Jest берётся от самого скрипта, а конфиг — из каталога проекта (`cwd`).
const JEST_BIN_PATH = path.join(__dirname, '..', 'node_modules', 'jest', 'bin', 'jest.js')
const TESTS_ROOT = '__tests__'
const TEST_FILE_PATTERN = /\.test\.[jt]sx?$/
const MODULE_EXTENSION_PATTERN = /\.(?:[cm]?[jt]sx?|json)$/
const PLATFORM_SUFFIX_PATTERN = /\.(?:web|native|ios|android)$/
// Текстовые файлы вне графа импортов: документы, данные, shell/python-скрипты, CI-конфиги и патчи.
// Их контракт — тест, читающий файл по пути (`deploy-prod.test.ts` → `'scripts/deploy-prod.sh'`).
const DOC_CONTRACT_PATTERN = /\.(?:md|json|sh|py|ya?ml|patch)$/
// Каталоги, где лежат загрузчики исполняемых файлов: модули, которые строят путь к ним и
// запускают или устанавливают их (`scripts/install-git-hooks.js` → `core.hooksPath=githooks`).
const SCRIPT_LOADER_ROOTS = ['scripts']
const SHEBANG = '#!'
// Контракты скриптов `package.json` уже держит `test:governance` из того же шага,
// а литерал `'package.json'` читают десятки тестов-фикстур. `.gitignore` не пропускается:
// из 10 тестов с его литералом 8 лишь пишут его в git-фикстуру, но настоящий файл читает
// `guard-root-scratch-artifacts.test.ts`, а правка `.gitignore` редкая (3 раза с 21.09).
const DOC_CONTRACT_SKIP = new Set(['package.json'])
// Псевдоним корня из `jest.config.js` → `moduleNameMapper` (`'^@/(.*)$': '<rootDir>/$1'`).
const ROOT_ALIAS = '@/'
// `path.join(ROOT, 'config', 'bundle-budget.json')`: путь к документу, собранный из сегментов.
// Аргументы — без вложенных вызовов глубже одного (`process.cwd()`, `path.dirname(x)`).
const PATH_JOIN_CALL_PATTERN = /(?:\bpath\s*\.\s*|(?<![.\w]))(?:join|resolve)\s*\(((?:[^()]|\([^()]*\))*)\)/g
const QUOTED_SEGMENT_PATTERN = /(['"])([^'"\n]*)\1/g
const MOCK_CALL_PATTERN = /\bjest\s*\.\s*(?:mock|doMock|unstable_mockModule|setMock)\s*\(\s*(['"`])([^'"`\n]+)\1/g
const REQUIRE_ACTUAL_PATTERN = /\brequireActual\s*(?:<[^>\n]*>)?\s*\(\s*(['"`])([^'"`\n]+)\1/g
// Имя файла patch-package (`getPackageDetailsFromPatchFilename`): `@expo+metro-config+58.0.19.patch`
// → `@expo/metro-config`; вложенный `parent++child+1.0.0.patch` → `child` (патчится внутренний
// пакет); за версией бывают `.dev` и последовательность `+001+name` (patch-package 8).
const PATCH_FILE_PATTERN = /^patches\/([^/]+?)(?:\.dev)?\.patch$/
const INSTALLED_ROOT = 'node_modules/'

const toPosix = (filePath) => String(filePath || '').replace(/\\/g, '/')
const uniqueSorted = (list) => [...new Set(list)].sort()
const isTestFile = (filePath) => filePath.startsWith(`${TESTS_ROOT}/`) && TEST_FILE_PATTERN.test(filePath)
const dataSuiteFor = (filePath) => RELATED_TESTS_RULE.dataSuites.find((suite) => filePath.startsWith(suite.prefix))
const matchesInput = (filePath, input) => (input.endsWith('/') ? filePath.startsWith(input) : filePath === input)
// `githooks/pre-push`, `ios/Podfile`, `.gitignore`: у имени нет расширения (ведущая точка — не оно).
const isExtensionless = (filePath) => !path.posix.basename(filePath).slice(1).includes('.')

const isExtensionlessCandidate = (filePath) => isExtensionless(filePath)
  && !path.posix.basename(filePath).startsWith('.')
  && !filePath.startsWith(`${TESTS_ROOT}/`)

/** Лежит ли файл как исполняемый: бит исполнения или shebang. Нечитаемый — нет. */
const isExecutableOnDisk = (absolute) => {
  try {
    const stat = fs.statSync(absolute)
    if (!stat.isFile()) return false
    if (stat.mode & 0o111) return true
    const head = Buffer.alloc(SHEBANG.length)
    const fd = fs.openSync(absolute, 'r')
    try {
      fs.readSync(fd, head, 0, SHEBANG.length, 0)
    } finally {
      fs.closeSync(fd)
    }
    return head.toString('utf8') === SHEBANG
  } catch {
    return false
  }
}

/**
 * Исполняемый файл без расширения: shebang или бит исполнения. Удалённый файл прочесть
 * нельзя — он считается исполняемым, если рядом лежит другой исполняемый файл без
 * расширения (удалённый хук из `githooks/`), а не всякий `LICENSE` или `Dockerfile`.
 */
const isExtensionlessExecutable = (filePath, root) => {
  if (!isExtensionlessCandidate(filePath)) return false
  const absolute = path.join(root, filePath)
  if (fs.existsSync(absolute)) return isExecutableOnDisk(absolute)
  const dir = path.posix.dirname(filePath)
  let siblings
  try {
    siblings = fs.readdirSync(path.join(root, dir))
  } catch {
    return false
  }
  return siblings.some((name) => isExtensionlessCandidate(`${dir}/${name}`) && isExecutableOnDisk(path.join(root, dir, name)))
}

/** Файл вне графа импортов, чей контракт — тест, который читает его по пути. */
const isPathContractFile = (filePath) => (DOC_CONTRACT_PATTERN.test(filePath) || isExtensionless(filePath))
  && !DOC_CONTRACT_SKIP.has(filePath)
  && !filePath.startsWith(`${TESTS_ROOT}/`)

/** Сканеры дерева, чей каталог или файл задет diff'ом; отсутствующий в проекте тест не выбирается. */
const findTreeScannerTests = (changedFiles, scanners = RELATED_TESTS_RULE.treeScanners, testFiles = []) => {
  const existing = new Set(testFiles)
  const files = (changedFiles || []).map(toPosix)
  return uniqueSorted(scanners
    .filter((scanner) => existing.has(scanner.test))
    .filter((scanner) => files.some((file) => scanner.inputs.some((input) => matchesInput(file, input))))
    .map((scanner) => scanner.test))
}

const listTestFiles = (root, dir = TESTS_ROOT) => {
  let entries
  try {
    entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true })
  } catch {
    return []
  }
  return entries.flatMap((entry) => {
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) return listTestFiles(root, rel)
    return entry.isFile() && TEST_FILE_PATTERN.test(entry.name) ? [rel] : []
  })
}

/** Исходники тестов читаются один раз на отбор: их просматривают и подмены, и контракты документов. */
const createTestIndex = (root) => {
  let files = null
  const sources = new Map()
  return {
    files: () => {
      if (!files) files = listTestFiles(root).sort()
      return files
    },
    source: (file) => {
      if (!sources.has(file)) sources.set(file, fs.readFileSync(path.join(root, file), 'utf8'))
      return sources.get(file)
    },
  }
}

/**
 * Jest-контракты изменённых документов и данных. Тест, который читает документ
 * по литералу пути (`'docs/features/ai-assistant.md'`), краснеет от правки
 * одного документа, а граф импортов такой связи не знает: так
 * `metravel-llm-manifest.test.ts` ушёл в `main` красным с полным sha256 в
 * документе ассистента (`781314569`, #3357). Ищется путь в одинарных или
 * двойных кавычках — то есть в коде теста; упоминание в комментарии (обратные
 * кавычки) тест не выбирает. Путь, собранный из сегментов
 * (`path.join(ROOT, 'config', 'bundle-budget.json')`), тоже считается (#3472):
 * литерала целиком в таком тесте нет, и шаг его не выбирал. Файл без расширения
 * (`githooks/pre-commit`) — такой же документ: граф Jest его не знает.
 */
const findDocContractTests = (changedFiles, root = process.cwd(), index = createTestIndex(root)) => {
  const docs = uniqueSorted((changedFiles || []).map(toPosix)).filter(isPathContractFile)
  if (!docs.length) return []
  const needles = docs.flatMap((file) => [`'${file}'`, `"${file}"`])
  const docSet = new Set(docs)
  return index.files().filter((file) => {
    const source = index.source(file)
    return needles.some((needle) => source.includes(needle)) || joinedPaths(source).some((joined) => docSet.has(joined))
  })
}

/**
 * Пути, которые тест собирает через `path.join` / `path.resolve`: строковые
 * сегменты вызова по порядку, без `.` и `..`. Сегменты-переменные (корень
 * репозитория, `__dirname`) в путь не входят, поэтому совпадение ищется только
 * с полным путём документа от корня: `path.join(dir, 'summary.md')` фикстуры
 * документ `docs/summary.md` не выбирает.
 */
const joinedPaths = (source, { minSegments = 2 } = {}) => {
  if (!source.includes('join') && !source.includes('resolve')) return []
  const joined = []
  for (const call of source.matchAll(PATH_JOIN_CALL_PATTERN)) {
    const segments = [...call[1].matchAll(QUOTED_SEGMENT_PATTERN)]
      .flatMap((match) => toPosix(match[2]).split('/'))
      .filter((segment) => segment && segment !== '.' && segment !== '..')
    if (segments.length >= minSegments) joined.push(segments.join('/'))
  }
  return joined
}

/**
 * Указывает ли исходник на каталог: строит путь к нему через `path.join` / `path.resolve`
 * (один сегмент тоже считается: `HOOKS_DIR` строится из корня и имени каталога) или
 * называет его литералом в кавычках с косой чертой на конце. Голое имя каталога в
 * кавычках не считается: так оно стоит и в списках каталогов, которые сканер
 * пропускает (`authTokenKeys.test.ts`). Как и у документов, упоминание в комментарии
 * (обратные кавычки) не считается.
 */
const pointsToDirectory = (source, dir) => {
  const name = dir.split('/').pop()
  if (!source.includes(name)) return false
  return source.includes(`'${dir}/'`) || source.includes(`"${dir}/"`)
    || joinedPaths(source, { minSegments: 1 }).includes(dir)
}

const listLoaderModules = (root, dir) => {
  let entries
  try {
    entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true })
  } catch {
    return []
  }
  return entries.flatMap((entry) => {
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listLoaderModules(root, rel)
    return entry.isFile() && MODULE_EXTENSION_PATTERN.test(entry.name) && !rel.endsWith('.json') ? [rel] : []
  })
}

/**
 * Исполняемые файлы без расширения и их загрузчики. Хук `githooks/pre-push` тест
 * запускает не по пути к файлу, а через каталог: `install-git-hooks.test.ts`
 * ставит `core.hooksPath` на `HOOKS_DIR` из `scripts/install-git-hooks.js`.
 * 21.12.2026 правка pre-push (`6d8ed9c48`) сломала этот тест, а шаг его не выбрал:
 * у хука нет расширения, граф Jest и поиск по пути документа его не видели.
 *
 * `tests` — тесты, которые сами строят путь к каталогу изменённого файла;
 * `loaders` — модули из `SCRIPT_LOADER_ROOTS`, которые строят путь к каталогу или
 * называют файл (их тесты находит граф Jest).
 */
const findExecutableScriptReferences = (changedFiles, root = process.cwd(), index = createTestIndex(root), loaderRoots = SCRIPT_LOADER_ROOTS) => {
  const scripts = uniqueSorted((changedFiles || []).map(toPosix))
    .filter((file) => file.includes('/') && isExtensionlessExecutable(file, root))
  if (!scripts.length) return { tests: [], loaders: [] }
  const dirs = uniqueSorted(scripts.map((file) => path.posix.dirname(file)))
  // Путь к самому файлу — литералом или из сегментов (`path.join(ROOT, <каталог>, <имя>)`).
  const points = (source) => dirs.some((dir) => pointsToDirectory(source, dir))
    || scripts.some((file) => source.includes(`'${file}'`) || source.includes(`"${file}"`))
    || joinedPaths(source).some((joined) => scripts.includes(joined))
  const tests = index.files().filter((file) => points(index.source(file)))
  const loaders = loaderRoots
    .flatMap((dir) => listLoaderModules(root, dir))
    .filter((file) => points(fs.readFileSync(path.join(root, file), 'utf8')))
  return { tests: uniqueSorted(tests), loaders: uniqueSorted(loaders) }
}

const patchedPackageOf = (filePath) => {
  const match = PATCH_FILE_PATTERN.exec(toPosix(filePath))
  if (!match) return ''
  const parts = match[1].split('++').pop().split('+')
  const nameParts = parts[0].startsWith('@') ? 2 : 1
  // Без версии patch-package файл не применяет.
  return parts.length > nameParts ? parts.slice(0, nameParts).join('/') : ''
}

/** Конфигурация Jest и патч пакета из его setup: граф по ним пуст, затронут весь набор. */
const isWholeSuiteInput = (filePath) => RELATED_TESTS_RULE.wholeSuiteInputs.some((input) => matchesInput(filePath, input))
  || RELATED_TESTS_RULE.wholeSuitePatchedPackages.includes(patchedPackageOf(filePath))

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Литерал в одинарных или двойных кавычках, который указывает внутрь пакета:
 * спецификатор (`'expo-router/build/x.js'`) или путь к установленному файлу
 * (`'node_modules/expo-router/head.js'`). Обратные кавычки — упоминание в
 * комментарии — тест не выбирают, как и у контрактов документов.
 */
const packageLiteralPattern = (name) => new RegExp(`(['"])((?:[^'"\\n]*/)?${escapeRegExp(name)}(?:/[^'"\\n]*)?)\\1`, 'g')

/**
 * Грузит ли тест сам пакет. Подмена целиком (`jest.mock('expo-router', …)`) кода
 * пакета не исполняет, поэтому подменённый спецификатор считается, только если
 * тот же тест берёт настоящий модуль через `jest.requireActual`. Путь к файлу
 * пакета в `node_modules` — литералом или из сегментов `path.join` — считается всегда.
 */
const loadsPatchedPackage = (source, name) => {
  const installed = `${INSTALLED_ROOT}${name}/`
  if (source.includes(name)) {
    const specifiersOf = (pattern) => new Set([...source.matchAll(pattern)].map((match) => match[2]))
    const mocked = specifiersOf(MOCK_CALL_PATTERN)
    const actual = specifiersOf(REQUIRE_ACTUAL_PATTERN)
    for (const match of source.matchAll(packageLiteralPattern(name))) {
      const literal = match[2]
      if (`${literal}/`.includes(installed)) return true
      const isSpecifier = literal === name || literal.startsWith(`${name}/`)
      if (isSpecifier && (!mocked.has(literal) || actual.has(literal))) return true
    }
  }
  return source.includes('node_modules') && joinedPaths(source).some((joined) => `${joined}/`.includes(installed))
}

/**
 * Контрактные тесты изменённого патча зависимости (#3929). Патч правит файлы в
 * `node_modules`, а граф Jest их не знает (`--findRelatedTests` по такому файлу
 * — 0 тестов): `2d27d0680` добавил поле в событие `replace` патчем
 * `expo-router`, и `ExpoWebBrowserHistory.test.ts`, который импортирует
 * `expo-router/build/global-state/browserHistory.js`, ушёл в `main` красным.
 * Пакет берётся из имени файла, поэтому считается и удалённый патч (смена
 * версии — это удаление старого файла и новый). Тесты, читающие сам файл патча
 * по пути, выбирает `findDocContractTests`. Потребители пакета через модули
 * приложения сюда не входят — их ловит ночной полный Jest.
 */
const findPatchContractTests = (changedFiles, root = process.cwd(), index = createTestIndex(root)) => {
  const packages = uniqueSorted((changedFiles || []).map(patchedPackageOf).filter(Boolean))
  if (!packages.length) return []
  return index.files().filter((file) => {
    const source = index.source(file)
    return packages.some((name) => loadsPatchedPackage(source, name))
  })
}

/** `utils/links.web.ts`, `utils/links/index.ts` и `@/utils/links` — один и тот же модуль для `jest.mock`. */
const moduleKey = (filePath) => toPosix(filePath)
  .replace(MODULE_EXTENSION_PATTERN, '')
  .replace(PLATFORM_SUFFIX_PATTERN, '')
  .replace(/\/index$/, '')

const mockSpecifierKey = (specifier, testFile) => {
  if (specifier.startsWith(ROOT_ALIAS)) return moduleKey(specifier.slice(ROOT_ALIAS.length))
  if (specifier.startsWith('.')) return moduleKey(path.posix.join(path.posix.dirname(testFile), specifier))
  return ''
}

/**
 * Тесты, которые подменяют изменённый модуль. Образец —
 * `tripCreateScreen.authGate.test.tsx`: подмена `@/utils/tripPlanLinks` целиком
 * перестала отдавать имена, которые начал брать импортёр (`8791989d1`).
 * Удалённый модуль тоже считается: подмена несуществующего пути роняет тест.
 */
const findMockingTests = (changedFiles, root = process.cwd(), index = createTestIndex(root)) => {
  const changedKeys = new Set((changedFiles || [])
    .map(toPosix)
    .filter((file) => MODULE_EXTENSION_PATTERN.test(file) && !isTestFile(file))
    .map(moduleKey))
  if (!changedKeys.size) return []
  return index.files().filter((file) => {
    const source = index.source(file)
    if (!source.includes('jest')) return false
    for (const match of source.matchAll(MOCK_CALL_PATTERN)) {
      if (changedKeys.has(mockSpecifierKey(match[2], file))) return true
    }
    return false
  })
}

/** Что отдаётся графу Jest: существующие модули и JSON; данные со своим набором — только при `full`. */
const graphInputsFor = (changedFiles, root, { full = false } = {}) => changedFiles
  .filter((file) => MODULE_EXTENSION_PATTERN.test(file))
  .filter((file) => full || !dataSuiteFor(file))
  .filter((file) => fs.existsSync(path.join(root, file)))

const listGraphTests = (inputs, root = process.cwd()) => {
  if (!inputs.length) return []
  const result = spawnSync(process.execPath, [JEST_BIN_PATH, '--listTests', '--findRelatedTests', ...inputs], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error?.message || '').trim().split('\n').slice(0, 3).join(' | ')
    throw new Error(`jest --listTests --findRelatedTests failed (exit ${result.status}): ${detail}`)
  }
  const realRoot = fs.realpathSync(root)
  return uniqueSorted(String(result.stdout || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => path.isAbsolute(line))
    .map((line) => toPosix(path.relative(realRoot, line)))
    .filter((file) => !file.startsWith('..')))
}

/**
 * @param changedFiles пути от корня проекта
 * @param alreadyRun тесты, которые тот же прогон выполняет другим шагом (`test:governance`,
 *        выборочные наборы `check:fast` внутри preflight) — второй раз не идут
 * @param full ручной шаг: без потолка, данные со своим набором раскрываются графом
 */
const selectRelatedTests = ({
  changedFiles,
  root = process.cwd(),
  ceiling = RELATED_TESTS_RULE.ceiling,
  full = false,
  alreadyRun = [],
  treeScanners = RELATED_TESTS_RULE.treeScanners,
} = {}) => {
  const files = uniqueSorted((changedFiles || []).map(toPosix).filter(Boolean))
  const skip = new Set(alreadyRun)
  const keep = (tests) => uniqueSorted(tests).filter((test) => !skip.has(test))
  const index = createTestIndex(root)

  const graphInputs = graphInputsFor(files, root, { full })
  const graph = keep(listGraphTests(graphInputs, root))
  const changedTests = keep(files.filter((file) => isTestFile(file) && fs.existsSync(path.join(root, file))))
  const mocks = keep(findMockingTests(files, root, index))
  const docContracts = keep(findDocContractTests(files, root, index))
  const dataInputs = files.filter((file) => dataSuiteFor(file))
  const dataFiles = full ? [] : dataInputs
  // Even a deleted/renamed locale that the Jest graph cannot resolve retains
  // its mandatory data suite when expanded to full.
  const suites = uniqueSorted(dataInputs.map((file) => dataSuiteFor(file).suite))
  const dataSuites = keep(index.files().filter((test) => suites.some((suite) => test.startsWith(`${suite}/`))))
  const scanners = keep(findTreeScannerTests(files, treeScanners, index.files()))
  const patchContracts = keep(findPatchContractTests(files, root, index))
  // Граф загрузчиков — отдельный вызов Jest: тест хука обязателен и сверх потолка графа.
  const scriptReferences = findExecutableScriptReferences(files, root, index)
  const scriptLoaders = scriptReferences.loaders
  const scriptContracts = keep([...scriptReferences.tests, ...listGraphTests(scriptLoaders, root)])

  const mandatory = uniqueSorted([...changedTests, ...mocks, ...docContracts, ...dataSuites, ...scanners, ...patchContracts, ...scriptContracts])
  const overCeiling = !full && graph.length > ceiling
  // Изменена конфигурация Jest: граф затронутых тестов не знает, затронут весь набор.
  const wholeSuiteFiles = files.filter(isWholeSuiteInput)
  const wholeSuite = wholeSuiteFiles.length ? keep(index.files()) : []
  const selected = full && wholeSuite.length
    ? uniqueSorted([...wholeSuite, ...mandatory])
    : overCeiling ? mandatory : uniqueSorted([...graph, ...mandatory])
  const selectedSet = new Set(selected)
  const notRunPool = !full && wholeSuite.length ? wholeSuite : overCeiling ? graph : []

  return {
    ceiling,
    full,
    graphInputs,
    graph,
    changedTests,
    mocks,
    mocksOutsideGraph: mocks.filter((test) => !graph.includes(test)),
    docContracts,
    dataFiles,
    dataSuites,
    scanners,
    patchContracts,
    scriptLoaders,
    scriptContracts,
    overCeiling,
    wholeSuiteFiles,
    selected,
    notRun: notRunPool.filter((test) => !selectedSet.has(test)),
  }
}

/** Строки отчёта шага: состав выборки и, если есть, незапущенное с командой. */
const formatRelatedSelection = (selection, prefix = 'related tests') => {
  const lines = [
    `${prefix}: ${selection.selected.length} к запуску — граф Jest ${selection.graph.length} (по ${selection.graphInputs.length} изменённым модулям), подмены jest.mock ${selection.mocks.length} (вне графа ${selection.mocksOutsideGraph.length}), контракты документов ${selection.docContracts.length}, наборы данных ${selection.dataSuites.length}, сканеры дерева ${selection.scanners.length}, контракты патчей ${selection.patchContracts.length}, исполняемые файлы ${selection.scriptContracts.length} (загрузчиков ${selection.scriptLoaders.length})`,
  ]
  if (selection.overCeiling) {
    lines.push(
      `${prefix}: ВНИМАНИЕ — граф Jest даёт ${selection.graph.length} тестов, потолок ${selection.ceiling}. Запускаются только обязательные (${selection.selected.length}: изменённые тесты, подмены, контракты документов, наборы данных, сканеры дерева, контракты патчей, исполняемые файлы); НЕ ЗАПУЩЕНО ${selection.notRun.length}.`,
      `${prefix}: обязательный ручной шаг до push: ${RELATED_TESTS_RULE.fullCommand} (после коммита — с \`--base-ref origin/main\`)`,
    )
  }
  if (selection.wholeSuiteFiles?.length && !selection.full) {
    lines.push(
      `${prefix}: ВНИМАНИЕ — изменена конфигурация, setup или зависимости Jest (${selection.wholeSuiteFiles.join(', ')}): граф затронутых тестов не знает, затронут весь набор; НЕ ЗАПУЩЕНО ${selection.notRun.length}.`,
      `${prefix}: обязательный ручной шаг до push: ${RELATED_TESTS_RULE.fullCommand} (весь набор; после коммита — с \`--base-ref origin/main\`)`,
    )
  }
  if (selection.dataFiles.length) {
    const suites = uniqueSorted(selection.dataFiles.map((file) => dataSuiteFor(file).suite))
    lines.push(
      `${prefix}: изменены данные со своим набором (${selection.dataFiles.length} файлов: ${uniqueSorted(selection.dataFiles.map((file) => dataSuiteFor(file).prefix)).join(', ')}) — граф по ним не раскрывается, идёт ${suites.join(', ')}. Если diff меняет или удаляет существующие строки, обязателен ручной шаг: ${RELATED_TESTS_RULE.fullCommand}`,
    )
  }
  return lines
}

// A zero shell exit does not prove a mandatory full-selected Jest run
// completed. Bind the actual reporter suite paths to the requested set.
const relatedReportEvidence = (report, tests, realRoot) => {
  // Current reviewed full baseline has no skipped/pending/todo assertions.
  // Never infer an exception from a reporter status or test-source prediction.
  // Any future intentional skip needs a separately reviewed baseline policy.
  if (!report || report.success !== true || report.wasInterrupted !== false || !Array.isArray(report.testResults)
      || report.numTotalTestSuites !== tests.length || report.numPassedTestSuites !== tests.length
      || report.numFailedTestSuites !== 0 || report.numPendingTestSuites !== 0 || report.numRuntimeErrorTestSuites !== 0
      || report.numPendingTests !== 0 || report.numTodoTests !== 0 || report.numFailedTests !== 0
      || report.testResults.length !== tests.length) return null
  const expected = uniqueSorted(tests)
  const actual = []
  const counts = { suites: tests.length, passed: 0, pending: 0, todo: 0, nonExecutedAssertions: [] }
  for (const suite of report.testResults) {
    if (!suite || typeof suite.name !== 'string' || suite.status !== 'passed'
        || !Array.isArray(suite.assertionResults) || !suite.assertionResults.length) return null
    const name = toPosix(path.relative(realRoot, suite.name))
    actual.push(name)
    for (const assertion of suite.assertionResults) {
      if (!assertion || typeof assertion.fullName !== 'string' || !assertion.fullName
          || assertion.status !== 'passed') return null
      counts.passed++
    }
  }
  if (uniqueSorted(actual).length !== tests.length || JSON.stringify(uniqueSorted(actual)) !== JSON.stringify(expected)) return null
  if (report.numPassedTests !== counts.passed || report.numTotalTests !== counts.passed) return null
  return counts
}

const suiteDigest = (tests) => createHash('sha256').update(uniqueSorted(tests).join('\0')).digest('hex')
const PARTITION_SUITE_LIMIT = 128

// Each batch is independently complete, and all batches must execute in this
// invocation. No reuse/resume, even if a previous batch exited successfully.
const runStrictRelatedPartitions = (tests, runBatch, verifyIdentity = () => {}) => {
  const expected = uniqueSorted(tests)
  if (expected.length !== tests.length) throw new Error('mandatory related: duplicate selected suite paths')
  const completed = []
  const partitions = []
  const evidence = { suites: 0, passed: 0, pending: 0, todo: 0, nonExecutedAssertions: [] }
  verifyIdentity()
  for (let offset = 0; offset < expected.length; offset += PARTITION_SUITE_LIMIT) {
    const batch = expected.slice(offset, offset + PARTITION_SUITE_LIMIT)
    const result = runBatch(batch)
    verifyIdentity()
    if (result.status !== 0) return { status: result.status, failed: result.failed, evidence: null }
    const actual = result.evidence
    const digest = suiteDigest(batch)
    if (!actual || actual.suites !== batch.length || !Number.isSafeInteger(actual.passed)
        || actual.passed < batch.length || actual.pending !== 0 || actual.todo !== 0
        || !Array.isArray(actual.nonExecutedAssertions) || actual.nonExecutedAssertions.length !== 0
        || result.actualDigest !== digest || !/^[0-9a-f]{64}$/.test(result.reportDigest || '')) {
      return { status: 1, failed: [], evidence: null }
    }
    completed.push(...batch)
    evidence.suites += actual.suites
    evidence.passed += actual.passed
    partitions.push({ index: partitions.length + 1, suites: actual.suites, passed: actual.passed,
      selectedDigest: digest, actualDigest: result.actualDigest, reportDigest: result.reportDigest })
  }
  if (completed.length !== expected.length || JSON.stringify(completed) !== JSON.stringify(expected)
      || evidence.suites !== expected.length) throw new Error('mandatory related: partition union differs from selected tests')
  return { status: 0, failed: [], evidence: { ...evidence, partitionSize: PARTITION_SUITE_LIMIT,
    actualDigest: suiteDigest(completed), partitions } }
}

const completeRelatedReport = (report, tests, realRoot) => relatedReportEvidence(report, tests, realRoot) !== null

/** Запуск выбранных тестов. Возвращает код Jest и красные файлы — их называет итоговая строка шага. */
const runRelatedBatch = (tests, { root = process.cwd(), env = process.env, maxWorkers = RELATED_TESTS_RULE.maxWorkers, requireComplete = false } = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'related-jest-'))
  const outputFile = path.join(dir, 'result.json')
  try {
    const result = spawnSync(process.execPath, [
      JEST_BIN_PATH,
      '--watchAll=false',
      `--maxWorkers=${maxWorkers}`,
      '--json',
      `--outputFile=${outputFile}`,
      '--runTestsByPath',
      ...tests,
    ], { cwd: root, stdio: 'inherit', env: { ...env, MT_RELATED_FORBID_FOCUS: requireComplete ? '1' : '0' } })
    let failed = []
    let evidence = null
    let actualDigest = null
    let reportDigest = null
    try {
      const realRoot = fs.realpathSync(root)
      const rawReport = fs.readFileSync(outputFile)
      const report = JSON.parse(rawReport.toString('utf8'))
      evidence = relatedReportEvidence(report, tests, realRoot)
      if (evidence) {
        actualDigest = suiteDigest(report.testResults.map((suite) => toPosix(path.relative(realRoot, suite.name))))
        reportDigest = createHash('sha256').update(rawReport).digest('hex')
      }
      failed = uniqueSorted(report.testResults
        .filter((suite) => suite.status === 'failed')
        .map((suite) => toPosix(path.relative(realRoot, suite.name))))
    } catch {
      failed = []
    }
    const status = result.status ?? 1
    return { status: status === 0 && requireComplete && !evidence ? 1 : status, failed, evidence, actualDigest, reportDigest }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// Bounded coordinators for strict execution maintain existing worker policy and
// focus guard. Ordinary diagnostic invocations retain their prior behavior.
const runRelatedTests = (tests, options = {}) => options.requireComplete
  ? runStrictRelatedPartitions(tests, (batch) => {
    console.log(`related Jest: fresh coordinator (${batch.length} suites)`)
    return runRelatedBatch(batch, options)
  }, options.verifyIdentity)
  : runRelatedBatch(tests, options)

/** Тесты из команды `test:governance`: тот же шаг уже выполняет их стражем списка. */
const governanceTestsFromPackage = (root = process.cwd()) => {
  try {
    const script = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts['test:governance']
    return String(script || '').split(/\s+/).filter((token) => isTestFile(token))
  } catch {
    return []
  }
}

module.exports = {
  JEST_BIN_PATH,
  listTestFiles,
  createTestIndex,
  findDocContractTests,
  findTreeScannerTests,
  patchedPackageOf,
  findPatchContractTests,
  findExecutableScriptReferences,
  moduleKey,
  mockSpecifierKey,
  findMockingTests,
  graphInputsFor,
  listGraphTests,
  selectRelatedTests,
  formatRelatedSelection,
  runRelatedTests,
  runStrictRelatedPartitions,
  completeRelatedReport,
  relatedReportEvidence,
  governanceTestsFromPackage,
}
