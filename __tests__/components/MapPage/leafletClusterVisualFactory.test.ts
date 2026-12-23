import { buildClusterIconHtml, createLeafletClusterIconFactory } from '@/components/MapPage/Map/mapMarkerStyles'
import { DESIGN_TOKENS } from '@/constants/designSystem'

describe('#5087 shared Leaflet cluster visuals', () => {
  it.each([0, 1, 99, 1000])('preserves exact existing DOM, metrics and label for count %s in both themes', count => {
    for (const isDark of [false, true]) {
      const theme = {
        accentColor: String(DESIGN_TOKENS.colors.primary),
        accentDarkColor: String(DESIGN_TOKENS.colors.primaryDark),
        softGlowColor: String(DESIGN_TOKENS.colors.primaryAlpha30),
        textColor: String(DESIGN_TOKENS.colors.textOnDark),
        isDark,
      }
      const divIcon = jest.fn((options: unknown) => options)
      const factory = createLeafletClusterIconFactory({ divIcon }, theme)
      const old = buildClusterIconHtml({ ...theme, count })
      const icon = factory({ getChildCount: () => count })
      expect(icon).toEqual({ className: 'metravel-cluster-icon', html: old.html,
        iconSize: [old.metrics.size, old.metrics.size], iconAnchor: [old.metrics.size / 2, old.metrics.size / 2] })
      expect(old.html).toContain(old.label)
      expect(divIcon).toHaveBeenCalledTimes(1)
    }
  })
  it('accepts explicit caller theme and custom class without changing default count', () => {
    const theme = { accentColor: '#123456', accentDarkColor: '#234567', isDark: true }
    const factory = createLeafletClusterIconFactory({ divIcon: opts => opts }, theme, 'custom')
    const result = factory(undefined)
    expect(result.className).toBe('custom')
    expect(result.html).toBe(buildClusterIconHtml({ ...theme, count: 0 }).html)
  })
})
