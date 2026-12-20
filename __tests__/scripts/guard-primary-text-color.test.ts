import fs from 'node:fs'
import path from 'node:path'

import { makeTempDir, removeDir, runNodeCli, writeTextFile } from './cli-test-utils'

const repoRoot = path.resolve(__dirname, '../..')
const guardPath = path.join(repoRoot, 'scripts/guard-primary-text-color.js')

const {
  EXEMPTIONS,
  collectPrimaryTextColors,
  isScannedFile,
  scanPrimaryTextColors,
} = require('@/scripts/guard-primary-text-color')

const kinds = (source: string, file = 'components/Sample.tsx') =>
  collectPrimaryTextColors(source, file).map((read: { kind: string }) => read.kind)

describe('guard-primary-text-color (#4372)', () => {
  it('flags primary as a text color in object and inline styles, in every value branch', () => {
    expect(kinds('const s = { label: { color: colors.primary } }')).toEqual(['style'])
    expect(kinds('const x = <Text style={{ color: theme.primary, fontSize: 14 }} />')).toEqual(['style'])
    expect(kinds("const s = { color: selected ? colors.primary : colors.text }")).toEqual(['style'])
    expect(kinds('const s = { color: colors.success ?? colors.primary }')).toEqual(['style'])
    expect(kinds("const s = { 'color': DESIGN_TOKENS.colors['primary'] }")).toEqual(['style'])
  })

  it('flags primary links and text in CSS strings, not borders or fills', () => {
    expect(kinds('const css = `a{color:var(--color-primary);}`')).toEqual(['css-var'])
    expect(kinds("const css = '.x { color: var(--color-primary, #7a9d8f) }'")).toEqual(['css-var'])
    expect(kinds('const css = `li::marker { color: ${colors.primary}; }`')).toEqual(['css-interpolation'])
    expect(kinds('const css = `a{border-color:var(--color-primary);background:${c.primary}}`')).toEqual([])
    expect(kinds('const css = `.b{border-color: ${c.primary}}`')).toEqual([])
  })

  // Приёмка #4372: ссылки «Рядом можно посмотреть» красились строкой в объекте `style`.
  it('flags the primary CSS variable as a color value of a style object', () => {
    expect(kinds("const s = { color: 'var(--color-primary)' }")).toEqual(['style-css-var'])
    expect(kinds("const s = { color: active ? 'var(--color-primary, #7a9d8f)' : 'var(--color-text)' }")).toEqual(['style-css-var'])
    expect(kinds("const s = { color: 'var(--color-primaryText)', borderColor: 'var(--color-primary)', backgroundColor: 'var(--color-primary)' }")).toEqual([])
  })

  it('leaves fills, the text token and icon props alone', () => {
    expect(kinds('const s = { backgroundColor: colors.primary, borderColor: colors.primary }')).toEqual([])
    expect(kinds('const s = { color: colors.primaryText }')).toEqual([])
    expect(kinds('const x = <Feather name="x" color={colors.primary} />')).toEqual([])
    expect(kinds('// color: colors.primary\nconst s = 1')).toEqual([])
  })

  it('scans web-only files and skips tests', () => {
    expect(isScannedFile('components/quests/runtime/QuestPublicLoaderScreen.web.tsx')).toBe(true)
    expect(isScannedFile('__tests__/components/Sample.test.tsx')).toBe(false)
    expect(isScannedFile('components/Sample.test.tsx')).toBe(false)
  })

  it('keeps exemptions to map lines, each with a reason and an exact read count', () => {
    for (const [file, exemption] of Object.entries(EXEMPTIONS as Record<string, { reads: number; reason: string }>)) {
      expect(exemption.reason).toMatch(/не текст/)
      expect(exemption.reads).toBeGreaterThan(0)
      expect(fs.existsSync(path.join(repoRoot, file))).toBe(true)
    }
  })

  it('fails on a new violation, an extra read in an exempt file and a stale exemption', () => {
    const root = makeTempDir('guard-primary-text-color-')
    try {
      writeTextFile(path.join(root, 'components/Bad.tsx'), 'export const s = { color: colors.primary }\n')
      writeTextFile(path.join(root, 'components/Line.ts'), 'export const p = { color: colors.primary, weight: 4 }\nexport const t = { color: c.primary }\n')
      const result = scanPrimaryTextColors(root, {
        'components/Line.ts': { reads: 1, reason: 'линия, не текст' },
        'components/Gone.ts': { reads: 1, reason: 'линия, не текст' },
      })
      expect(result.violations.map((entry: { file: string }) => entry.file)).toEqual(['components/Bad.tsx', 'components/Line.ts'])
      expect(result.stale).toEqual(['components/Gone.ts'])

      const cli = runNodeCli([guardPath, '--root', root])
      expect(cli.status).toBe(1)
      expect(cli.stderr).toContain('components/Bad.tsx:1 primary as text color (style) -> primaryText')
    } finally {
      removeDir(root)
    }
  })

  it('passes on the repository tree with zero debt', () => {
    const result = scanPrimaryTextColors(repoRoot)
    expect(result.violations).toEqual([])
    expect(result.stale).toEqual([])
  })

  it('runs inside npm run lint and the pre-push stage', () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
    expect(packageJson.scripts['guard:primary-text-color']).toBe('node scripts/guard-primary-text-color.js')
    expect(packageJson.scripts.lint).toContain('npm run guard:primary-text-color')
    expect(packageJson.scripts['lint:ci']).toContain('npm run guard:primary-text-color')
    expect(fs.readFileSync(path.join(repoRoot, 'scripts/pre-push-guards.js'), 'utf8')).toContain("prePush('guard:primary-text-color'")
  })
})
