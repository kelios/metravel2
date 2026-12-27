import { StyleSheet, Platform } from 'react-native';

interface CreateProfileScreenStylesArgs {
  colors: { background: string };
  contentPadding: number;
  gapSize: number;
  isDesktopWeb: boolean;
  maxContentWidth: number;
}

export const createProfileScreenStyles = ({
  colors,
  contentPadding,
  gapSize,
  isDesktopWeb,
  maxContentWidth,
}: CreateProfileScreenStylesArgs) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    listContent: {
      paddingHorizontal: contentPadding,
      paddingBottom: 0,
      paddingTop: 12,
      rowGap: gapSize,
      maxWidth: Platform.OS === 'web' ? (isDesktopWeb ? maxContentWidth : undefined) : undefined,
      alignSelf: Platform.OS === 'web' ? 'center' : undefined,
      width: Platform.OS === 'web' ? '100%' : undefined,
    },
    headerComponent: {
      backgroundColor: colors.background,
    },
    tabRailRow: { flexDirection: 'row', alignItems: 'center' },
    tabRail: { flex: 1, minWidth: 0 },
    tabRailAction: { paddingRight: 4, paddingLeft: 4 },
    fullRow: {
      width: '100%',
    },
    cardsRow: {
      width: '100%',
      flexDirection: 'row',
      flexWrap: 'wrap',
      maxWidth: '100%',
      minWidth: 0,
      alignItems: 'stretch',
      ...Platform.select({
        web: {
          columnGap: gapSize,
          rowGap: gapSize,
        },
        default: {},
      }),
    },
    rowSeparator: {
      height: gapSize,
    },
    skeletonWrap: {
      gap: 0,
      overflow: 'hidden',
    },
    skeletonIdentityRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      paddingHorizontal: 16,
      paddingBottom: 12,
    },
    skeletonIdentityText: {
      flex: 1,
      gap: 8,
    },
    skeletonStatsRow: {
      paddingHorizontal: 16,
      marginBottom: 16,
    },
    // Ряд действия над списком вкладки: после перевода «Очистить» в ghost
    // (#1670) блок прижат к списку и не читается отдельной CTA-полосой.
    tabActions: {
      paddingHorizontal: contentPadding,
      paddingTop: 4,
      paddingBottom: 2,
    },
    tabActionsRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    footerLoader: {
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
