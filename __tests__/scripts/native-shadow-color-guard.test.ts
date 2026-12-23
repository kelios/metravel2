import { findThemedShadowColors, scan } from '../../scripts/guard-native-shadow-color'

describe('native shadow color guard', () => {
  it('rejects a shadow taken from themed text and allows the shared token', () => {
    expect(findThemedShadowColors('shadowColor: colors.text,\n')).toEqual([1])
    expect(findThemedShadowColors('shadowColor: NATIVE_SHADOW_COLOR,\n')).toEqual([])
    expect(findThemedShadowColors('shadowColor: DESIGN_TOKENS.colors.text,\n')).toEqual([])
    expect(findThemedShadowColors('color: colors.text,\n')).toEqual([])
  })

  it('finds no themed text shadow in the app', () => {
    expect(scan(process.cwd())).toEqual([])
  })
})
