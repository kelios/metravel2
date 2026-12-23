import fs from 'fs'
import path from 'path'

/** #3467: щит обязан подписаться на #root раньше React, иначе он видит событие вторым. */
describe('+html: щит раннего нажатия', () => {
  const source = fs.readFileSync(path.resolve(process.cwd(), 'app/+html.tsx'), 'utf8')
  const body = source.slice(source.search(/<body[^>]*>/), source.indexOf('</body>'))
  const shield = body.indexOf('getHydrationTapShieldScript()')

  it('стоит сразу после разметки приложения и до остальных скриптов', () => {
    const children = body.indexOf('{children}')
    expect(children).toBeGreaterThan(-1)
    expect(shield).toBeGreaterThan(children)
    const between = body.slice(children, shield)
    expect(between.match(/<script/g)).toHaveLength(1)
    expect(shield).toBeLessThan(body.indexOf('{bodyNodes}'))
  })

  it('не попадает в клиентский бандл: модуль подключает только оболочка документа', () => {
    const importers: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(file)
        else if (/\.(js|jsx|ts|tsx)$/.test(entry.name) && /\/hydrationTapShield['"]/.test(fs.readFileSync(file, 'utf8'))) importers.push(file)
      }
    }
    for (const dir of ['app', 'components', 'hooks', 'utils', 'context', 'stores', 'api', 'i18n', 'screens', 'services']) {
      if (fs.existsSync(dir)) walk(dir)
    }
    expect(importers).toEqual(['app/+html.tsx'])
  })
})
