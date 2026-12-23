import { Platform, StyleSheet } from 'react-native';
import { CARD_GEOMETRY } from '@/components/listTravel/travelCatalogGeometry';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { CARD_HOVER_TRANSITION } from '@/components/ui/unifiedTravelCardTokens';

/**
 * Прежний видимый размер desktop-кнопки «редактировать/удалить» (#1740).
 *
 * Ширина сходится с вёрсткой (иконка 14 + паддинги по 8), а высота — НЕТ:
 * 14 + 2·2 даёт 18, тогда как отрисованная кнопка была 19. Лишний пиксель
 * приносит строчный бокс иконочного шрифта, который выше номинального size.
 * Поэтому оба числа — замер, а не арифметика: пересчитывать их «из паддингов»
 * нельзя, иначе пилюля уедет на пиксель; проверять только новым замером.
 */
const ADMIN_BTN_DESKTOP_WIDTH = 30
const ADMIN_BTN_DESKTOP_HEIGHT = 19

// Inline meta-text scale: bodySmall on web, caption on native.
const META_TEXT_FONT_SIZE =
  Platform.OS === 'web'
    ? DESIGN_TOKENS.typography.scale.bodySmall.fontSize
    : DESIGN_TOKENS.typography.scale.caption.fontSize;
const META_TEXT_LINE_HEIGHT =
  Platform.OS === 'web'
    ? DESIGN_TOKENS.typography.scale.bodySmall.lineHeight
    : DESIGN_TOKENS.typography.scale.caption.lineHeight;
const TITLE_TEXT_LINE_HEIGHT = Platform.OS === 'web' ? CARD_GEOMETRY.titleLineHeight : 19;

/**
 * Высоты текстового блока карточки — один источник для стилей ниже и для
 * каркаса `TravelListItemSkeleton` (#2176): каркас занимает место настоящей
 * карточки, а не «примерно столько же».
 */
export const TRAVEL_CARD_TITLE_MIN_HEIGHT = TITLE_TEXT_LINE_HEIGHT * CARD_GEOMETRY.titleLines;
export const TRAVEL_CARD_META_LINE_HEIGHT = META_TEXT_LINE_HEIGHT;

