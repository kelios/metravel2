const {
  collectIconSizes,
  evaluateGuard,
  readScale,
  scanIconSizes,
  BASELINE,
  EXCEPTIONS,
} = require('@/scripts/guard-icon-sizes')

const FEATHER = "import Feather from '@expo/vector-icons/Feather'\n"

const offScaleOf = (source: string) =>
  collectIconSizes(source, 'components/demo/Demo.tsx').offScale.map(
    ({ value, tag }: { value: number; tag: string }) => `${tag}:${value}`,
  )

// Гейт шкалы размеров значков (семейство DESIGN-TOKENS-ICON-THEME-DRIFT-001,
// `docs/DESIGN_SYSTEM.md` → «Размеры значков»).
describe('guard-icon-sizes', () => {
  it('шкала читается из constants/iconSizes.ts, второй копии чисел нет', () => {
    expect([...readScale()].sort((left: number, right: number) => left - right))
      .toEqual([12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64])
  })

  it('репозиторий зелёный, а исключения названы с причиной', () => {
    expect(evaluateGuard(scanIconSizes(process.cwd()).found)).toEqual([])
    for (const entry of Object.values(EXCEPTIONS) as { reason: string }[]) {
      expect(entry.reason.trim().length).toBeGreaterThan(20)
    }
  })

  it('негативная проба: литерал вне шкалы — нарушение, на шкале — нет', () => {
    expect(offScaleOf(`${FEATHER}const a = <Feather name="x" size={13} />`)).toEqual(['Feather:13'])
    expect(offScaleOf(`${FEATHER}const a = <Feather name="x" size={14} />`)).toEqual([])
    // Без `size` значок набора рисуется в 12 — это ступень шкалы.
    expect(offScaleOf(`${FEATHER}const a = <Feather name="x" />`)).toEqual([])
  })

  it('проверяется каждая ветка: тернарный, `??`, `||`, `&&`, Platform.select', () => {
    expect(offScaleOf(`${FEATHER}const a = <Feather size={compact ? 13 : 16} />`)).toEqual(['Feather:13'])
    expect(offScaleOf(`${FEATHER}const a = <Feather size={isMobile ? 16 : isTablet ? 18 : 22} />`))
      .toEqual(['Feather:22'])
    expect(offScaleOf(`${FEATHER}const a = <Feather size={size ?? 15} />`)).toEqual(['Feather:15'])
    expect(offScaleOf(`${FEATHER}const a = <Feather size={big && 26} />`)).toEqual(['Feather:26'])
    expect(offScaleOf(`${FEATHER}const a = <Feather size={Platform.select({ ios: 17, default: 16 })} />`))
      .toEqual(['Feather:17'])
  })

  it('константа, значение по умолчанию и арифметика того же файла раскрываются', () => {
    expect(offScaleOf(`${FEATHER}const ICON = 13\nconst a = <Feather size={ICON} />`)).toEqual(['Feather:13'])
    expect(offScaleOf(`${FEATHER}const VIEW = 16\nconst a = <Feather size={VIEW + 1} />`)).toEqual(['Feather:17'])
    expect(offScaleOf(`${FEATHER}const C = ({ iconSize = 15 }) => <Feather size={iconSize} />`))
      .toEqual(['Feather:15'])
    expect(offScaleOf(`${FEATHER}const VIEW = 16\nconst a = <Feather size={VIEW + 2} />`)).toEqual([])
  })

  it('значок узнаётся по импорту набора под любым именем, обёртки — по списку', () => {
    expect(offScaleOf("import Glyph from '@expo/vector-icons/Feather'\nconst a = <Glyph size={13} />"))
      .toEqual(['Glyph:13'])
    expect(offScaleOf("import { Feather as F } from '@expo/vector-icons'\nconst a = <F size={13} />"))
      .toEqual(['F:13'])
    expect(offScaleOf('const a = <MapIcon name="x" size={13} />')).toEqual(['MapIcon:13'])
    expect(offScaleOf('const a = <NavigationIcon name="x" size={22} />')).toEqual(['NavigationIcon:22'])
    // `Icon` — обёртка разделов статьи (`TravelDetailsIcons`) и экрана квеста.
    expect(offScaleOf('const a = <Icon name="x" size={22} />')).toEqual(['Icon:22'])
    // Собственная иллюстрация и чужой проп `size` значками шкалы не считаются.
    expect(offScaleOf('const a = <CharacterHeadIcon size={73} />')).toEqual([])
    expect(offScaleOf(`${FEATHER}const a = <Avatar size={37} />`)).toEqual([])
  })

  it('`iconSize` проверяется на любом теге: так размер уезжает в значок через проп', () => {
    expect(offScaleOf('const a = <QuestActionButton iconSize={13} />')).toEqual(['QuestActionButton:13'])
    expect(offScaleOf('const a = <QuestActionButton iconSize={14} />')).toEqual([])
  })

  it('невычислимый размер гейт не роняет, но считает', () => {
    const result = collectIconSizes(
      `${FEATHER}const C = ({ size }) => <><Feather size={Math.round(size * 0.16)} /><Feather size={size} /></>`,
      'components/demo/Demo.tsx',
    )
    expect(result.offScale).toEqual([])
    expect(result.unresolved).toBe(2)
  })

  describe('baseline и исключения', () => {
    const found = { 'a.tsx': [{ line: 1, value: 13, tag: 'Feather' }, { line: 2, value: 13, tag: 'Feather' }] }

    it('долг в размере baseline проходит, рост — нет', () => {
      expect(evaluateGuard(found, { baseline: { 'a.tsx': { 13: 2 } }, exceptions: {} })).toEqual([])
      const [violation] = evaluateGuard(found, { baseline: { 'a.tsx': { 13: 1 } }, exceptions: {} })
      expect(violation).toContain('размер значка 13 вне шкалы — 2, разрешено 1')
      expect(evaluateGuard(found, { baseline: {}, exceptions: {} })).toHaveLength(1)
    })

    it('счёт по значениям: 13 нельзя молча подменить на 15', () => {
      const swapped = { 'a.tsx': [{ line: 1, value: 15, tag: 'Feather' }, { line: 2, value: 13, tag: 'Feather' }] }
      const violations = evaluateGuard(swapped, { baseline: { 'a.tsx': { 13: 2 } }, exceptions: {} })
      expect(violations.some((text: string) => text.includes('записано 2 значков размера 13, в коде 1'))).toBe(true)
      expect(violations.some((text: string) => text.includes('размер значка 15 вне шкалы — 1, разрешено 0'))).toBe(true)
    })

    it('устаревшая запись роняет гейт: долг снят, запись осталась', () => {
      const [stale] = evaluateGuard({}, { baseline: { 'gone.tsx': { 13: 1 } }, exceptions: {} })
      expect(stale).toContain('gone.tsx: записано 1 значков размера 13, в коде 0')
    })

    it('исключению нужны числа и причина', () => {
      const big = { 'e.tsx': [{ line: 1, value: 96, tag: 'Feather' }] }
      expect(evaluateGuard(big, { baseline: {}, exceptions: { 'e.tsx': { sizes: { 96: 1 }, reason: 'иллюстрация' } } }))
        .toEqual([])
      expect(evaluateGuard(big, { baseline: {}, exceptions: { 'e.tsx': { sizes: { 96: 1 }, reason: ' ' } } }))
        .toEqual(['e.tsx: исключению нужны sizes { значение: число ≥ 1 } и непустая reason.'])
    })

    it('записи baseline репозитория — только числа ≥ 1', () => {
      for (const entry of Object.values(BASELINE) as Record<string, number>[]) {
        for (const count of Object.values(entry)) expect(count).toBeGreaterThan(0)
      }
    })
  })
})
