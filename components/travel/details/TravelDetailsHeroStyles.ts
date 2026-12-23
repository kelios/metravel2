import { Platform, StyleSheet } from 'react-native'
import { useMemo } from 'react'

import { DESIGN_TOKENS, NATIVE_SHADOW_COLOR } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'

import { TRAVEL_DETAILS_SECTION_RHYTHM } from './styles/travelDetailsSectionRhythm'

/**
 * Hero-набор стилей детали путешествия. Ключи `sliderContainer` и
 * `heroFavoriteBtn*` живут ТОЛЬКО здесь: копии в агрегате
 * `useTravelDetailsStyles` не читал никто, зато они разошлись по значению и
 * ловили правку на себя (#1708). Владение ключами держит гейт
 * `__tests__/components/travel/travelDetailsStyleKeyOwnership.test.ts`; общее с
 * агрегатом идёт спредом из `TRAVEL_DETAILS_SECTION_RHYTHM`, а не копией.
 */
/**
 * Шкала слоёв внутри `travel-details-hero-slider-container`. Контейнер — View
 * (на web `position: relative; z-index: 0`), то есть свой стековый контекст:
 * значения сравниваются только между его детьми и наружу не выходят.
 * Сердечко обязано быть выше слайдера в SSG-handoff и LCP-оверлея — иначе
 * клик в его центре забирает `slider-slide-0` (#2116).
 */
export const TRAVEL_HERO_LAYERS = {
  lcpOverlay: 5,
  sliderDuringSsgHandoff: 6,
  favoriteToggle: 7,
} as const

export const getTravelDetailsHeroStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    ...TRAVEL_DETAILS_SECTION_RHYTHM,
    quickJumpWrapper: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: DESIGN_TOKENS.spacing.xs,
      gap: 0,
    },
    quickJumpStickyMobile: {
      ...(Platform.OS === 'web'
        ? ({
            position: 'sticky',
            top: 0,
            zIndex: 20,
            marginTop: 0,
            marginBottom: DESIGN_TOKENS.spacing.sm,
            paddingTop: DESIGN_TOKENS.spacing.xxs,
            paddingBottom: DESIGN_TOKENS.spacing.xxs,
            backgroundColor: colors.background,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.borderLight,
          } as any)
        : {}),
    },
    quickJumpStickyNativeBar: {
      width: '100%',
      backgroundColor: colors.background,
      paddingTop: DESIGN_TOKENS.spacing.xxs,
      paddingBottom: DESIGN_TOKENS.spacing.xxs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderLight,
    },
    quickJumpStickyNativeInner: {
      marginTop: 0,
      marginBottom: 0,
      width: '100%',
    },
    quickJumpScroll: {
      flexGrow: 0,
    },
    quickJumpScrollContent: {
      paddingRight: DESIGN_TOKENS.spacing.md,
    },
    quickJumpChip: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 44,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: DESIGN_TOKENS.radii.sm,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderStyle: 'solid',
      backgroundColor: colors.surface,
      marginRight: DESIGN_TOKENS.spacing.xs,
      marginBottom: DESIGN_TOKENS.spacing.xs,
      gap: 8,
      ...(Platform.OS === 'web'
        ? ({
            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
            cursor: 'pointer',
          } as any)
        : {}),
    },
    // Наведение мыши на чип и на кнопку «В избранное» — состояние `hovered` у Pressable
    // (`TravelHeroQuickJumps`, `TravelHeroFavoriteToggle`): ключ-псевдокласс в StyleSheet
    // react-native-web компилирует в битое правило (#2036). Цвета и тени задуманного
    // отклика основного чипа и кнопки избранного были литералами rgba без токена —
    // перенесены только подъём и масштаб.
    quickJumpChipHovered: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
      transform: [{ translateY: -1 }],
      ...(Platform.OS === 'web' ? ({ boxShadow: colors.boxShadows.hover } as any) : {}),
    },
    quickJumpChipPrimaryHovered: {
      transform: [{ translateY: -1 }],
    },
    quickJumpChipMobile: {
      marginBottom: 0,
    },
    quickJumpChipPressed: {
      backgroundColor: colors.primarySoft,
    },
    quickJumpChipPrimary: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
      ...(Platform.OS === 'web'
        ? ({
            boxShadow: '0 6px 16px rgba(255,107,0,0.22)',
          } as any)
        : {}),
    },
    quickJumpLabel: {
      fontSize: 13,
      fontWeight: '500' as any,
      color: colors.text,
      letterSpacing: 0,
      lineHeight: 18,
    },
    quickJumpLabelPrimary: {
      color: colors.textOnPrimary,
      fontWeight: '800' as any,
    },
    sliderContainer: {
      width: '100%',
      borderRadius: DESIGN_TOKENS.radii.md,
      overflow: 'hidden',
      marginBottom: 0,
      backgroundColor: colors.surface,
      position: 'relative' as any,
      borderWidth: Platform.select({ default: 1, web: 1 }),
      borderColor: colors.borderLight,
      borderStyle: 'solid',
      ...(Platform.OS === 'web'
        ? ({
            boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
          } as any)
        : {
            shadowColor: NATIVE_SHADOW_COLOR,
            shadowOpacity: 0.1,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 10 },
            elevation: 4,
          }),
    },
    heroFavoriteBtn: {
      position: 'absolute' as any,
      top: 14,
      right: 14,
      zIndex: TRAVEL_HERO_LAYERS.favoriteToggle,
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: 'rgba(0,0,0,0.45)',
      alignItems: 'center' as any,
      justifyContent: 'center' as any,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.15)',
      ...(Platform.OS === 'web'
        ? ({
            cursor: 'pointer',
            backdropFilter: 'blur(20px) saturate(1.8)',
            WebkitBackdropFilter: 'blur(20px) saturate(1.8)',
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
          } as any)
        : {}),
    },
    heroFavoriteBtnHovered: {
      transform: [{ scale: 1.08 }],
    },
    heroFavoriteBtnActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
      ...(Platform.OS === 'web'
        ? ({
            boxShadow: '0 4px 16px rgba(255,107,0,0.4)',
          } as any)
        : {}),
    },
    heroFavoriteBtnMobile: {
      width: 44,
      height: 44,
      borderRadius: 22,
      paddingHorizontal: 0,
      paddingVertical: 0,
      flexDirection: 'row' as any,
      gap: 0,
      minWidth: 44,
      minHeight: 44,
    },
    heroFavoriteBtnLabel: {
      fontSize: 13,
      fontWeight: '600' as any,
      color: colors.textOnDark,
      ...(Platform.OS === 'web'
        ? ({
            textShadow: '0 1px 4px rgba(0,0,0,0.4)',
          } as any)
        : {
            textShadowColor: 'rgba(0,0,0,0.4)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 3,
          }),
    },
    heroFavoriteBtnLabelActive: {
      color: colors.textOnPrimary,
    },
  })

export const useTravelDetailsHeroStyles = () => {
  const colors = useThemedColors()
  return useMemo(() => getTravelDetailsHeroStyles(colors), [colors])
}
