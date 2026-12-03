// components/home/homeInspirationStyles.ts
// E4: Styles extracted from HomeInspirationSection.tsx (~450 LOC)

import { StyleSheet, Platform } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import type { useThemedColors } from '@/hooks/useTheme';
import { SHOWCASE_GAP, SHOWCASE_MAX_WIDTH, SHOWCASE_SINGLE_COLUMN_GAP } from './homeShowcaseGrid';

type Colors = ReturnType<typeof useThemedColors>;

export const createSectionStyles = (colors: Colors, isMobile: boolean) => StyleSheet.create({
  section: { gap: isMobile ? 20 : 32 },
  sectionMobile: { gap: 18 },
  sectionFrame: {
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: DESIGN_TOKENS.radii.xl,
    backgroundColor: colors.backgroundSecondary,
    paddingHorizontal: isMobile ? 20 : 40,
    paddingTop: isMobile ? 28 : 44,
    paddingBottom: isMobile ? 24 : 36,
    ...Platform.select({
      web: {
        boxShadow: '0 4px 24px rgba(15, 23, 42, 0.06), 0 2px 8px rgba(15, 23, 42, 0.03)',
        backgroundImage: `linear-gradient(135deg, ${colors.backgroundSecondary} 0%, ${colors.surface} 100%)`,
        transition: 'box-shadow 0.3s ease, transform 0.3s ease',
      } as any,
    }),
  },
  titleContainer: { flex: 1, gap: 8, minWidth: 0, alignItems: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, flexShrink: 0 },
  sectionBadge: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: colors.borderLight, borderRadius: DESIGN_TOKENS.radii.pill,
    backgroundColor: colors.surface, paddingHorizontal: 13, paddingVertical: 6,
  },
  sectionBadgeText: { color: colors.textMuted, fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 0.9, textTransform: 'uppercase' },
  showcaseSectionFrame: {
    backgroundColor: colors.backgroundSecondary,
    borderColor: colors.borderLight,
    paddingHorizontal: isMobile ? 16 : 32,
    paddingTop: isMobile ? 24 : 36,
    paddingBottom: isMobile ? 16 : 28,
    ...Platform.select({
      web: {
        boxShadow: '0 2px 16px rgba(15, 23, 42, 0.045)',
        backgroundImage: 'none',
      } as any,
    }),
  },
  showcaseHeader: {
    alignItems: 'center',
    gap: isMobile ? 8 : 12,
    marginBottom: isMobile ? 14 : 20,
  },
  heroTitle: {
    fontSize: isMobile ? 28 : 40,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    letterSpacing: isMobile ? -0.7 : -1.2,
    lineHeight: isMobile ? 34 : 48,
  },
  heroTitleAccent: {
    fontSize: isMobile ? 28 : 40,
    fontWeight: '800',
    color: colors.brand,
    textAlign: 'center',
    letterSpacing: isMobile ? -0.7 : -1.2,
    lineHeight: isMobile ? 34 : 48,
    ...Platform.select({
      web: {
        backgroundImage: `linear-gradient(135deg, ${colors.brand} 0%, ${colors.primary} 100%)`,
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        backgroundClip: 'text',
      } as any,
    }),
  },
  heroSubtitle: {
    fontSize: isMobile ? 15 : 18,
    fontWeight: '400',
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: isMobile ? 23 : 28,
    maxWidth: 600,
    alignSelf: 'center',
    letterSpacing: 0.2,
  },
  // На телефоне шапка секции вместе с padding рамки занимала ~256 px — почти
  // треть экрана до первой карточки (отзыв TestFlight 1.0.5 (8)). Вертикальные
  // поля срезаны втрое.
  // Шапка стоит ближе к своим карточкам, чем к краю рамки: на desktop до сетки
  // остаётся только `marginBottom` секции (32), сверху — 12 поверх отступа рамки.
  // Раньше 64 + 48 давали ~80 px пустоты между подзаголовком и карточками и
  // 313–325 px от рамки до первой карточки у всех трёх витрин главной.
  heroHeader: {
    alignItems: 'center',
    paddingTop: isMobile ? 8 : 12,
    paddingBottom: isMobile ? 16 : 0,
    gap: isMobile ? 8 : 14,
  },
  // #2289: ровная сетка витрины «Идеи для ближайших выходных» — одна flex-сетка
  // для web и native; ширину ячейки задаёт `flexBasis` из HomeInspirationSection.
  showcaseGrid: { width: '100%', maxWidth: SHOWCASE_MAX_WIDTH, alignSelf: 'center', gap: SHOWCASE_GAP },
  showcaseGridSingleColumn: { gap: SHOWCASE_SINGLE_COLUMN_GAP },
  showcaseRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'stretch', gap: SHOWCASE_GAP },
  showcaseCardWrapper: { flexGrow: 0, flexShrink: 1, minWidth: 0 },
  showcaseSkeletonMedia: { width: '100%', aspectRatio: 1 },
  bentoGrid: {
    gap: isMobile ? 12 : 14,
    width: '100%',
  },
  bentoRow: {
    flexDirection: isMobile ? 'column' : 'row',
    gap: isMobile ? 12 : 14,
    alignItems: 'stretch',
    width: '100%',
  },
  bentoCardWide: {
    flex: isMobile ? undefined : 2,
    width: isMobile ? '100%' : undefined,
    minHeight: isMobile ? 220 : 340,
  },
  bentoCardNarrow: {
    flex: isMobile ? undefined : 1,
    width: isMobile ? '100%' : undefined,
    minHeight: isMobile ? 200 : 280,
  },
  // ── Horizontal rail (carousel) layout ────────────────────────────────────
  // Used by the "Популярное"/"Новые" feeds so they don't repeat the editorial
  // grid rhythm of the weekend showcase right above them.
  railCard: {
    minHeight: isMobile ? 250 : 300,
    ...Platform.select({ web: { scrollSnapAlign: 'start' } as any }),
  },
  viewMoreButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: isMobile ? 20 : 28, paddingVertical: isMobile ? 13 : 16,
    borderRadius: DESIGN_TOKENS.radii.pill, backgroundColor: colors.surface,
    borderWidth: 1.5, borderColor: colors.border, flexShrink: 0,
    ...Platform.select({ web: {
      transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
      boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
    } }),
  },
  viewMoreButtonMobile: { flexShrink: 0, width: '100%', maxWidth: 320 },
  viewMoreButtonHover: {
    backgroundColor: colors.primarySoft, borderColor: colors.primary,
    ...Platform.select({ web: { transform: 'translateY(-3px) scale(1.02)', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' } }),
  },
  viewMoreText: { fontSize: isMobile ? 14 : 15, fontWeight: '600', color: colors.text },
  emptyState: {
    borderRadius: DESIGN_TOKENS.radii.xl, borderWidth: 1, borderColor: colors.borderLight,
    backgroundColor: colors.surface, paddingHorizontal: isMobile ? 24 : 40, paddingVertical: isMobile ? 32 : 48,
    alignItems: 'center', gap: 16,
    ...Platform.select({ web: {
      boxShadow: '0 4px 20px rgba(0,0,0,0.06)',
      backgroundImage: `radial-gradient(ellipse 60% 55% at 50% 110%, ${colors.primarySoft} 0%, transparent 70%)`,
      backgroundRepeat: 'no-repeat',
    } }),
  },
  emptyStateIconWrap: {
    width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryAlpha30, marginBottom: 2,
  },
  emptyStateTitle: { color: colors.text, fontSize: isMobile ? 16 : 18, lineHeight: isMobile ? 22 : 25, fontWeight: '700', letterSpacing: -0.2 },
  emptyStateSubtitle: { color: colors.textMuted, fontSize: isMobile ? 13 : 14, lineHeight: isMobile ? 18 : 21 },
  errorFallbackActions: {
    alignItems: 'center',
    marginTop: isMobile ? 10 : 14,
  },
});

export const createSectionsStyles = (colors: Colors, isMobile: boolean) => StyleSheet.create({
  band: {
    paddingVertical: isMobile ? 20 : 36, backgroundColor: colors.background, width: '100%', alignSelf: 'stretch',
    ...Platform.select({ web: {
      backgroundImage: 'none',
    } }),
  },
  bandMobile: { paddingVertical: 18 },
  container: { gap: 24, width: '100%', alignSelf: 'stretch' },
  containerMobile: { gap: 18 },

  // ── Outer section card ────────────────────────────────────────────────────
  quickFiltersSection: {
    width: '100%',
    backgroundColor: colors.background,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    gap: isMobile ? 18 : 26,
    overflow: 'visible',
    ...Platform.select({ web: {
      boxShadow: 'none',
      backgroundImage: 'none',
      // Keep the «Быстрый подбор» badge clear of the sticky header when this
      // section is reached via anchor/programmatic scroll.
      scrollMarginTop: isMobile ? 110 : 96,
    } as any }),
  },

  // ── Decorative background accent blobs ───────────────────────────────────
  quickFiltersAccentBlob1: {
    display: 'none',
  },
  quickFiltersAccentBlob2: {
    display: 'none',
  },

  // ── Header row ────────────────────────────────────────────────────────────
  quickFiltersHeader: {
    flexDirection: isMobile ? 'column' : 'row',
    alignItems: isMobile ? 'flex-start' : 'center',
    justifyContent: 'space-between',
    gap: isMobile ? 14 : 24,
  },
  quickFiltersHeaderLeft: { gap: 8, flex: 1, minWidth: 0 },

  quickFiltersBadge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: colors.primaryAlpha30, borderRadius: DESIGN_TOKENS.radii.pill,
    backgroundColor: colors.primarySoft, paddingHorizontal: 13, paddingVertical: 6,
    ...Platform.select({ web: { boxShadow: 'none' } }),
  },
  quickFiltersBadgeText: { color: colors.primaryText, fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 0.9, textTransform: 'uppercase' },

  quickFiltersTitle: {
    color: colors.text,
    fontSize: isMobile ? 24 : 34,
    lineHeight: isMobile ? 30 : 42,
    fontWeight: '800',
    letterSpacing: 0,
  },
  quickFiltersTitleAccent: {
    color: colors.primaryText,
  },
  quickFiltersSubtitle: { color: colors.textMuted, fontSize: isMobile ? 14 : 16, lineHeight: isMobile ? 21 : 24, maxWidth: 640, letterSpacing: 0 },

  quickFiltersArticlesButton: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: DESIGN_TOKENS.radii.pill, borderWidth: 1,
    borderColor: colors.primaryAlpha30,
    backgroundColor: colors.surface,
    paddingHorizontal: isMobile ? 18 : 20, paddingVertical: isMobile ? 11 : 12,
    flexShrink: 0, alignSelf: isMobile ? 'flex-start' : 'auto',
    ...Platform.select({ web: {
      transition: 'transform 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease, border-color 0.2s ease',
      whiteSpace: 'nowrap',
    } as any }),
  },
  quickFiltersArticlesButtonHover: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    ...Platform.select({ web: { transform: 'translateY(-1px)' } }),
  },
  quickFiltersArticlesText: { color: colors.primaryText, fontSize: 15, lineHeight: 20, fontWeight: '700', letterSpacing: 0.2 },

  // ── Filter cards grid ─────────────────────────────────────────────────────
  quickFiltersGrid: {
    flexDirection: isMobile ? 'column' : 'row',
    flexWrap: isMobile ? 'nowrap' : 'wrap',
    gap: isMobile ? 10 : 12,
    ...Platform.select({
      web: !isMobile
        ? ({
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            alignItems: 'stretch',
          } as any)
        : null,
    }),
  },

  // Each filter group is now a card
  filterGroupCard: {
    borderRadius: 12, borderWidth: 1, borderColor: colors.borderLight,
    backgroundColor: colors.surface,
    paddingHorizontal: isMobile ? 16 : 18, paddingVertical: isMobile ? 16 : 18,
    gap: isMobile ? 12 : 14,
    flexBasis: isMobile ? 'auto' : '47%',
    flexGrow: 1,
    minHeight: isMobile ? 0 : 178,
    ...Platform.select({ web: {
      boxShadow: '0 1px 5px rgba(15, 23, 42, 0.035)',
      transition: 'box-shadow 0.18s ease, border-color 0.18s ease',
    } as any }),
  },
  // Last row: items 4 & 5 span 3 cols each → centered look
  filterGroupCardLastRowFirst: Platform.select({
    web: !isMobile ? ({ gridColumn: '1 / span 3' } as any) : {},
  }) as any,
  filterGroupCardLastRowSecond: Platform.select({
    web: !isMobile ? ({ gridColumn: '4 / span 3' } as any) : {},
  }) as any,
  filterGroupCardHover: {
    borderColor: colors.primary,
    ...Platform.select({ web: { boxShadow: `0 3px 12px ${colors.primary}14` } }),
  },

  filterGroupCardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  filterGroupIconWrap: {
    width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primaryAlpha30,
    backgroundColor: colors.primarySoft,
  },
  filterGroupIconColor: { color: colors.primaryText },
  filterGroupTitleBlock: { flex: 1, minWidth: 0, gap: 3 },
  filterGroupTitleText: { color: colors.text, fontSize: isMobile ? 16 : 17, lineHeight: isMobile ? 21 : 22, fontWeight: '700', letterSpacing: 0, flexShrink: 1 },
  filterGroupDescriptionText: { color: colors.textMuted, fontSize: isMobile ? 13 : 14, lineHeight: isMobile ? 18 : 19 },

  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: isMobile ? 8 : 8, marginTop: 'auto' },
  chipsWrapMobile: { width: '100%' },

  chip: {
    borderRadius: DESIGN_TOKENS.radii.pill, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: isMobile ? 13 : 14, paddingVertical: isMobile ? 10 : 8,
    ...Platform.select({ web: {
      cursor: 'pointer',
      transition: 'background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease',
    } }),
  },
  chipHover: {
    borderColor: colors.primaryAlpha30,
    backgroundColor: colors.primarySoft,
  },
  chipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  chipMobile: {
    flexGrow: 0,
    flexShrink: 1,
    maxWidth: '100%',
  },
  chipText: { color: colors.text, fontSize: isMobile ? 13 : 14, lineHeight: isMobile ? 18 : 20, fontWeight: '600' },
  chipTextSelected: { color: colors.textOnPrimary, fontWeight: '700' },

  // #3573: «Нет идей?» — строка под быстрым подбором со «Случайным маршрутом».
  noIdeasRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14,
    marginTop: isMobile ? 4 : 6, paddingTop: isMobile ? 14 : 16,
    borderTopWidth: 1, borderTopColor: colors.borderLight,
  },
  noIdeasRowMobile: { flexDirection: 'column', alignItems: 'flex-start', gap: 10 },
  noIdeasTextWrap: { flexShrink: 1, minWidth: 0, gap: 2 },
  noIdeasTitle: { color: colors.text, fontSize: isMobile ? 15 : 16, lineHeight: isMobile ? 20 : 22, fontWeight: '700' },
  noIdeasHint: { color: colors.textMuted, fontSize: isMobile ? 13 : 14, lineHeight: isMobile ? 18 : 19 },
  noIdeasChip: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
});
