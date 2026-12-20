import Feather from '@expo/vector-icons/Feather'
import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import ActionListSheet, { type ActionListSheetItem } from '@/components/ui/ActionListSheet'
import IconButton from '@/components/ui/IconButton'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import GamePageHeading from './GamePageHeading'

const { radii, spacing } = DESIGN_TOKENS

/** Высота строки экрана и прогресса вместе — 84 px, 10 % от 844 px (`games-round.md` → 1.2). */
const BAR_HEIGHT = 56
const PROGRESS_HEIGHT = 28

/**
 * Каркас раунда (#4272): строка экрана «✕ · название · ⋯», прогресс и тело. «✕» уходит к
 * описанию занятия без подтверждения — прогресс уже на устройстве. Пункты меню задаёт раунд;
 * «Начать заново» он ставит последним.
 */
export default function GameRoundFrame({ title, titleLang, progress, progressLabel, onExit, menu, children }: {
  title: string
  titleLang?: string
  /** 0…1; `null` — у этого раунда шкалы нет. */
  progress: number | null
  progressLabel: string
  onExit: () => void
  menu: ActionListSheetItem[]
  children: ReactNode
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [menuOpen, setMenuOpen] = useState(false)
  const close = () => setMenuOpen(false)

  return (
    <View style={styles.frame} testID="game-round">
      <View style={styles.bar}>
        <IconButton
          icon={<Feather name="x" size={24} color={colors.text} />}
          label={t('gamesStatic:back')}
          showTooltip={false}
          onPress={onExit}
          testID="game-round-exit"
        />
        <GamePageHeading lang={titleLang} numberOfLines={1} style={styles.title}>{title}</GamePageHeading>
        <IconButton
          icon={<Feather name="more-horizontal" size={24} color={colors.text} />}
          label={t('gamesStatic:roundMenu')}
          showTooltip={false}
          onPress={() => setMenuOpen(true)}
          testID="game-round-menu"
        />
      </View>
      <View style={styles.progress}>
        {progress !== null && (
          <View aria-hidden style={[styles.track, { backgroundColor: colors.primarySoft }]}>
            <View style={[styles.fill, { width: `${Math.min(1, Math.max(0, progress)) * 100}%`, backgroundColor: colors.primaryDark }]} />
          </View>
        )}
        <Body variant="small" color={colors.primaryText}>{progressLabel}</Body>
      </View>
      {children}
      <ActionListSheet
        visible={menuOpen}
        onClose={close}
        title={t('gamesStatic:roundMenu')}
        actions={menu}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { gap: spacing.md },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: BAR_HEIGHT },
  title: { flex: 1, minWidth: 0, fontSize: 18, lineHeight: 24 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: PROGRESS_HEIGHT },
  track: { flex: 1, height: 6, borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radii.pill },
})
