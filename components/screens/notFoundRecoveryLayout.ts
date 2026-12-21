import { StyleSheet } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'

/**
 * #4374: геометрия блока восстановления на 404 (поиск и три популярных маршрута).
 *
 * Сам блок — отложенный чанк (`NotFoundRecovery`): экран 404 сидит в `_layout`
 * (его статически держит `RootDocumentStack`), и набор главной не должен
 * утяжелять стартовый код каждой страницы. Эти стили общие для блока и для его
 * резерва, поэтому замена резерва блоком не сдвигает «На главную» и «Назад».
 */

/** Высота поля поиска героя главной в широкой раскладке (`HomeHeroSearchBar`, isMobile=false). */
export const NOT_FOUND_SEARCH_FIELD_HEIGHT = 50

/** Строка примеров под полем (`HomeHeroSearchBar`, только web и локаль en): 13/18. */
const SEARCH_EXAMPLES_LINE_HEIGHT = 18

const CARD_TITLE_LINE_HEIGHT = 18
const CARD_TITLE_LINES = 2

export const notFoundRecoveryLayout = StyleSheet.create({
  search: {
    marginTop: DESIGN_TOKENS.spacing.lg,
    width: '100%',
    maxWidth: 420,
    minHeight: NOT_FOUND_SEARCH_FIELD_HEIGHT,
  },
  // Резерв поля в локали en: под полем есть строка примеров.
  searchWithExamples: {
    minHeight: NOT_FOUND_SEARCH_FIELD_HEIGHT + SEARCH_EXAMPLES_LINE_HEIGHT,
  },
  popular: {
    marginTop: DESIGN_TOKENS.spacing.lg,
    width: '100%',
    maxWidth: 640,
    gap: DESIGN_TOKENS.spacing.sm,
  },
  popularTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  popularRow: {
    flexDirection: 'row',
    gap: DESIGN_TOKENS.spacing.sm,
  },
  popularCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.md,
  },
  // RN Web Image applies the local asset's intrinsic height even with an
  // aspectRatio. Reserve the frame on an ordinary View; the image fills it.
  popularImage: {
    width: '100%',
    aspectRatio: 3 / 2,
    position: 'relative',
    overflow: 'hidden',
  },
  popularImageContent: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  // Две строки названия зарезервированы всегда: короткое название и резерв
  // без текста дают ту же высоту карточки.
  popularCardTitle: {
    padding: DESIGN_TOKENS.spacing.xs,
    minHeight: CARD_TITLE_LINE_HEIGHT * CARD_TITLE_LINES + DESIGN_TOKENS.spacing.xs * 2,
    fontSize: 13,
    lineHeight: CARD_TITLE_LINE_HEIGHT,
    fontWeight: '600',
  },
})
