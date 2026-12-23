import { DESIGN_TOKENS, getThemedColors, getThemedShadows, type ThemedBoxShadows } from '@/constants/designSystem'

describe('base button theme shadow contract', () => {
  it.each([false, true])('uses every existing shadow token for dark=%s', dark => {
    const colors = getThemedColors(dark)
    expect(getThemedShadows(colors)).toBe(colors.boxShadows)
    expect(Object.keys(getThemedShadows(colors))).toEqual(['light', 'medium', 'heavy', 'hover', 'card', 'modal'])
  })

  it('respects customized shadows and preserves the whole-theme fallback', () => {
    const shadows: ThemedBoxShadows = {
      ...getThemedColors(false).boxShadows,
      light: '0px 1px 2px #123456',
    }
    expect(getThemedShadows({ boxShadows: shadows })).toBe(shadows)
    expect(getThemedShadows({})).toBe(DESIGN_TOKENS.shadows)
    // @ts-expect-error a partial shadow map is not a valid complete theme
    const invalid: ThemedBoxShadows = { light: '' }
    expect(invalid).toEqual({ light: '' })
  })
})
