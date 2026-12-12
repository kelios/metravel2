import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { DepartureOriginEditorContext } from './departureOriginEditorContext'

type CatalogControlsRowProps = {
  /** «Расстояния от» — первым, у левого края ряда. */
  origin?: ReactNode
  /** Быстрые фильтры (`QuickFilterChips` с `inline`): растягиваются и листаются. */
  filters?: ReactNode
  /** Переходы в соседние каталоги — текстовыми ссылками в конце ряда. */
  links?: ReactNode
}

/**
 * #3918: управление выдачей `/search` одним рядом над карточками — город
 * отсчёта, быстрые фильтры и ссылки на соседние каталоги. Раньше это были три
 * ряда (плюс чип сортировки), и до первой карточки уходило ~210 px. На узком
 * экране ряд переносится: фильтры уходят на свою строку и листаются.
 * Открытый редактор города — одна строка во всю ширину ряда, остальное под ним.
 */
export default function CatalogControlsRow({ origin, filters, links }: CatalogControlsRowProps) {
  const [originEditing, setOriginEditing] = useState(false)
  if (!origin && !filters && !links) return null
  return (
    <View style={styles.row} testID="catalog-controls-row">
      {origin ? (
        <View style={[styles.origin, originEditing && styles.originEditing]} testID="catalog-controls-origin">
          <DepartureOriginEditorContext.Provider value={setOriginEditing}>{origin}</DepartureOriginEditorContext.Provider>
        </View>
      ) : null}
      {filters}
      {links ? <View style={styles.links}>{links}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: DESIGN_TOKENS.spacing.sm,
    rowGap: DESIGN_TOKENS.spacing.xs,
    paddingBottom: DESIGN_TOKENS.spacing.sm,
  },
  origin: {
    flexShrink: 0,
    maxWidth: '100%',
  },
  originEditing: {
    flexBasis: '100%',
  },
  links: {
    flexShrink: 0,
    marginLeft: 'auto',
  },
})
