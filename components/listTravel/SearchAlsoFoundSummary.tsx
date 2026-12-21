import { memo, useMemo, type ReactNode } from 'react'
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'

/**
 * Минимальная высота строки-сводки резервирует две строки во всех состояниях:
 * строка занимает место над карточками с первого кадра активного запроса, и
 * обычный ответ источников меняет только текст, а при крупном шрифте строка растёт.
 */
export const SEARCH_ALSO_FOUND_ROW_HEIGHT = 56

export type SearchAlsoFoundStatus = 'loading' | 'empty' | 'found'

type Props = {
  status: SearchAlsoFoundStatus
  label: string
  expanded: boolean
  compact?: boolean
  onToggle: () => void
  /** Раскрытый список; появляется только по тапу пользователя. */
  children?: ReactNode
}

function SearchAlsoFoundSummary({ status, label, expanded, compact = false, onToggle, children }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const found = status === 'found'

  const rowContent = (
    <>
      {status === 'loading' ? (
        <ActivityIndicator size="small" color={colors.textMuted} />
      ) : (
        <Feather name="compass" size={18} color={found ? colors.primaryText : colors.textMuted} />
      )}
      <Text style={[styles.label, compact && styles.labelCompact, !found && styles.labelMuted]}>
        {label}
      </Text>
      {found ? (
        <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primaryText} />
      ) : null}
    </>
  )

  return (
    <View style={[styles.root, compact && styles.rootCompact]} testID="search-also-found">
      {found ? (
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={[styles.row, compact && styles.rowCompact, styles.rowPressable]}
          testID="search-also-found-toggle"
        >
          {rowContent}
        </Pressable>
      ) : (
        <View
          style={[styles.row, compact && styles.rowCompact]}
          testID={`search-also-found-${status}`}
          accessibilityLiveRegion="polite"
        >
          {rowContent}
        </View>
      )}
      {found && expanded ? children : null}
    </View>
  )
}

function createStyles(colors: ThemedColors) {
  const type = DESIGN_TOKENS.typography.scale
  return StyleSheet.create({
    root: {
      marginBottom: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.sm,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    row: {
      minHeight: SEARCH_ALSO_FOUND_ROW_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
    },
    rootCompact: {
      marginBottom: DESIGN_TOKENS.spacing.xs,
    },
    rowCompact: {
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.xxs,
    },
    labelCompact: type.bodySmall,
    rowPressable: Platform.OS === 'web' ? ({ cursor: 'pointer' } as const) : {},
    label: { ...type.bodyStrong, flex: 1, minWidth: 0, color: colors.primaryText },
    labelMuted: { ...type.bodySmall, color: colors.textMuted },
  })
}

export default memo(SearchAlsoFoundSummary)
