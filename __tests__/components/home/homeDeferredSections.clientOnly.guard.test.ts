import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * #5531: секции главной, которые монтируются только у края экрана, никогда не бывают
 * в серверном HTML. Без `clientOnly` их первый кадр берёт ширину 0: на ПК выходит
 * телефонная раскладка, на телефоне — сжатая широкая, и следующий кадр сдвигает страницу.
 */
const read = (path: string) => readFileSync(resolve(__dirname, '../../../', path), 'utf8')

const VISIBILITY_ONLY = {
  HomeAppPromoSection: 'components/home/HomeAppPromoSection.tsx',
  HomeInspirationSections: 'components/home/HomeInspirationSections.tsx',
  HomeFAQSection: 'components/home/HomeFAQSection.tsx',
  HomeBottomCtaSection: 'components/home/HomeFinalCTA.tsx',
}

const home = read('components/home/Home.tsx')

it.each(Object.entries(VISIBILITY_ONLY))('%s lays out its first frame at the real width', (section, path) => {
  // Предпосылка clientOnly: секция ждёт прокрутки (`low` не монтируется ни на сервере, ни по таймеру).
  const mount = home.match(new RegExp(`<DeferredSection(?:(?!<DeferredSection)[\\s\\S])*?<${section}\\b`))
  expect(mount?.[0]).toMatch(/priority="low"/)
  expect(mount?.[0]).not.toMatch(/forceLoad/)

  const source = read(path)
  expect(source).toMatch(/use(?:Responsive|HomeViewport)\(\{ clientOnly: true \}\)/)
  expect(source).not.toMatch(/use(?:Responsive|HomeViewport)\(\)/)
  const containers = source.match(/<ResponsiveContainer\b[^>]*>/g) ?? []
  expect(containers.length).toBeGreaterThan(0)
  for (const container of containers) expect(container).toMatch(/\bclientOnly\b/)
})
