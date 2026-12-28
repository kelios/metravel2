import { useMemo, useState, type ReactNode } from 'react'
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native'

import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { DepartureOriginRowContext } from './departureOriginRowContext'

type CatalogControlsRowProps = {
  /** Первый элемент ленты: раскрытие идей и городов на `/travelsby`. */
  leading?: ReactNode
  /** Город отсчёта расстояний. */
  origin?: ReactNode
  /** Город выбран: на широком экране он стоит с подписью «Расстояния от:». */
  originChosen?: boolean
  /** Быстрые фильтры (`QuickFilterChips`). */
  filters?: ReactNode
  /** Действие над выдачей («Сравнить маршруты»): не фильтр, стоит отдельно от чипов. */
  action?: ReactNode
  /** Переходы в соседние каталоги — текстовыми ссылками в хвосте ленты. */
  links?: ReactNode
  /** Всё листается одной лентой: телефон и строка хаба, где слева стоит заголовок. */
  singleRail?: boolean
}

/** С этой ширины окна подпись «Расстояния от:» при выбранном городе не отнимает место у быстрых фильтров. */
const ORIGIN_LABEL_MIN_WIDTH = DESIGN_TOKENS.breakpoints.xxl

/**
 * Управление выдачей каталога — всегда ОДНА строка над карточками (#3918).
 * Ряд не переносится: чего не хватает по ширине, то листается внутри ленты.
 * С 768 px город и действие стоят по краям и видны без прокрутки, между ними
 * лента фильтров со ссылками; на телефоне и в шапке хаба всё идёт одной лентой.
 * Открытый редактор города занимает строку целиком: остальное скрыто, но не
 * размонтировано, высота ряда не меняется.
 */
export default function CatalogControlsRow({
  leading, origin, originChosen = false, filters, action, links, singleRail = false,
}: CatalogControlsRowProps) {
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const [originEditing, setOriginEditing] = useState(false)
  const labelled = originChosen && !singleRail && width >= ORIGIN_LABEL_MIN_WIDTH
  const originRow = useMemo(
    () => ({ labelled, onEditingChange: setOriginEditing }),
    [labelled],
  )
  if (!leading && !origin && !filters && !action && !links) return null

  const besideEditor = originEditing ? styles.hidden : null
  const originCell = origin ? (
    <View style={[styles.fixed, originEditing && styles.originEditing]} testID="catalog-controls-origin">
      <DepartureOriginRowContext.Provider value={originRow}>{origin}</DepartureOriginRowContext.Provider>
    </View>
  ) : null
  const actionCell = action ? (
    <View style={[styles.fixed, besideEditor]} testID="catalog-controls-action">{action}</View>
  ) : null

  return (
    <View style={styles.row} testID="catalog-controls-row">
      {singleRail ? null : originCell}
      <View style={[styles.rail, singleRail ? null : besideEditor]} testID="catalog-controls-rail">
        <EdgeFadeScrollRow
          contentContainerStyle={[styles.railContent, singleRail && originEditing && styles.railContentEditing]}
          fadeColor={colors.background}
          fadeWidth={Platform.OS === 'web' ? DESIGN_TOKENS.spacing.xxl : undefined}
          keyboardShouldPersistTaps="handled"
          showWebEdgeChevron
        >
          {leading ? <View style={[styles.fixed, besideEditor]}>{leading}</View> : null}
          {singleRail ? originCell : null}
          {filters ? <View style={[styles.fixed, besideEditor]}>{filters}</View> : null}
          {singleRail && actionCell ? (
            <>
              <View style={[styles.divider, { backgroundColor: colors.border }, besideEditor]} aria-hidden />
              {actionCell}
            </>
          ) : null}
          {links ? <View style={[styles.fixed, besideEditor]}>{links}</View> : null}
        </EdgeFadeScrollRow>
      </View>
      {singleRail ? null : actionCell}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
    paddingBottom: DESIGN_TOKENS.spacing.sm,
  },
  rail: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
  },
  railContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs,
  },
  railContentEditing: {
    width: '100%',
  },
  fixed: {
    flexShrink: 0,
  },
  originEditing: {
    flexShrink: 1,
    flexBasis: '100%',
    minWidth: 0,
  },
  hidden: {
    display: 'none',
  },
  divider: {
    width: 1,
    height: DESIGN_TOKENS.spacing.lg,
  },
})
