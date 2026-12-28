import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import Chip from '@/components/ui/Chip'
import { DESIGN_TOKENS } from '@/constants/designSystem'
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
  onSelect: (field: string, value: unknown) => void
  /**
   * Справочник ещё грузится: группа держит своё место, чтобы пришедшие чипы не
   * сдвинули соседей по ленте (RULES «Web loading and hydration policy»).
   */
  pending?: boolean
}

/** Ширина пяти чипов в русской локали — место группы до прихода справочника. */
const PENDING_WIDTH = 540

/**
 * #3576: быстрые фильтры над результатами каталога (mobile и desktop web).
 * Чип — короткий путь к значениям полного фильтра: состояние читается из
 * `filter`, нажатие идёт тем же `onSelect`, что и полный список. Группу листает
 * лента `CatalogControlsRow`.
 */
function QuickFilterChips({ presets, filter, onSelect, pending = false }: QuickFilterChipsProps) {
  if (!presets?.length) {
    return pending ? (
      <View
        style={styles.reserve}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="catalog-quick-filters-pending"
      />
    ) : null
  }

  return (
    <View
      style={styles.group}
      accessibilityRole="toolbar"
      accessibilityLabel={i18nT('travel:components.listTravel.QuickFilterChips.groupLabel')}
      testID="catalog-quick-filters"
    >
      {presets.map((preset) => (
        <Chip
          key={preset.id}
          label={getQuickFilterLabel(preset.id)}
          selected={isQuickFilterActive(filter, preset)}
          onPress={() => {
            const [field, value] = toggleQuickFilter(filter, preset)
            onSelect(field, value)
          }}
          testID={`catalog-quick-filter-${preset.id}`}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  reserve: {
    width: PENDING_WIDTH,
    height: DESIGN_TOKENS.touchTarget.minHeight,
  },
  group: {
    flexDirection: 'row',
    gap: DESIGN_TOKENS.spacing.xs,
  },
})

export default memo(QuickFilterChips)
