import { memo, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { doorName, todayDoorGiftTitle } from './adventDoorVisuals'

type Props = {
  todayDoor: AdventDoorView | null
  disabled: boolean
  onPressDoor: (door: AdventDoorView) => void
}

/**
 * Узкий экран: дверца дня перед домом (#3508). Утверждённый макет ставит главное
 * действие дня перед фасадом; на телефоне оно жило только в листе «Подробнее», и
 * первый визит видел дом без подсказки, что открыть. Одна строка правил — здесь же.
 * Без дверцы дня (до старта, после кампании) не рисуется: там работает отсчёт в полосе.
 */
function AdventTodayBar({ todayDoor, disabled, onPressDoor }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  if (!todayDoor) return null

  return (
    <View style={styles.bar} testID="advent-today-bar">
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>
          {i18nT('adventStatic:home.today', { value1: doorName(todayDoor), value2: todayDoorGiftTitle(todayDoor) })}
        </Text>
        <Text style={styles.rules}>{i18nT('adventStatic:page.rulesShort')}</Text>
      </View>
      <Button
        label={i18nT('adventStatic:tile.available')}
        size="sm"
        disabled={disabled || todayDoor.state === 'locked'}
        onPress={() => onPressDoor(todayDoor)}
        testID="advent-today-bar-open"
      />
    </View>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      marginHorizontal: DESIGN_TOKENS.spacing.md,
      marginTop: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: DESIGN_TOKENS.radii.lg,
      backgroundColor: colors.primarySoft,
    },
    text: { flex: 1, minWidth: 0, gap: 2 },
    title: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.text },
    rules: { fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  })

export default memo(AdventTodayBar)
