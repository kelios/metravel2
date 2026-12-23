import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate as t } from '@/i18n'
import { globalFocusStyles } from '@/styles/globalFocus'

export default function MoreMenuSearch({ value, onChange, testID }: {
  value: string; onChange: (value: string) => void; testID: string
}) {
  const colors = useThemedColors()
  const label = t('navigationStatic:moreSearch.label')
  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Feather name="search" size={18} color={colors.textMuted} aria-hidden />
      <TextInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.textMuted}
        maxLength={120}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        testID={testID}
        style={[styles.input, { color: colors.text }]}
      />
      {value.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityLabel={t('navigationStatic:moreSearch.clear')}
          onPress={() => onChange('')} testID={`${testID}-clear`} style={[styles.clear, globalFocusStyles.focusable]}>
          <Feather name="x" size={18} color={colors.text} aria-hidden />
        </Pressable>
      )}
    </View>
  )
}

export function MoreMenuNoResults() {
  const colors = useThemedColors()
  return <Text accessibilityLiveRegion="polite" style={[styles.empty, { color: colors.textMuted }]} testID="more-search-no-results">
    {t('navigationStatic:moreSearch.noResults')}
  </Text>
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: DESIGN_TOKENS.radii.sm,
    marginVertical: DESIGN_TOKENS.spacing.xs, paddingLeft: DESIGN_TOKENS.spacing.sm, gap: DESIGN_TOKENS.spacing.xs,
  },
  input: { flex: 1, minWidth: 0, minHeight: DESIGN_TOKENS.touchTarget.minHeight, paddingVertical: DESIGN_TOKENS.spacing.xs },
  clear: { minWidth: DESIGN_TOKENS.touchTarget.minHeight, minHeight: DESIGN_TOKENS.touchTarget.minHeight, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: DESIGN_TOKENS.spacing.md },
})
