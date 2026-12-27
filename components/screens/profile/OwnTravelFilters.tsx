import { StyleSheet, TextInput, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { searchInputAccessibilityProps } from '@/utils/webProps'

export type OwnTravelFilterProps = {
  text: string
  recent: boolean
  onChangeText: (text: string) => void
  onToggleRecent: () => void
  onReset: () => void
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
