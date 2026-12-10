import fs from 'node:fs'
import path from 'node:path'

/**
 * #3845: закрытый нативный `<select>` в Chromium на macOS открывает список по
 * стрелкам и не меняет значение (`PopsMenuByArrowKeys`), на Linux — меняет. Шаг
 * `combobox.press('ArrowDown')` поэтому зелёный в одном окружении и красный в
 * другом, а город выбирает по порядку опций, а не по названию. Значение нативного
 * списка в e2e меняется через `selectOption({ label })`.
 */
const E2E_DIR = path.resolve(__dirname, '../../e2e')
const SELECT_LOCATOR = /\b(?:const|let)\s+(\w+)\s*=\s*[^;\n]*(?:getByRole\(\s*['"]combobox['"]|locator\(\s*['"`]select\b)/g

const listSources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listSources(full)
    return /\.(ts|js|mjs)$/.test(entry.name) ? [full] : []
  })

const arrowKeysOnSelect = (source: string): string[] =>
  [...source.matchAll(SELECT_LOCATOR)].flatMap(([, name]) =>
    new RegExp(`\\b${name}\\.press\\(\\s*['"\`]Arrow(?:Up|Down)['"\`]`).test(source) ? [name] : [],
  )

describe('e2e native select keys (#3845)', () => {
  it('changes a native select through selectOption, not arrow keys', () => {
    const offenders = listSources(E2E_DIR).flatMap((file) =>
      arrowKeysOnSelect(fs.readFileSync(file, 'utf8')).map((name) => `${path.relative(E2E_DIR, file)}: ${name}`),
    )
    expect(offenders).toEqual([])
  })

  it('flags an arrow key on a combobox locator and accepts selectOption', () => {
    expect(arrowKeysOnSelect("const city=directory.getByRole('combobox',{name:'Miasto'});\nawait city.press('ArrowDown');")).toEqual(['city'])
    expect(arrowKeysOnSelect("const size = page.locator('select#size')\nawait size.press('ArrowUp')")).toEqual(['size'])
    expect(arrowKeysOnSelect("const city=directory.getByRole('combobox',{name:'Miasto'});\nawait city.selectOption({label:'Kraków'});")).toEqual([])
  })
})
