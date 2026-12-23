import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const detail = (name: string) => readFileSync(join(process.cwd(), 'components/travel/details', name), 'utf8')

describe('gallery controls preserve the existing deferred web entry boundaries', () => {
  it('keeps the index mounted only on demand within the lazy interactive slider', () => {
    const slots = detail('TravelHeroSlots.web.tsx')
    const slider = detail('TravelHeroInteractiveSlider.web.tsx')
    expect(slots).toMatch(/TravelHeroInteractiveSliderSlot = React\.lazy\(\(\) =>\s*import\('\.\/TravelHeroInteractiveSlider'\)/)
    expect(slider).toContain("import PhotoIndexGrid from './PhotoIndexGrid.web'")
    expect(slider).not.toMatch(/import\(['"]\.\/PhotoIndexGrid/)
    expect(slider).toMatch(/gridOpen && <Suspense fallback=\{null\}><PhotoIndexGrid/)
  })

  it('uses the existing deferred extras entry after the single-photo paint gate, without a native browser dependency', () => {
    const slots = detail('TravelHeroSlots.web.tsx')
    const extras = detail('TravelHeroExtras.tsx')
    const hero = detail('TravelDetailsHero.tsx')
    const native = detail('PhotoSingleLink.tsx')
    expect(slots).toMatch(/TravelHeroSinglePhotoLinkSlot = React\.lazy\(\(\) =>\s*Promise\.resolve\(import\('\.\/TravelHeroExtras'\)\)\.then\(\(m\) => \(\{ default: m\.TravelHeroSinglePhotoLink \}\)\)/)
    expect(slots).not.toMatch(/import\(['"]\.\/PhotoSingleLink/)
    expect(extras).toContain("export { default as TravelHeroSinglePhotoLink } from './PhotoSingleLink'")
    expect(extras).not.toMatch(/(?:from|import\()\s*['"]\.\/(?:TravelHeroInteractiveSlider|PhotoSingleLink\.web)/)
    expect(hero).toMatch(/isWeb && extrasReady && \(webHeroLoaded \|\| ssgHeroHandoffActive\) && slideCount === 1 && \([\s\S]*?<TravelHeroSinglePhotoLinkSlot/)
    expect(native).toContain("import type { PhotoSingleLinkProps } from './PhotoSingleLink.web'")
    expect(native).toMatch(/return null/)
  })
})
