import { type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import CatalogEntryLinks from '@/components/listTravel/CatalogEntryLinks'
import Button from '@/components/ui/Button'
import IconButton from '@/components/ui/IconButton'
import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { ThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'

import type { PlacesStyles } from './PlacesScreen.styles'

/**
 * Шапка результатов: заголовок и счётчик, соседние каталоги, сортировка с видом,
 * ссылка на карту.
 *
 * Состав, порядок и раскладка детей одинаковы на любой ширине: статический HTML
 * ширины окна не знает, и раскладка по `mobileCompact` после гидратации
 * переставляла ссылки и сортировку (#4304). Поэтому каркас — статический
 * `StyleSheet`, а строки даёт перенос.
 */
export default function PlacesResultsHeader({
  styles, colors, title, titleLines, meta, clearAction, onClearCategories, sortMenu,
  compactRows, densityDisabled, onToggleDensity, reserveMapLink, mapHref,
}: {
  styles: PlacesStyles
  colors: ThemedColors
  title: ReactNode
  titleLines?: number
  meta: string
  /** `reserve` держит место кнопки, пока подборка из адреса не применена. */
  clearAction: 'reserve' | 'active' | null
  onClearCategories: () => void
  sortMenu: ReactNode
  compactRows: boolean
  densityDisabled: boolean
  onToggleDensity: () => void
  reserveMapLink: boolean
  mapHref: React.ComponentProps<typeof LinkPressable>['href'] | null | undefined
}) {
  const { t } = useTranslation()
  return (
    <View style={layout.top}>
      <View style={layout.header}>
        <View style={[layout.heading, styles.resultsTitleBlock]} testID="places-results-heading">
          <Text style={styles.resultsTitle} numberOfLines={titleLines} testID="places-results-title">{title}</Text>
          <Text style={styles.resultsMeta} numberOfLines={1} testID="places-results-meta">{meta}</Text>
        </View>
        {/* Соседние каталоги — текстовыми ссылками, как на /search (#3919):
            ряд чипов под заголовком тратил высоту и выглядел как фильтры. */}
        <CatalogEntryLinks current="places" variant="inline" />
        <View style={layout.controls}>
          {clearAction ? (
            <Button
              testID={clearAction === 'reserve' ? 'places-desktop-clear-reserve' : 'places-desktop-clear-categories'}
              disabled={clearAction === 'reserve'}
              label={t('map:screens.tabs.PlacesScreen.vse_mesta_e8f3c355')}
              variant="outline"
              size="sm"
              onPress={onClearCategories}
            />
          ) : null}
          {/* Обёртка меню на native сама не сжимается: длинная сортировка вытолкнула бы соседа. */}
          <View style={layout.sort}>{sortMenu}</View>
          <IconButton
            size="sm"
            icon={<Feather name={compactRows ? 'grid' : 'list'} size={18} color={colors.text} />}
            label={compactRows ? t('map:placesDensity.photos') : t('map:placesDensity.compact')}
            disabled={densityDisabled}
            onPress={onToggleDensity}
            testID="places-density-toggle"
          />
        </View>
      </View>
      {reserveMapLink ? (
        <View style={layout.mapLinkSlot} testID="places-map-link-slot">
          {mapHref ? (
            <LinkPressable href={mapHref} style={styles.showResultsOnMapLink} testID="places-show-results-on-map">
              <Text style={{ color: colors.primaryText, textDecorationLine: 'underline' }}>{t('map:screens.tabs.PlacesCatalogMap.showResults')}</Text>
            </LinkPressable>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const { spacing, touchTarget } = DESIGN_TOKENS

const layout = StyleSheet.create({
  top: { gap: spacing.xxs },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    columnGap: spacing.md,
    rowGap: spacing.xxs,
  },
  heading: {
    // 280 — на телефоне рядом не помещается ничего, и заголовок подборки
    // занимает строку целиком, а не сжимается до «Замки, дворц…» (#5411).
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 280,
    minWidth: 0,
    maxWidth: '100%',
    gap: 4,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    // На своей строке управление остаётся у правого края.
    marginLeft: 'auto',
  },
  sort: { flexShrink: 1, minWidth: 0 },
  mapLinkSlot: { minHeight: touchTarget.minHeight },
})
