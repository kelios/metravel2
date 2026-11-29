import { memo, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { ADVENT_ART_COLORS } from '@/constants/adventVisuals'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import type { FeatherName } from './adventDoorVisuals'

type Item = { key: string; icon: FeatherName | null; color: string; label: () => string; badge: boolean }

/**
 * Легенда дома (#3516): значки окон сами по себе неочевидны, особенно «пропущено».
 * Значки повторяют бирки окон (`AdventHouseWindow`); будущее окно на доме без значка,
 * только темнее, поэтому и в легенде — тёмный квадрат без замка.
 */
const ITEMS: readonly Item[] = [
  { key: 'missed', icon: 'rotate-ccw', color: ADVENT_ART_COLORS.missedIcon, label: () => i18nT('adventStatic:legend.missed'), badge: true },
  { key: 'done', icon: 'check', color: ADVENT_ART_COLORS.doneIcon, label: () => i18nT('adventStatic:legend.done'), badge: true },
  { key: 'future', icon: null, color: ADVENT_ART_COLORS.nightText, label: () => i18nT('adventStatic:legend.future'), badge: false },
]

function AdventWindowLegend() {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  return (
    <View style={styles.row} testID="advent-window-legend">
      {ITEMS.map((item) => (
        <View key={item.key} style={styles.item} testID={`advent-legend-${item.key}`}>
          <View style={item.badge ? styles.badge : styles.future}>
            {item.icon ? <Feather name={item.icon} size={11} color={item.color} /> : null}
          </View>
          <Text style={styles.label}>{item.label()}</Text>
        </View>
      ))}
    </View>
  )
}

const mark = { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' } as const

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: DESIGN_TOKENS.spacing.md, rowGap: DESIGN_TOKENS.spacing.xs },
    item: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xxs, flexShrink: 1 },
    badge: { ...mark, borderWidth: 1, borderColor: ADVENT_ART_COLORS.numberBorder, backgroundColor: ADVENT_ART_COLORS.numberBackground },
    // Рамка темы: на тёмной поверхности ночное стекло без неё сливается с фоном.
    future: { ...mark, borderRadius: 3, borderWidth: 1, borderColor: colors.border, backgroundColor: ADVENT_ART_COLORS.night },
    label: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, flexShrink: 1 },
  })

export default memo(AdventWindowLegend)
