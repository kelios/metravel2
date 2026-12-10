import fs from 'node:fs'
import path from 'node:path'

/**
 * #3844: на телефоне «Ещё» дока и кнопка меню шапки открывают лист, только когда
 * его ленивый контроллер (`footer-more-controller`) уже загружен; до этого они по
 * контракту #2779 ведут на страницу `/more` (`WebMobileDockShell.tsx`,
 * `requestOpenDockMore`). Сценарий, который ждёт лист, обязан сперва дождаться
 * контроллера через `waitForMoreSheetController` (`e2e/helpers/chrome.ts`),
 * иначе ранний тап уводит на «Więcej»/«Ещё» и спека краснеет через раз.
 */
const E2E_DIR = path.resolve(__dirname, '../../e2e')
const HELPER = 'helpers/chrome.ts'
const TRIGGER = /['"`](?:footer-item-more|mobile-menu-open)['"`]/
const SHEET = /['"`](?:footer-more-sheet|footer-more-list|footer-more-item-[\w-]+|more-language-option-[^'"`]*)['"`]/

const listSources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listSources(full)
    return /\.(ts|js|mjs)$/.test(entry.name) ? [full] : []
  })

const opensSheetWithoutController = (source: string): boolean =>
  TRIGGER.test(source) && SHEET.test(source) && !/\bwaitForMoreSheetController\(/.test(source)

describe('e2e More sheet controller contract (#3844)', () => {
  it('waits for the sheet controller wherever a spec opens the sheet from the dock or header', () => {
    const offenders = listSources(E2E_DIR)
      .map((file) => path.relative(E2E_DIR, file).split(path.sep).join('/'))
      .filter((rel) => rel !== HELPER)
      .filter((rel) => opensSheetWithoutController(fs.readFileSync(path.join(E2E_DIR, rel), 'utf8')))
    expect(offenders).toEqual([])
  })

  // #3849: контроллер появляется в DOM на кадр раньше, чем его слушатель «Ещё»
  // (passive effect). Ожидание узла это окно не закрывает — хелпер ждёт маркер
  // готовности, который продукт ставит сразу после addEventListener и снимает
  // вместе со слушателем.
  it('the helper waits for the readiness marker that BottomDock sets right after registering the listener', () => {
    const helper = fs.readFileSync(path.join(E2E_DIR, HELPER), 'utf8')
    const dock = fs.readFileSync(path.resolve(__dirname, '../../components/layout/BottomDock.tsx'), 'utf8')
    const waitBody = helper.slice(helper.indexOf('export async function waitForMoreSheetController'))
    expect(waitBody.slice(0, waitBody.indexOf('\n}'))).toMatch(/body\[data-footer-more-ready\]/)
    expect(dock).toMatch(
      /addEventListener\(OPEN_WEB_DOCK_MORE_EVENT, openMore\);\s*(?:\/\/[^\n]*\s*)*document\.body\.dataset\.footerMoreReady = '1';/,
    )
    expect(dock).toMatch(
      /delete document\.body\.dataset\.footerMoreReady;\s*document\.removeEventListener\(OPEN_WEB_DOCK_MORE_EVENT, openMore\);/,
    )
  })

  it('flags a tap that expects the sheet without the wait and accepts the /more fallback check', () => {
    expect(opensSheetWithoutController(
      "await page.getByTestId('footer-item-more').tap()\nawait page.getByTestId('footer-more-sheet').waitFor()",
    )).toBe(true)
    expect(opensSheetWithoutController(
      "await waitForMoreSheetController(page)\nawait page.getByTestId('mobile-menu-open').click()\nawait page.getByTestId('footer-more-item-theme').click()",
    )).toBe(false)
    // Проверка запасной страницы /more до JS листа не ждёт — и правило её не трогает.
    expect(opensSheetWithoutController(
      "await page.getByTestId('footer-item-more').click()\nawait expect(page).toHaveURL(/\\/more/)",
    )).toBe(false)
  })
})
