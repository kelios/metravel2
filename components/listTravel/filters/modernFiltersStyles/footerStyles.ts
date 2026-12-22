import { Platform } from 'react-native'
import type { StylesCtx } from './tokens'

export const createFooterStyles = (ctx: StylesCtx) => {
  const { colors } = ctx

  return {
    applyButtonContainer: {
      marginTop: 4,
      paddingTop: 8,
      paddingHorizontal: 0,
      paddingBottom: 8,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      backgroundColor: colors.surface,
      ...Platform.select({
        web: {
          position: 'sticky' as any,
          bottom: 0,
          paddingBottom: `calc(8px + env(safe-area-inset-bottom))` as any,
        } as any,
      }),
    },
    applyButtonContainerInSharedWebPanel: { paddingBottom: 0 },
  } as const
}
