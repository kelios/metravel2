import { Pressable, StyleSheet, Text, View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import {
  EMPTY_VERIFIED_ROUTE_FILTER,
  type VerifiedRouteChoice,
  type VerifiedRouteFilter,
  type VerifiedRouteLength,
  type VerifiedRouteMode,
} from '@/utils/questVerifiedRoute'

const { radii, spacing, touchTarget, typography } = DESIGN_TOKENS

type QuestsVerifiedRouteFilterProps = {
  filter?: VerifiedRouteFilter
  onChange?: (next: VerifiedRouteFilter) => void
}

function toggle<T extends string>(current: T, next: T, off: T): T {
  return current === next ? off : next
}

function Choice({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string
  selected: boolean
  onPress: () => void
  testID: string
}) {
  const colors = useThemedColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      testID={testID}
      style={[styles.choice, {
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : colors.surface,
      }]}
    >
      <Text style={[styles.choiceText, { color: selected ? colors.textOnPrimary : colors.text }]}>{label}</Text>
    </Pressable>
  )
}

/** Strict route facts. Each chip requires a confirmed value and drops unknowns. */
export default function QuestsVerifiedRouteFilter({
  filter = EMPTY_VERIFIED_ROUTE_FILTER,
  onChange,
}: QuestsVerifiedRouteFilterProps) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const set = (next: VerifiedRouteFilter) => onChange?.(next)
  const length = (value: Exclude<VerifiedRouteLength, 'any'>) => set({
    ...filter, length: toggle(filter.length, value, 'any'),
  })
  const mode = (value: VerifiedRouteMode) => set({
    ...filter, mode: toggle(filter.mode, value, 'any'),
  })
  const obstacle = (key: 'stairs' | 'steepSlope' | 'stepFree', value: Exclude<VerifiedRouteChoice, 'any'>) => set({
    ...filter, [key]: toggle(filter[key], value, 'any'),
  })

  return (
    <View testID="quests-verified-route-filter" style={styles.section}>
      <Text style={[styles.heading, { color: colors.text }]}>{t('questRouteStatic:section')}</Text>
      <Text style={[styles.caption, { color: colors.textMuted }]}>{t('questRouteStatic:lengthLabel')}</Text>
      <View style={styles.row}>
        <Choice label={t('questRouteStatic:lengthTo5')} selected={filter.length === 'to5km'} onPress={() => length('to5km')} testID="quests-route-length-to5km" />
        <Choice label={t('questRouteStatic:lengthFrom20')} selected={filter.length === 'from20km'} onPress={() => length('from20km')} testID="quests-route-length-from20km" />
      </View>
      <Text style={[styles.caption, { color: colors.textMuted }]}>{t('questRouteStatic:modeLabel')}</Text>
      <View style={styles.row}>
        <Choice label={t('questRouteStatic:modeWalk')} selected={filter.mode === 'walk'} onPress={() => mode('walk')} testID="quests-route-mode-walk" />
        <Choice label={t('questRouteStatic:modeBike')} selected={filter.mode === 'bike'} onPress={() => mode('bike')} testID="quests-route-mode-bike" />
        <Choice label={t('questRouteStatic:modeMixed')} selected={filter.mode === 'mixed'} onPress={() => mode('mixed')} testID="quests-route-mode-mixed" />
      </View>
      <Text style={[styles.caption, { color: colors.textMuted }]}>{t('questRouteStatic:obstaclesLabel')}</Text>
      <View style={styles.row}>
        <Choice label={t('questRouteStatic:stairsYes')} selected={filter.stairs === 'yes'} onPress={() => obstacle('stairs', 'yes')} testID="quests-route-stairs-yes" />
        <Choice label={t('questRouteStatic:stairsNo')} selected={filter.stairs === 'no'} onPress={() => obstacle('stairs', 'no')} testID="quests-route-stairs-no" />
        <Choice label={t('questRouteStatic:steepYes')} selected={filter.steepSlope === 'yes'} onPress={() => obstacle('steepSlope', 'yes')} testID="quests-route-steep-yes" />
        <Choice label={t('questRouteStatic:steepNo')} selected={filter.steepSlope === 'no'} onPress={() => obstacle('steepSlope', 'no')} testID="quests-route-steep-no" />
        <Choice label={t('questRouteStatic:stepFreeYes')} selected={filter.stepFree === 'yes'} onPress={() => obstacle('stepFree', 'yes')} testID="quests-route-step-free-yes" />
        <Choice label={t('questRouteStatic:stepFreeNo')} selected={filter.stepFree === 'no'} onPress={() => obstacle('stepFree', 'no')} testID="quests-route-step-free-no" />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  heading: { fontSize: typography.sizes.sm, fontWeight: '600' },
  caption: { fontSize: typography.sizes.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  choice: {
    minHeight: touchTarget.minHeight,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.sm,
  },
  choiceText: { fontSize: typography.sizes.sm },
})