export const createTravelListItemStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    wrap: {
      width: '100%',
      // `transition` живёт здесь, в уже существующем web-касте: подъём под
      // курсором ведёт обёртка (см. TravelListItem), и анимировать нужно её.
      ...(Platform.OS === 'web'
        ? ({ height: '100%', transition: CARD_HOVER_TRANSITION } as any)
        : {}),
    },

    // Современная минималистичная карточка
    card: {
      width: '100%',
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.lg,
      borderWidth: CARD_GEOMETRY.borderWidth,
      borderColor: colors.borderLight,
      overflow: 'hidden',
      ...(Platform.OS === 'web'
        ? ({
            maxWidth: '100%',
            alignSelf: 'stretch',
            transition: 'all 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
            willChange: 'transform, box-shadow, border-color',
          } as any)
        : null),
      // Мягкие тени для глубины
      ...Platform.select({
        web: {
          // Hard-coded 50% white inset created a bright bar across the top edge in dark mode.
          // Lower alpha keeps a subtle highlight in light mode without blowing out on dark surfaces.
          boxShadow: '0 2px 12px rgba(0, 0, 0, 0.06), 0 1px 4px rgba(0, 0, 0, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
        } as any,
        ios: {
          shadowColor: DESIGN_TOKENS.colors.text,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.08,
          shadowRadius: 12,
        },
        android: { elevation: 3 },
        default: {
          shadowColor: DESIGN_TOKENS.colors.text,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.08,
          shadowRadius: 12,
        },
      }),
    },
    cardHomeFeatured: {
      borderWidth: 1,
      borderColor: colors.primaryAlpha30,
      ...Platform.select({
        web: {
          boxShadow: DESIGN_TOKENS.shadows.medium,
          transition: 'transform 0.3s ease, box-shadow 0.3s ease, border-color 0.2s ease',
          backgroundImage: `linear-gradient(180deg, ${colors.surface} 0%, ${colors.backgroundSecondary} 100%)`,
          backgroundRepeat: 'no-repeat',
        } as any,
      }),
    },

    androidOptimized: {
      shadowColor: undefined,
      shadowOffset: undefined,
      shadowOpacity: undefined,
      shadowRadius: undefined,
    },

    selected: {
      ...Platform.select({
        web: {
          boxShadow: `0 0 0 3px ${colors.primary}`,
          outlineStyle: 'none',
        } as any,
        default: {
          borderColor: colors.primary,
          borderWidth: 2.5,
        },
      }),
    },

    selectedOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(77, 124, 112, 0.22)',
      zIndex: 2,
      borderRadius: DESIGN_TOKENS.radii.lg,
      pointerEvents: 'none',
    },

    single: {
      maxWidth: 600,
      alignSelf: 'center',
    },

    // Упрощенные кнопки управления — скрыты по умолчанию, видны при hover
    adminActionsContainer: {
      position: 'absolute',
      top: DESIGN_TOKENS.spacing.sm,
      left: DESIGN_TOKENS.spacing.sm,
      zIndex: 20,
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
      // Компактный glass-пил, по высоте близкий к кнопке избранного
      backgroundColor: colors.surfaceMuted,
      borderRadius: DESIGN_TOKENS.radii.full,
      paddingHorizontal: DESIGN_TOKENS.spacing.xs,
      paddingVertical: DESIGN_TOKENS.spacing.xs * 0.75,
      ...(Platform.OS === 'web'
        ? {
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            opacity: 1,
          }
        : {}),
    },

    adminActionsContainerMobile: {
      top: 8,
      left: 8,
      gap: 2,
      paddingHorizontal: 5,
      paddingVertical: 4,
      // Mobile web: kill the live backdrop-filter (frost rule, CLAUDE.md). The translucent
      // surfaceMuted background already gives the frosted-glass look without re-rasterizing
      // the scrolling list behind each card every frame.
      ...(Platform.OS === 'web'
        ? ({ backdropFilter: 'none', WebkitBackdropFilter: 'none' } as any)
        : {}),
    },

    // Desktop: видимое тело кнопки было ADMIN_BTN_DESKTOP_WIDTH×HEIGHT (30×19),
    // размер не был объявлен, и гейт тач-таргетов кнопку не видел по построению
    // (#1740). Рамка 44×44 объявлена явно, а отрицательные поля возвращают
    // пилюле прежние 31 по высоте и прежнюю ширину: рамки соседей через
    // разделитель (8 + 1 + 8) не пересекаются (7 + 7 < 17).
    // Внешний размер теперь задаёт рамка, а не паддинги (контент 14 меньше 44),
    // и на mobile поля/паддинги перебивает `adminBtnMobile` (#1734).
    adminBtn: {
      minWidth: DESIGN_TOKENS.touchTarget.minWidth,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      marginVertical: -(DESIGN_TOKENS.touchTarget.minHeight - ADMIN_BTN_DESKTOP_HEIGHT) / 2,
      marginHorizontal: -(DESIGN_TOKENS.touchTarget.minWidth - ADMIN_BTN_DESKTOP_WIDTH) / 2,
      paddingHorizontal: DESIGN_TOKENS.spacing.xs,
      paddingVertical: DESIGN_TOKENS.spacing.xs * 0.25,
      borderRadius: DESIGN_TOKENS.radii.full,
      justifyContent: 'center',
      alignItems: 'center',
      ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
    },

    // Тач-таргет 44dp при прежней стеклянной пилюле (#1734): видимого тела у
    // кнопки нет — только иконка, поэтому рамка прозрачна сама по себе, а
    // отрицательные поля возвращают пилюле прежнюю высоту (30) и почти прежнюю
    // ширину. По горизонтали поле меньше (−3), чтобы рамки «редактировать» и
    // «удалить» не наезжали друг на друга через разделитель.
    adminBtnMobile: {
      minWidth: DESIGN_TOKENS.touchTarget.minWidth,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      marginVertical: -(DESIGN_TOKENS.touchTarget.minHeight - 30) / 2,
      marginHorizontal: -3,
      paddingHorizontal: 5,
      paddingVertical: 5,
    },

    adminDivider: {
      width: 1,
      height: 16,
      backgroundColor: colors.border,
    },

    adminDividerMobile: {
      height: 14,
    },

    favoriteButtonContainer: {
      position: 'absolute',
      top: DESIGN_TOKENS.spacing.sm,
      right: DESIGN_TOKENS.spacing.sm,
      zIndex: 20,
    },

    cardContentContainer: {
      paddingHorizontal: CARD_GEOMETRY.contentPaddingHorizontal,
      paddingTop: Platform.OS === 'web' ? CARD_GEOMETRY.contentPaddingTop : 10,
      paddingBottom: Platform.OS === 'web' ? CARD_GEOMETRY.contentPaddingBottom : 12,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },

    contentStack: {
      width: '100%',
      minWidth: 0,
      gap: Platform.OS === 'web' ? CARD_GEOMETRY.contentGap : 3,
    },

    // Detail rails swap a single row of skeletons for cards with optional
    // decision metadata. Reserve the full stack in both states so the next
    // section stays in place even when the payload has only one card.
    reservedMetadataStack: {
      minHeight: TRAVEL_CARD_TITLE_MIN_HEIGHT + TRAVEL_CARD_META_LINE_HEIGHT +
        Math.max(CARD_GEOMETRY.metaMinHeight,
          TRAVEL_CARD_META_LINE_HEIGHT + CARD_GEOMETRY.metaPaddingTop + CARD_GEOMETRY.metaBadgePaddingTop) +
        2 * CARD_GEOMETRY.contentGap,
    },

    titleInline: {
      fontSize: Platform.OS === 'web'
        ? DESIGN_TOKENS.typography.sizes.md
        : DESIGN_TOKENS.typography.sizes.sm,
      lineHeight: TITLE_TEXT_LINE_HEIGHT,
      minHeight: TRAVEL_CARD_TITLE_MIN_HEIGHT,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold as any,
      color: colors.text,
      width: '100%',
      minWidth: 0,
    },

    inlineMetaGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      flexShrink: 1,
      minWidth: 0,
      gap: 0,
      overflow: 'hidden',
    },

    // Компактная мета-информация — одна строка
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'flex-start',
      columnGap: 6,
      rowGap: Platform.OS === 'web' ? 2 : 3,
      minHeight: Platform.OS === 'web' ? CARD_GEOMETRY.metaMinHeight : 20,
      paddingTop: 1,
    },

    // Правая часть: рейтинг + бейджи
    metaBadgesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 4,
      flexShrink: 0,
      maxWidth: '100%',
      minWidth: 0,
      paddingTop: Platform.OS === 'web' ? 1 : 0,
    },

    engagementMetricsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Platform.OS === 'web' ? 10 : 8,
      flexShrink: 0,
    },

    engagementMetric: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      flexShrink: 0,
      position: 'relative',
    },

    engagementMetricText: {
      fontSize: META_TEXT_FONT_SIZE,
      lineHeight: META_TEXT_LINE_HEIGHT,
      color: colors.textSecondary,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold as any,
    },

    engagementTooltip: {
      position: 'absolute',
      bottom: 22,
      left: '50%',
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: DESIGN_TOKENS.radii.sm,
      backgroundColor: colors.text,
      zIndex: 30,
      ...(Platform.OS === 'web'
        ? {
            transform: 'translateX(-50%)',
            boxShadow: '0 8px 20px rgba(0,0,0,0.16)',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          } as any
        : {}),
    },

    engagementTooltipText: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      lineHeight: 16,
      color: colors.background,
      fontWeight: DESIGN_TOKENS.typography.weights.medium as any,
    },

    decisionMeta: {
      fontSize: META_TEXT_FONT_SIZE,
      lineHeight: META_TEXT_LINE_HEIGHT,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold as any,
      color: colors.textSecondary,
    },

    matchedPointRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
      minWidth: 0,
    },

    matchedPointName: { flexShrink: 1, minWidth: 0 },

    // Inline рейтинг (без чипа)
    metaRating: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      flexShrink: 0,
    },

    metaRatingStar: {
      fontSize: Platform.OS === 'web' ? 11 : 10,
      lineHeight: Platform.OS === 'web' ? 14 : 12,
      color: colors.warning,
    },

    metaRatingValue: {
      fontSize: Platform.OS === 'web' ? 12 : 11,
      lineHeight: Platform.OS === 'web' ? 14 : 14,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold as any,
      color: colors.textSecondary,
    },

    // Точка-разделитель между мета-элементами
    metaDot: {
      width: 3,
      height: 3,
      borderRadius: 1.5,
      backgroundColor: colors.textMuted,
      marginHorizontal: 4,
      opacity: 0.5,
      flexShrink: 0,
    },

    // Оверлей просмотров на фото (mobile web + native): тёмная пилюля в углу,
    // читаемая поверх любого кадра.
    viewsOverlayBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 3,
      paddingHorizontal: 7,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: 'rgba(0,0,0,0.55)',
    },
    viewsOverlayText: {
      color: colors.textOnDark,
      fontSize: META_TEXT_FONT_SIZE,
      lineHeight: META_TEXT_LINE_HEIGHT,
      fontWeight: '600',
    },

    // Оверлей автора на фото для компактных/мобильных карточек, где текстовая
    // строка автора скрыта. Зеркалит бейдж просмотров (нижний-левый угол).
    authorOverlayBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 3,
      paddingHorizontal: 7,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: 'rgba(0,0,0,0.55)',
      maxWidth: 160,
    },
    authorOverlayText: {
      color: colors.textOnDark,
      fontSize: META_TEXT_FONT_SIZE,
      lineHeight: META_TEXT_LINE_HEIGHT,
      fontWeight: '600',
      flexShrink: 1,
    },

    metaTxt: {
      fontSize: META_TEXT_FONT_SIZE,
      color: colors.textSecondary,
      fontWeight: DESIGN_TOKENS.typography.weights.medium as any,
      lineHeight: META_TEXT_LINE_HEIGHT,
      minWidth: 0,
    },

    // Inline теги стран (без pill-фона)
    tags: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      flexShrink: 1,
      minWidth: 0,
    },

    // Страны рядом с автором важнее него: автор сжимается первым, а страны не
    // шире 70%. Без автора (узкая карточка) страны занимают всю строку (#3918).
    tagsBesideAuthor: {
      flexShrink: 0,
      maxWidth: '70%',
    },

    tagTxt: {
      fontSize: META_TEXT_FONT_SIZE,
      color: colors.textSecondary,
      fontWeight: DESIGN_TOKENS.typography.weights.medium as any,
      lineHeight: META_TEXT_LINE_HEIGHT,
      flexShrink: 1,
      // Без минимальной ширины: короткая страна («Польша») раньше получала
      // пустое поле до 64px перед «· автор» (#3918). От схлопывания на узкой
      // карточке страну бережёт `tagsBesideAuthor` (не сжимается раньше автора).
      minWidth: 0,
    },

    tagMore: {
      fontSize: META_TEXT_FONT_SIZE,
      color: colors.textMuted,
      fontWeight: DESIGN_TOKENS.typography.weights.medium,
      lineHeight: META_TEXT_LINE_HEIGHT,
      flexShrink: 0,
    },

    // Чекбоксы выбора
    checkWrap: {
      position: 'absolute',
      top: 8,
      right: 8,
      zIndex: 20,
      padding: 4,
    },

    checkboxHitTarget: {
      minWidth: 44,
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
    },

    // Decoration, centered within a real 44dp target on web and native.
    selectionCheckboxGlyph: {
      width: 28,
      height: 28,
      borderRadius: DESIGN_TOKENS.radii.full,
      borderWidth: 2,
      borderColor: 'rgba(255,255,255,0.85)',
      backgroundColor: 'rgba(0,0,0,0.28)',
      justifyContent: 'center',
      alignItems: 'center',
      ...(Platform.OS === 'web'
        ? { cursor: 'pointer', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }
        : {}),
    },

    selectionCheckboxGlyphChecked: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
  });
