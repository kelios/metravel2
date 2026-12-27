import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { globalFocusStyles } from '@/styles/globalFocus'
import { searchInputAccessibilityProps } from '@/utils/webProps'

export type OwnTravelFilterProps = {
  text: string
  recent: boolean
  onChangeText: (text: string) => void
  onToggleRecent: () => void
  onReset: () => void
}

/** Compact route filters share the existing tab rail; they never add a row
 * until deliberately expanded. The state of the filters belongs to the owner
 * list controller, independently of this presentation toggle. */
export function OwnTravelFilterToggle({ expanded, active, onPress }: {
  expanded: boolean; active: boolean; onPress: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  return (
    <Pressable testID="profile-travel-filter-toggle" onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={expanded ? t('travel:components.listTravel.ModernFilters.zakryt_filtry_65ea723a') : t('travel:components.listTravel.ModernFilters.filtry_11f4ea40')}
      accessibilityState={{ expanded, selected: active }}
      aria-expanded={expanded}
      aria-pressed={active}
      style={[styles.toggle, globalFocusStyles.focusable,
        { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.surface }]}>
      <Feather name="sliders" size={20} color={active ? colors.primary : colors.textMuted} accessible={false} />
    </Pressable>
  )
}

export function OwnTravelFilters({ text, recent, onChangeText, onToggleRecent, onReset }: OwnTravelFilterProps) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const searchLabel = t('sharedStatic:myTravels.searchTitle')
  const sortLabel = t('sharedStatic:myTravels.recentlyEdited')
  return (
    <View style={styles.controls}>
      <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Feather name="search" size={18} color={colors.textMuted} accessible={false} />
        <TextInput
          {...searchInputAccessibilityProps()}
          value={text}
          onChangeText={onChangeText}
          placeholder={searchLabel}
          accessibilityLabel={searchLabel}
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={200}
          style={[styles.input, { color: colors.text }]}
        />
      </View>
      <ButtonGroup>
        <Button
          label={t('sharedStatic:myTravels.reset')}
          variant="secondary"
          disabled={!text && !recent}
          onPress={onReset}
        />
        <Button
          label={sortLabel}
          accessibilityLabel={recent ? t('sharedStatic:myTravels.recentlyEditedActive') : sortLabel}
          variant={recent ? 'primary' : 'secondary'}
          onPress={onToggleRecent}
        />
      </ButtonGroup>
    </View>
  )
}

const styles = StyleSheet.create({
  toggle: {
    width: 44, minWidth: 44, minHeight: 44,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: DESIGN_TOKENS.radii.md,
  },
  controls: {
    width: '100%',
    maxWidth: 480,
    gap: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    marginBottom: DESIGN_TOKENS.spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    fontSize: DESIGN_TOKENS.typography.scale.body.fontSize,
  },
})
