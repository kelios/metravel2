import fs from 'node:fs'
import path from 'node:path'

/**
 * #2162: e2e находят cookie-баннер и его кнопки только по testID через
 * `e2e/helpers/consentBanner.ts`. Локальные копии `maybeAcceptCookies` искали
 * кнопки по русскому копирайту: смена текста (#2135) молча убила часть
 * кандидатов, а копия в global-setup не нажимала ничего.
 */
const E2E_DIR = path.resolve(__dirname, '../../e2e')
const HELPER = path.join(E2E_DIR, 'helpers', 'consentBanner.ts')

const FORBIDDEN: Array<[RegExp, string]> = [
  [/\b(?:function|const|let)\s+maybeAcceptCookies\b/, 'локальная копия maybeAcceptCookies'],
  [/getByText\(\s*['"](?:Принять|Отклонить)['"]/, 'кнопка баннера по тексту'],
  [/getByRole\(\s*['"]button['"]\s*,\s*\{\s*name:\s*\/принять\/i/, 'кнопка баннера по роли и тексту'],
]

/**
 * Копирайт прежнего баннера (#2135). «Только необходимые» с #3636 живёт дальше
 * как имя радиокнопки на /cookies (#3839): правило ловит любое обращение к
 * фразе, кроме доступного имени радиокнопки — `getByRole('radio', { name: '…' })`
 * или строки ARIA-снимка `radio "…"`. Кнопка баннера по этому тексту по-прежнему
 * нарушение.
 */
const OBSOLETE_BANNER_COPY = /Принять всё|Только необходимые|Мы ценим вашу приватность|Используем аналитику/g
const RADIO_ACCESSIBLE_NAME_BEFORE = /(?:getByRole\(\s*['"]radio['"]\s*,\s*\{\s*name:\s*['"]|\bradio\s+")$/
const OBSOLETE_COPY_REASON = 'текст несуществующих кнопок/заголовка баннера'

const usesObsoleteBannerCopy = (source: string): boolean =>
  [...source.matchAll(OBSOLETE_BANNER_COPY)].some(
    ({ index = 0 }) => !RADIO_ACCESSIBLE_NAME_BEFORE.test(source.slice(Math.max(0, index - 80), index)),
  )

const violationsOf = (source: string): string[] => [
  ...FORBIDDEN.filter(([pattern]) => pattern.test(source)).map(([, reason]) => reason),
  ...(usesObsoleteBannerCopy(source) ? [OBSOLETE_COPY_REASON] : []),
]

const listSources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listSources(full)
    return /\.(ts|js|mjs)$/.test(entry.name) ? [full] : []
  })

describe('e2e cookie-banner locators (#2162)', () => {
  it('address the banner only through e2e/helpers/consentBanner.ts', () => {
    const violations = listSources(E2E_DIR)
      .filter((file) => file !== HELPER)
      .flatMap((file) => {
        const source = fs.readFileSync(file, 'utf8')
        return violationsOf(source).map((reason) => `${path.relative(E2E_DIR, file)}: ${reason}`)
      })

    expect(violations).toEqual([])
  })

  // #3839: граница правила — радиокнопка настроек на /cookies не баннер.
  it.each([
    ["getByRole('radio', { name: 'Только необходимые', exact: true })"],
    [`group.getByRole("radio",{name:"Только необходимые"})`],
    [`expect(snapshot).toContain('radio "Только необходимые" [checked]')`],
  ])('accepts the settings radio accessible name: %s', (source) => {
    expect(violationsOf(source)).toEqual([])
  })

  it.each([
    ["page.getByRole('button', { name: 'Только необходимые' })"],
    ["page.getByText('Только необходимые')"],
    ["page.locator('text=Только необходимые')"],
    ["page.getByRole('button', { name: 'Принять всё' })"],
    ["await expect(page.getByText('Мы ценим вашу приватность')).toBeVisible()"],
  ])('flags an obsolete banner locator: %s', (source) => {
    expect(violationsOf(source)).toEqual([OBSOLETE_COPY_REASON])
  })

  it('uses testIDs the banner actually declares', () => {
    const helper = fs.readFileSync(HELPER, 'utf8')
    const banner = fs.readFileSync(path.resolve(__dirname, '../../components/layout/ConsentBanner.tsx'), 'utf8')

    for (const testID of ['consent-banner', 'consent-accept', 'consent-decline']) {
      expect({ testID, inHelper: helper.includes(`'${testID}'`) }).toEqual({ testID, inHelper: true })
      expect({ testID, inBanner: banner.includes(`testID="${testID}"`) }).toEqual({ testID, inBanner: true })
    }
  })
})
