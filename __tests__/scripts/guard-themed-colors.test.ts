import fs from 'node:fs'
import path from 'node:path'

import {
  makeTempDir,
  removeDir,
  runNodeCli,
  writeJsonFile,
  writeTextFile,
} from './cli-test-utils'

const repoRoot = path.resolve(__dirname, '../..')
const guardPath = path.join(repoRoot, 'scripts/guard-themed-colors.js')
const baselinePath = path.join(repoRoot, 'scripts/themed-colors-baseline.json')

const {
  EXCEPTIONS_FILE,
  NO_THEMED_COUNTERPART,
  SCAN_DIRS,
  SHADOW_COLOR,
  THEMED,
  THEME_INVARIANT,
  CONTRACT_VERSION,
  collectTokenReads,
  createBaseline,
  evaluateGuard,
  importsReactNative,
  isScannedFile,
  loadCatalog,
  scanThemedColors,
} = require('@/scripts/guard-themed-colors')

const { classification, counterparts } = loadCatalog()

describe('guard-themed-colors', () => {
  it('derives the token classification from the design system source', () => {
    // `surface` расходится между светлой и тёмной палитрой и есть в
    // `getThemedColors()` — единственный класс, который вообще чинится.
    expect(classification.surface).toBe(THEMED)
    // `textOnDark` — белый в обеих темах: чинить нечего.
    expect(classification.textOnDark).toBe(THEME_INVARIANT)
    // У `bookPage*` и `travelPoint` тематического аналога нет вовсе.
    expect(classification.bookPageSurface).toBe(NO_THEMED_COUNTERPART)
    expect(classification.travelPoint).toBe(NO_THEMED_COUNTERPART)
  })

  it('finds the themed counterpart by palette entry, not by token name', () => {
    // `getThemedColors()` не содержит ни `error`, ни `card`, но оба собраны из
    // тех же палитровых записей, что тематические `danger` и `surface`: поиск по
    // имени объявил бы их «чинить нечем» и вывел из-под гейта.
    expect(classification.error).toBe(THEMED)
    expect(counterparts.error).toBe('danger')
    expect(classification.card).toBe(THEMED)
    expect(counterparts.card).toBe('surface')
  })

  it('does not let an import alias hide the read', () => {
    const aliased = collectTokenReads(
      [
        "import { DESIGN_TOKENS as DT } from '@/constants/designSystem'",
        'export const s = { backgroundColor: DT.colors.surface }',
      ].join('\n'),
      'components/Aliased.tsx',
      classification,
    )
    expect(aliased).toEqual([{ line: 2, token: 'surface', classification: THEMED }])

    const namespaced = collectTokenReads(
      [
        "import * as DS from '@/constants/designSystem'",
        'export const s = { backgroundColor: DS.DESIGN_TOKENS.colors.surface }',
      ].join('\n'),
      'components/Namespaced.tsx',
      classification,
    )
    expect(namespaced).toEqual([{ line: 2, token: 'surface', classification: THEMED }])
  })

  it('does not let a local re-alias of the DESIGN_TOKENS root hide the read', () => {
    // `const alias = DESIGN_TOKENS` уходит из-под трекинга биндингов на
    // импорте: без слежения за переприсвоением `alias.colors.surface` был бы
    // невидим для гейта одной строкой переименования внутри файла.
    const reads = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        'const alias = DESIGN_TOKENS',
        'export const s = { backgroundColor: alias.colors.surface }',
      ].join('\n'),
      'components/RootAlias.tsx',
      classification,
    )
    expect(reads).toEqual([{ line: 3, token: 'surface', classification: THEMED }])
  })

  it('does not let destructuring the colors sub-object hide the read', () => {
    // `const { colors } = DESIGN_TOKENS` не оставляет ни одного текстового
    // `.colors`-обращения: без разбора паттерна деструктуризации гейт видел
    // здесь ноль чтений.
    const destructured = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        'const { colors } = DESIGN_TOKENS',
        'export const s = { backgroundColor: colors.surface }',
      ].join('\n'),
      'components/ColorsDestructured.tsx',
      classification,
    )
    expect(destructured).toEqual([
      { line: 2, token: '<dynamic>', classification: THEMED },
      { line: 3, token: 'surface', classification: THEMED },
    ])

    // Тот же обход под переименованным именем и через namespace-импорт.
    const renamed = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        'const { colors: c } = DESIGN_TOKENS',
        'export const s = { color: c.error }',
      ].join('\n'),
      'components/ColorsRenamed.tsx',
      classification,
    )
    expect(renamed).toEqual([
      { line: 2, token: '<dynamic>', classification: THEMED },
      { line: 3, token: 'error', classification: THEMED },
    ])
  })

  it('does not let a plain alias of DESIGN_TOKENS.colors undercount repeated reads', () => {
    // `const colors = DESIGN_TOKENS.colors` уже засчитывался один раз в строке
    // объявления; каждое дальнейшее `colors.token` должно получить свою
    // точную запись, а не молча слиться в тот же один `<dynamic>`.
    const reads = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        'const colors = DESIGN_TOKENS.colors',
        'export const s1 = { backgroundColor: colors.surface }',
        'export const s2 = { color: colors.text }',
      ].join('\n'),
      'components/ColorsAlias.tsx',
      classification,
    )
    expect(reads).toEqual([
      { line: 2, token: '<dynamic>', classification: THEMED },
      { line: 3, token: 'surface', classification: THEMED },
      { line: 4, token: 'text', classification: THEMED },
    ])
  })

  it('does not blame a correctly themed read that shadows an alias name', () => {
    // Файл в процессе миграции держит и алиас `DESIGN_TOKENS.colors`, и своё
    // `const colors = useThemedColors()`. Нарушение здесь — только объявление
    // алиаса; обвинить строку, которая как раз следует правилу, гейт не вправе.
    const reads = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        "import { useThemedColors } from '@/hooks/useTheme'",
        'const colors = DESIGN_TOKENS.colors',
        'export function Card() {',
        '  const colors = useThemedColors()',
        '  return { backgroundColor: colors.surface }',
        '}',
      ].join('\n'),
      'components/Shadowed.tsx',
      classification,
    )

    expect(reads).toEqual([{ line: 3, token: '<dynamic>', classification: THEMED }])
  })

  it('reads tokens through the AST, so comments and strings do not count', () => {
    const reads = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        '// DESIGN_TOKENS.colors.surface в комментарии — не чтение',
        "const doc = 'DESIGN_TOKENS.colors.surface'",
        'export const styles = { card: { backgroundColor: DESIGN_TOKENS.colors.surface } }',
      ].join('\n'),
      'components/Card.tsx',
      classification,
    )

    expect(reads).toEqual([{ line: 4, token: 'surface', classification: THEMED }])
  })

  it('treats a token hidden behind dynamic access as themed', () => {
    const reads = collectTokenReads(
      'const value = DESIGN_TOKENS.colors[key]\nconst { surface } = DESIGN_TOKENS.colors\n',
      'components/Card.tsx',
      classification,
    )

    expect(reads).toEqual([
      { line: 1, token: '<dynamic>', classification: THEMED },
      { line: 2, token: '<dynamic>', classification: THEMED },
    ])
  })

  it('lets shadowColor keep the light-palette literal, and nothing else', () => {
    // Тень остаётся тёмной в обеих темах: `text` из тёмной палитры светлый и
    // превратил бы её в свечение. Тот же токен в любом другом свойстве —
    // обычный дефект замороженной светлой палитры.
    const reads = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        'export const s = {',
        '  shadowColor: DESIGN_TOKENS.colors.text,',
        '  backgroundColor: DESIGN_TOKENS.colors.text,',
        '  borderColor: (DESIGN_TOKENS.colors.text as string),',
        '}',
        'export const wrapped = { shadowColor: (DESIGN_TOKENS.colors.text as string) }',
        "export const branched = { shadowColor: dark ? '#000' : DESIGN_TOKENS.colors.text }",
      ].join('\n'),
      'components/Shadow.tsx',
      classification,
    )

    expect(reads).toEqual([
      { line: 3, token: 'text', classification: SHADOW_COLOR },
      { line: 4, token: 'text', classification: THEMED },
      { line: 5, token: 'text', classification: THEMED },
      { line: 7, token: 'text', classification: SHADOW_COLOR },
      // Ветвление по теме — уже не «тень всегда тёмная»: гейт его видит.
      { line: 8, token: 'text', classification: THEMED },
    ])
  })

  it('keeps shadowColor exempt behind a colors alias, without excusing the alias itself', () => {
    const reads = collectTokenReads(
      [
        "import { DESIGN_TOKENS } from '@/constants/designSystem'",
        'const palette = DESIGN_TOKENS.colors',
        'export const s = { shadowColor: palette.text, color: palette.text }',
      ].join('\n'),
      'components/ShadowAlias.tsx',
      classification,
    )

    expect(reads).toEqual([
      { line: 2, token: '<dynamic>', classification: THEMED },
      { line: 3, token: 'text', classification: SHADOW_COLOR },
      { line: 3, token: 'text', classification: THEMED },
    ])
  })

  it('exempts web-only files, where the token stays a live CSS variable', () => {
    expect(isScannedFile('components/ui/ToastHost.tsx')).toBe(true)
    expect(isScannedFile('components/ui/ToastHost.web.tsx')).toBe(false)
    expect(isScannedFile('components/ui/ToastHost.native.tsx')).toBe(true)
    expect(isScannedFile('components/ui/__tests__/ToastHost.tsx')).toBe(false)
  })

  it('counts only themed reads when scanning a tree', () => {
    const root = makeTempDir('metravel-themed-colors-scan-')
    try {
      writeTextFile(
        path.join(root, 'components/Card.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n',
      )
      writeTextFile(
        path.join(root, 'components/Overlay.tsx'),
        'export const s = { color: DESIGN_TOKENS.colors.textOnDark }\n',
      )
      writeTextFile(
        path.join(root, 'components/Toast.web.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n',
      )
      // `utils/` в области: оттуда цвет доезжает до RN-индикатора пароля.
      writeTextFile(
        path.join(root, 'utils/passwordColors.ts'),
        'export const s = { color: DESIGN_TOKENS.colors.error }\n',
      )
      // `screens/` — те же экраны, что `app/`, только вне роутера.
      writeTextFile(
        path.join(root, 'screens/Legacy.tsx'),
        'export const s = { color: DESIGN_TOKENS.colors.text, shadowColor: DESIGN_TOKENS.colors.text }\n',
      )
      writeTextFile(
        path.join(root, 'services/outOfScope.ts'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n',
      )

      const scan = scanThemedColors(root, classification)

      expect(Object.keys(scan.files)).toEqual([
        'components/Card.tsx',
        'screens/Legacy.tsx',
        'utils/passwordColors.ts',
      ])
      expect(scan.totals.occurrences).toBe(3)
      expect(scan.totals.exempt[THEME_INVARIANT]).toBe(1)
      expect(scan.totals.exempt[SHADOW_COLOR]).toBe(1)
    } finally {
      removeDir(root)
    }
  })

  it('fails with file and line on a violation added over the baseline', () => {
    const root = makeTempDir('metravel-themed-colors-cli-')
    const syntheticBaseline = path.join(root, 'baseline.json')
    try {
      writeTextFile(
        path.join(root, 'components/Legacy.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n',
      )

      const update = runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline, '--update'])
      expect(update.status).toBe(0)

      const pass = runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline])
      expect(pass.status).toBe(0)

      writeTextFile(
        path.join(root, 'components/New.tsx'),
        '\nexport const s = { color: DESIGN_TOKENS.colors.text }\n',
      )
      const fail = runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline])

      expect(fail.status).toBe(1)
      expect(fail.stderr).toContain('components/New.tsx:2 DESIGN_TOKENS.colors.text')
      expect(fail.stderr).toContain('useThemedColors()')

      // Легаси-файл из baseline тоже держит планку: разрешён ровно записанный счёт.
      fs.rmSync(path.join(root, 'components/New.tsx'))
      writeTextFile(
        path.join(root, 'components/Legacy.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n' +
        'export const t = { color: DESIGN_TOKENS.colors.text }\n',
      )
      const grown = runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline])

      expect(grown.status).toBe(1)
      expect(grown.stderr).toContain('components/Legacy.tsx baseline=1 current=2')
    } finally {
      removeDir(root)
    }
  })

  it('fails on a stale baseline record: fewer reads than recorded, or no file at all', () => {
    // Сравнение «не больше записанного» пропускало снятый долг молча: запись
    // оставалась и разрешала вернуть в файл столько же чтений.
    const root = makeTempDir('metravel-themed-colors-stale-')
    const syntheticBaseline = path.join(root, 'baseline.json')
    try {
      writeTextFile(
        path.join(root, 'components/Legacy.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n' +
        'export const t = { color: DESIGN_TOKENS.colors.text }\n',
      )
      writeTextFile(
        path.join(root, 'components/Gone.tsx'),
        'export const s = { color: DESIGN_TOKENS.colors.text }\n',
      )
      expect(runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline, '--update']).status).toBe(0)
      expect(runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline]).status).toBe(0)

      // Один из двух токенов переведён на тему, второй файл удалён.
      writeTextFile(
        path.join(root, 'components/Legacy.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n',
      )
      fs.rmSync(path.join(root, 'components/Gone.tsx'))
      const stale = runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline])

      expect(stale.status).toBe(1)
      expect(stale.stderr).toContain('components/Legacy.tsx: baseline records 2 direct read(s), the code has 1')
      expect(stale.stderr).toContain('components/Gone.tsx: baseline records 1 direct read(s), the code has 0')

      // Сниженный baseline возвращает зелёный — долг убывает, а не висит.
      expect(runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline, '--update']).status).toBe(0)
      expect(runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline]).status).toBe(0)
    } finally {
      removeDir(root)
    }
  })

  it('refuses to raise the baseline through --update', () => {
    const root = makeTempDir('metravel-themed-colors-ratchet-')
    const syntheticBaseline = path.join(root, 'baseline.json')
    try {
      writeTextFile(
        path.join(root, 'components/Legacy.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n',
      )
      expect(runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline, '--update']).status).toBe(0)
      const recorded = fs.readFileSync(syntheticBaseline, 'utf8')

      writeTextFile(
        path.join(root, 'components/New.tsx'),
        'export const s = { color: DESIGN_TOKENS.colors.text }\n',
      )
      const refused = runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline, '--update'])

      expect(refused.status).toBe(1)
      expect(refused.stderr).toContain('components/New.tsx: 0 -> 1')
      expect(fs.readFileSync(syntheticBaseline, 'utf8')).toBe(recorded)
    } finally {
      removeDir(root)
    }
  })

  it('takes an explicit web-dom exception out of the debt, with a reason', () => {
    const root = makeTempDir('metravel-themed-colors-exception-')
    const syntheticBaseline = path.join(root, 'baseline.json')
    const syntheticExceptions = path.join(root, 'exceptions.json')
    const cli = (...extra: string[]) =>
      runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline, '--exceptions', syntheticExceptions, ...extra])
    try {
      writeTextFile(
        path.join(root, 'utils/leafletOverlay.ts'),
        'export const style = () => ({ color: DESIGN_TOKENS.colors.surface })\n',
      )
      writeJsonFile(syntheticExceptions, {
        'utils/leafletOverlay.ts': { kind: 'web-dom', reason: 'Leaflet-слой: чтение исполняется только в web DOM.' },
      })

      expect(cli('--update').status).toBe(0)
      // Исключение — не долг: в baseline файл не попадает.
      expect(JSON.parse(fs.readFileSync(syntheticBaseline, 'utf8')).files).toEqual({})
      const pass = cli()
      expect(pass.status).toBe(0)
      expect(pass.stdout).toContain('1 web-dom in 1 file(s)')

      // Модуль, который тянет `react-native`, рисует RN-поверхность: `web-dom`
      // к нему неприменим по определению.
      writeTextFile(
        path.join(root, 'utils/leafletOverlay.ts'),
        "import { StyleSheet } from 'react-native'\n" +
        'export const s = StyleSheet.create({ card: { color: DESIGN_TOKENS.colors.surface } })\n',
      )
      const rn = cli()
      expect(rn.status).toBe(1)
      expect(rn.stderr).toContain('utils/leafletOverlay.ts: a web-dom exception, but the file imports react-native')
    } finally {
      removeDir(root)
    }
  })

  it('rejects an exception without a reason, of an unknown kind, or for a file without reads', () => {
    const scan = {
      files: { 'utils/overlay.ts': [{ line: 1, token: 'surface', classification: THEMED }] },
      totals: { files: 1, occurrences: 1 },
    }
    const baseline = createBaseline({ files: {} })
    const problemsFor = (exceptions: Record<string, unknown>) =>
      evaluateGuard(scan, { baseline, exceptions, readFile: () => 'export const x = 1\n' }).problems

    expect(problemsFor({ 'utils/overlay.ts': { kind: 'web-dom', reason: 'Leaflet-слой в web DOM.' } })).toEqual([])
    expect(problemsFor({ 'utils/overlay.ts': { kind: 'web-dom', reason: '  ' } })).toEqual([
      'utils/overlay.ts: an exception needs a non-empty reason.',
    ])
    expect(problemsFor({ 'utils/overlay.ts': { kind: 'web-dom' } })).toEqual([
      'utils/overlay.ts: an exception needs a non-empty reason.',
    ])
    expect(problemsFor({ 'utils/overlay.ts': { kind: 'legacy', reason: 'так сложилось' } })[0]).toContain(
      'unknown exception kind "legacy"',
    )
    // Запись на вычищенный или удалённый файл мертва — и роняет гейт так же,
    // как устаревшая запись baseline.
    expect(problemsFor({ 'utils/gone.ts': { kind: 'html-marker', reason: 'палитра маркера' } })).toEqual([
      'utils/gone.ts: an exception for a file without direct themed reads — remove the record.',
    ])
  })

  it('sees a runtime react-native import in any form, but not a type-only one', () => {
    expect(importsReactNative("import { View } from 'react-native'\n", 'a.tsx')).toBe(true)
    expect(importsReactNative("import Reanimated from 'react-native/Libraries/x'\n", 'a.tsx')).toBe(true)
    expect(importsReactNative("export { Platform } from 'react-native'\n", 'a.ts')).toBe(true)
    expect(importsReactNative("const { Platform } = require('react-native')\n", 'a.ts')).toBe(true)
    expect(importsReactNative("const load = () => import('react-native')\n", 'a.ts')).toBe(true)
    // `import type` стирается компилятором, сторонний пакет с похожим именем — другой модуль.
    expect(importsReactNative("import type { ViewStyle } from 'react-native'\n", 'a.ts')).toBe(false)
    expect(importsReactNative("import Svg from 'react-native-svg'\n", 'a.tsx')).toBe(false)
    expect(importsReactNative("// import { View } from 'react-native'\n", 'a.ts')).toBe(false)
  })

  it('never rewrites the baseline outside --update', () => {
    const root = makeTempDir('metravel-themed-colors-baseline-')
    const syntheticBaseline = path.join(root, 'baseline.json')
    try {
      writeTextFile(
        path.join(root, 'components/Legacy.tsx'),
        'export const s = { backgroundColor: DESIGN_TOKENS.colors.surface }\n',
      )
      runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline, '--update'])
      const recorded = fs.readFileSync(syntheticBaseline, 'utf8')

      writeTextFile(
        path.join(root, 'components/New.tsx'),
        'export const s = { color: DESIGN_TOKENS.colors.text }\n',
      )
      runNodeCli([guardPath, '--root', root, '--baseline', syntheticBaseline])

      expect(fs.readFileSync(syntheticBaseline, 'utf8')).toBe(recorded)
    } finally {
      removeDir(root)
    }
  })

  it('keeps the committed baseline and exceptions aligned with the tree', () => {
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
    const exceptions = JSON.parse(fs.readFileSync(path.join(repoRoot, EXCEPTIONS_FILE), 'utf8'))
    const scan = scanThemedColors(repoRoot, classification)

    expect(baseline.contractVersion).toBe(CONTRACT_VERSION)
    expect(baseline.scope).toEqual([...SCAN_DIRS])
    // Baseline — ровно остаток долга, не больше и не меньше: и новое чтение, и
    // молча снятый долг расходятся с записанным.
    expect(baseline).toEqual(createBaseline(scan, exceptions))
    expect(
      evaluateGuard(scan, {
        baseline,
        exceptions,
        readFile: (file: string) => fs.readFileSync(path.join(repoRoot, file), 'utf8'),
      }),
    ).toEqual({ violations: [], problems: [] })
    // Пустой долг при живых исключениях — чистое дерево; пустые исключения
    // означали бы сломанный разбор чтений, а не чистоту.
    expect(Object.keys(exceptions).length).toBeGreaterThan(0)
    for (const file of Object.keys(exceptions)) expect(scan.files[file]?.length).toBeGreaterThan(0)
  })

  it('runs inside npm run lint', () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))

    expect(packageJson.scripts['guard:themed-colors']).toBe('node scripts/guard-themed-colors.js')
    expect(packageJson.scripts.lint).toContain('npm run guard:themed-colors')
    expect(packageJson.scripts['lint:ci']).toContain('npm run guard:themed-colors')
  })
})
