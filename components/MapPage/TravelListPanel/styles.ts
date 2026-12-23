import { StyleSheet } from 'react-native'

import type { ThemedColors } from '@/hooks/useTheme'

import { IS_WEB } from './helpers'

export const getStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    list: { paddingBottom: 8, alignItems: 'center' },
    listHeaderCard: {
      width: '100%',
      padding: 14,
      marginBottom: 10,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
      gap: 10,
    },
    listHeaderTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
    },
    listHeaderTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: 0,
    },
    listHeaderCountChip: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: colors.primarySoft,
    },
    listHeaderCountChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryText,
    },
    listHeaderHint: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
    filtersIconButton: {
      width: 44,
      height: 44,
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    filtersIconButtonPressed: { opacity: 0.7 },
    webScrollView: {
      flex: 1,
      minHeight: 0,
      width: '100%',
      ...(IS_WEB
        ? ({ scrollbarWidth: 'thin', scrollbarColor: `${colors.border} transparent` } as any)
        : null),
    },
    nativeList: {
      flex: 1,
      minHeight: 0,
      width: '100%',
    },
    nearbyCompactRow: {
      width: '100%', minHeight: 62, paddingHorizontal: 10, paddingVertical: 6,
      marginBottom: 4, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight, backgroundColor: colors.surface, justifyContent: 'center',
    },
    compactPreviewCard: {
      width: '100%',
      minHeight: 76,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 8,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    compactPreviewCardPressed: {
      opacity: 0.85,
    },
    compactPreviewIcon: {
      width: 42,
      height: 42,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundSecondary,
    },
    compactPreviewIconText: {
      color: colors.primaryText,
      fontSize: 20,
      fontWeight: '800',
    },
    compactPreviewText: {
      flex: 1,
      minWidth: 0,
    },
    compactPreviewTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '800',
      lineHeight: 20,
    },
    compactPreviewSubtitle: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 16,
      marginTop: 2,
    },
    loader: { paddingVertical: 16, alignItems: 'center' },
    endText: {
      textAlign: 'center',
      color: colors.textMuted,
      paddingVertical: 16,
      fontSize: 12,
    },
    skeletonContainer: { padding: 12, gap: 12 },
    skeletonCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    skeletonLines: { flex: 1, gap: 8 },
  })

export type TravelListStyles = ReturnType<typeof getStyles>
