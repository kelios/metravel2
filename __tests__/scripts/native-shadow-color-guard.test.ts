import { findThemedShadowColors, scan } from '../../scripts/guard-native-shadow-color'

describe('native shadow color guard', () => {
  it('rejects a shadow taken from a theme color and allows the shared token', () => {
    expect(findThemedShadowColors('const s = { shadowColor: colors.text }')).toEqual([1])
    expect(findThemedShadowColors("const s = { shadowColor: isDark ? '#000' : colors.text }")).toEqual([1])
    expect(findThemedShadowColors('const s = { shadowColor: theme.colors.text }')).toEqual([1])
    expect(findThemedShadowColors('const s = { shadowColor: colors.textMuted }')).toEqual([1])
    expect(findThemedShadowColors('const s = { shadowColor: colors.primary }')).toEqual([1])
    expect(findThemedShadowColors("const s = { shadowColor: colors['success'] }")).toEqual([1])
    expect(findThemedShadowColors('const s = {\n  shadowColor: isDark\n    ? NATIVE_SHADOW_COLOR\n    : theme.colors.primary,\n}')).toEqual([2])
    expect(findThemedShadowColors('style.shadowColor = colors.primary')).toEqual([1])
    expect(findThemedShadowColors('const s = { shadowColor: DESIGN_TOKENS.colors.primary }')).toEqual([1])
    expect(findThemedShadowColors('const s = { shadowColor: (colors as any).primary }')).toEqual([1])
    expect(findThemedShadowColors('const s = { shadowColor: colors!.primary }')).toEqual([1])
    expect(findThemedShadowColors('const s = { shadowColor: colors.accentShadow }')).toEqual([])
    expect(findThemedShadowColors('const s = { shadowColor: colors.shadows.medium.shadowColor }')).toEqual([])
    expect(findThemedShadowColors('const s = { shadowColor: NATIVE_SHADOW_COLOR }')).toEqual([])
    expect(findThemedShadowColors('const s = { shadowColor: DESIGN_TOKENS.colors.text }')).toEqual([])
    expect(findThemedShadowColors('const s = { color: colors.text }')).toEqual([])
  })

  it('finds no themed shadow in the app', () => {
    expect(scan(process.cwd())).toEqual([])
  })
})
