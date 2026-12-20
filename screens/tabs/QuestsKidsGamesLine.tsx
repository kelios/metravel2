import Feather from '@expo/vector-icons/Feather'
import { memo, useCallback, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGameSlotClick, trackGameSlotImpression, type GameSlotRef } from '@/utils/gameAnalytics'

const GAMES_CATALOG_PATH = '/games'

const SLOT: GameSlotRef = {
  placement: 'quest_catalog_kids',
  contextType: 'slice',
  contextId: 'kids',
  activitiesCount: 0,
  kinds: [],
}

/**
 * #4278: строка «Ещё для детей: игры в дорогу» под выдачей среза «С детьми» каталога
 * квестов. Ведёт в каталог игр; рубрика `/games/kids` появится с #4271/#4273, до неё
 * этот адрес отвечает «не найдено». Только web: раздела игр в приложениях ещё нет (#4276).
 * Живёт в чанке суженного каталога (`questCatalogNarrowedModules`), не в стартовом.
 */
function QuestsKidsGamesLine() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const impression = useTrackedImpression('quest_catalog_kids:slice:kids', useCallback(() => trackGameSlotImpression(SLOT), []))
  const label = t('gamesStatic:questsKidsLine')

  return (
    <View ref={impression.ref} onLayout={impression.onLayout} style={styles.wrap}>
      <LinkPressable
        href={GAMES_CATALOG_PATH}
        onPress={() => trackGameSlotClick(SLOT, { activityId: '', kind: 'catalog', position: 1 })}
        accessibilityLabel={label}
        testID="quests-kids-games-line"
      >
        {({ pressed }) => (
          <View style={[styles.row, pressed && styles.rowPressed]}>
            <Feather name="edit-3" size={18} color={colors.primaryDark} aria-hidden />
            <Text style={styles.label} numberOfLines={2}>{label}</Text>
            <Feather name="chevron-right" size={18} color={colors.primaryDark} aria-hidden />
          </View>
        )}
      </LinkPressable>
    </View>
  )
}

const createStyles = (colors: ThemedColors) => StyleSheet.create({
  wrap: { alignSelf: 'stretch', marginVertical: DESIGN_TOKENS.spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    borderRadius: DESIGN_TOKENS.radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundSecondary,
  },
  rowPressed: { opacity: 0.75 },
  label: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text },
})

export default memo(QuestsKidsGamesLine)
