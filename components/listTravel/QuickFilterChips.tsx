import { memo, type ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import Chip from '@/components/ui/Chip'
import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import type { FilterState } from './utils/listTravelTypes'
import {
  getQuickFilterLabel,
  isQuickFilterActive,
  toggleQuickFilter,
  type QuickFilterPreset,
} from './utils/quickFilters'

type QuickFilterChipsProps = {
  presets: QuickFilterPreset[] | undefined
  filter: FilterState
  childrenTotal?: number
  onSelect: (field: string, value: unknown) => void
  /**
   * Справочник ещё грузится: ряд держит свою высоту, чтобы пришедшие чипы не
   * сдвинули уже показанные карточки (RULES «Web loading and hydration policy»).
   */
  pending?: boolean
  inline?: boolean
  /** Optional catalog links share the narrow rail instead of creating a new row. */
  trailing?: ReactNode
}

/**
 * #3576: ряд быстрых фильтров над результатами каталога (mobile и desktop web).
 * Чип — короткий путь к значениям полного фильтра: состояние читается из
 * `filter`, нажатие идёт тем же `onSelect`, что и полный список.
 */
function QuickFilterChips({ presets, childrenTotal, filter, onSelect, pending = false, inline = false, trailing }: QuickFilterChipsProps) {
  const colors = useThemedColors()
  const containerStyle = [styles.container, inline && styles.inline]

  if (!presets?.length && !trailing) {
    return pending ? (
      <View
        style={containerStyle}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="catalog-quick-filters-pending"
      >
        <View style={styles.reserve} />
      </View>
    ) : null
  }

  return (
    <View
      style={containerStyle}
      accessibilityRole={trailing ? undefined : 'toolbar'}
      accessibilityLabel={trailing ? undefined : i18nT('travel:components.listTravel.QuickFilterChips.groupLabel')}
      testID="catalog-quick-filters"
    >
      <EdgeFadeScrollRow
        contentContainerStyle={styles.row}
        fadeColor={colors.background}
        fadeWidth={Platform.OS === 'web' ? DESIGN_TOKENS.spacing.xxl : undefined}
        showWebEdgeChevron
      >
        {presets?.map((preset) => (
          <Chip
            key={preset.id}
            label={getQuickFilterLabel(preset.id)}
            count={preset.id === 'with_children' ? childrenTotal : undefined}
            countPending={preset.id === 'with_children' && childrenTotal === undefined}
            selected={isQuickFilterActive(filter, preset)}
            onPress={() => {
              const [field, value] = toggleQuickFilter(filter, preset)
              onSelect(field, value)
            }}
            testID={`catalog-quick-filter-${preset.id}`}
          />
        ))}
        {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      </EdgeFadeScrollRow>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: DESIGN_TOKENS.spacing.sm,
  },
  inline: {
    // В ряду управления каталогом отступ снизу даёт сам ряд (#3918).
    paddingBottom: 0,
    // Reserve room for the localized presets before the options arrive.
    flexBasis: 560,
    flexGrow: 1,
    minWidth: 0,
    maxWidth: '100%',
  },
  reserve: {
    height: DESIGN_TOKENS.touchTarget.minHeight,
  },
  trailing: {
    flexShrink: 0,
  },
  row: {
    flexDirection: 'row',
    gap: DESIGN_TOKENS.spacing.xs,
  },
})

export default memo(QuickFilterChips)
