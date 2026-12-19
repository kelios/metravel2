import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * #4304. FAQ главной монтируется после гидратации (React.lazy в
 * homeDeferredSections.web.tsx) и не входит в статический HTML. Первый кадр
 * с шириной 0 рисует телефонную раскладку, следующий на desktop перекладывает
 * блок и даёт CLS около 0.9. clientOnly обязателен, как у hero в #1282.
 * Для узла из SSR это был бы mismatch #418, поэтому гарда держит и lazy-границу.
 */

const read = (relativePath: string) =>
  readFileSync(resolve(__dirname, '../../..', relativePath), 'utf8')

describe('HomeFAQSection clientOnly (#4304)', () => {
  it('asks for the real viewport on the first client frame', () => {
    const source = read('components/home/HomeFAQSection.tsx')
    expect(source).toMatch(/useHomeViewport\(\{\s*clientOnly:\s*true\s*\}\)/)
    expect(source).not.toMatch(/useResponsive\(/)
  })

  it('uses the live viewport for its container padding before the first paint', () => {
    const source = read('components/home/HomeFAQSection.tsx')
    expect(source).toMatch(/<ResponsiveContainer\b[^>]*\bclientOnly(?:\s|>)/)
  })

  it('stays behind the web lazy boundary, so clientOnly cannot mismatch SSR', () => {
    const web = read('components/home/homeDeferredSections.web.tsx')
    expect(web).toMatch(/export const HomeFAQSection = lazy\(\(\) => import\('\.\/HomeFAQSection'\)\)/)
  })
})
