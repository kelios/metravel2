import { memo, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import Chip from '@/components/ui/Chip'
import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import type { FacetCounts } from './utils/filterGroups'
import type { FilterState } from './utils/listTravelTypes'
import { getVisibleQuickFilters } from './utils/quickFilterCounts'
import {
  getQuickFilterLabel,
  isQuickFilterActive,
  toggleQuickFilter,
  type QuickFilterPreset,
} from './utils/quickFilters'

type QuickFilterChipsProps = {
  presets: QuickFilterPreset[] | undefined
  filter: FilterState
  facetCounts: FacetCounts
  onSelect: (field: string, value: unknown) => void
  /**
   * Справочник ещё грузится: ряд держит свою высоту, чтобы пришедшие чипы не
   * сдвинули уже показанные карточки (RULES «Web loading and hydration policy»).
   */
  pending?: boolean
}

/**
 * #3576: ряд быстрых фильтров над результатами каталога (mobile и desktop web).
 * Чип — короткий путь к значениям полного фильтра: состояние читается из
 * `filter`, нажатие идёт тем же `onSelect`, что и полный список.
 */
function QuickFilterChips({ presets, filter, facetCounts, onSelect, pending = false }: QuickFilterChipsProps) {
  const colors = useThemedColors()
  // Пока фасеты перезапрашиваются под новый фильтр, они пусты: без последних
  // известных счётчиков пустой чип («На полдня» при 0) мигал бы и сдвигал ряд.
  const hasFacets = Object.keys(facetCounts).length > 0
  const [knownFacetCounts, setKnownFacetCounts] = useState(facetCounts)
  if (hasFacets && facetCounts !== knownFacetCounts) setKnownFacetCounts(facetCounts)
  const effectiveFacetCounts = hasFacets ? facetCounts : knownFacetCounts
  const visible = useMemo(
    () => getVisibleQuickFilters(presets ?? [], filter, effectiveFacetCounts),
    [effectiveFacetCounts, filter, presets],
  )

  if (!visible.length) {
    return pending ? (
      <View
        style={styles.container}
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
      style={styles.container}
      accessibilityRole="toolbar"
      accessibilityLabel={i18nT('travel:components.listTravel.QuickFilterChips.groupLabel')}
      testID="catalog-quick-filters"
    >
      <EdgeFadeScrollRow contentContainerStyle={styles.row} fadeColor={colors.background}>
        {visible.map((preset) => (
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
      </EdgeFadeScrollRow>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: DESIGN_TOKENS.spacing.sm,
  },
  reserve: {
    height: DESIGN_TOKENS.touchTarget.minHeight,
  },
  row: {
    flexDirection: 'row',
    gap: DESIGN_TOKENS.spacing.xs,
  },
})

export default memo(QuickFilterChips)
