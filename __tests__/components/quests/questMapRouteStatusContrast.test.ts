import { DESIGN_COLORS, getThemedColors } from '@/constants/designSystem'
import { checkContrast } from '@/utils/a11y'

const opaque = (value: string) => {
  const hex = value.match(/#[0-9a-fA-F]{6}/)
  return hex ? hex[0] : value
}

describe('quest map route status icon contrast', () => {
  it('keeps the light icon on the map route color and at least 3:1 against the surface', () => {
    const colors = getThemedColors(false)
    expect(colors.routeStatus).toBe(DESIGN_COLORS.questMap.route)
    expect(DESIGN_COLORS.questMap.route).toBe('#0f766e')
    expect(checkContrast(opaque(colors.routeStatus), opaque(colors.surface))).toBeGreaterThanOrEqual(3)
  })

  it('uses a darker-theme icon that clears 3:1 without recoloring the map line', () => {
    const colors = getThemedColors(true)
    expect(DESIGN_COLORS.questMap.route).toBe('#0f766e')
    expect(colors.routeStatus).not.toBe(DESIGN_COLORS.questMap.route)
    expect(checkContrast(opaque(colors.routeStatus), opaque(colors.surface))).toBeGreaterThanOrEqual(3)
  })
})