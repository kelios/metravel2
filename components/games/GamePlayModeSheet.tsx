import Feather from '@expo/vector-icons/Feather'
import { useState } from 'react'
import { StyleSheet, View, useWindowDimensions } from 'react-native'

import BottomSheet from '@/components/ui/BottomSheet'
import Button from '@/components/ui/Button'
import IconButton from '@/components/ui/IconButton'
import RadioPressable from '@/components/ui/RadioPressable'
import SafetyNotice from '@/components/ui/SafetyNotice'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import {
  clampPlayers, GAME_PLAY_MODES, GAME_PLAYER_ICONS, type GamePlayMode, type GamePlaySettings,
} from './gamePlayMode'

const { radii, spacing } = DESIGN_TOKENS
/** Переключатель режима и счётчик игроков — строка 48 px (`games-round.md` → 8, #4410). */
const ROW_HEIGHT = 48
/** На десктопе лист — центральное окно (`games-round.md` → 7). */
const DESKTOP_MIN_WIDTH = 768

const MODE_LABELS: Record<GamePlayMode, string> = {
  together: 'gamesStatic:modeTogether',
  pass: 'gamesStatic:modePass',
  aloud: 'gamesStatic:modeAloud',
}

/** Лист «Как играем»: режим и число игроков; «Начать» применяет выбор. */
export function GamePlayModeSheet({ visible, value, onClose, onApply }: {
  visible: boolean; value: GamePlaySettings; onClose: () => void; onApply: (next: GamePlaySettings) => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const [draft, setDraft] = useState(value)
  const several = draft.mode !== 'together'
  const setPlayers = (players: number) => setDraft(current => ({ ...current, players: clampPlayers(players) }))

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t('gamesStatic:howWePlay')}
      placement={width >= DESKTOP_MIN_WIDTH ? 'center' : 'bottom'}
      footer={<Button label={t('gamesStatic:startRound')} onPress={() => onApply(draft)} />}
    >
      <View accessibilityRole="radiogroup" style={styles.group}>
        {GAME_PLAY_MODES.map(mode => {
          const checked = draft.mode === mode
          return (
            <RadioPressable
              key={mode}
              accessibilityState={{ checked }}
              onSelect={() => setDraft(current => ({ ...current, mode }))}
              style={[styles.option, { borderColor: checked ? colors.primary : colors.border }]}
            >
              <Feather name={checked ? 'check-circle' : 'circle'} size={20} color={checked ? colors.primaryDark : colors.textMuted} aria-hidden />
              <Body variant="strong" style={styles.optionLabel}>{t(MODE_LABELS[mode])}</Body>
            </RadioPressable>
          )
        })}
      </View>
      {several && (
        <View style={styles.counter}>
          <Body variant="strong" style={styles.optionLabel}>{t('gamesStatic:playersCount')}</Body>
          <IconButton icon={<Feather name="minus" size={20} color={colors.text} />} label={t('gamesStatic:playersFewer')}
            showTooltip={false} onPress={() => setPlayers(draft.players - 1)} />
          <Body variant="large" aria-live="polite">{formatInteger(draft.players)}</Body>
          <IconButton icon={<Feather name="plus" size={20} color={colors.text} />} label={t('gamesStatic:playersMore')}
            showTooltip={false} onPress={() => setPlayers(draft.players + 1)} />
        </View>
      )}
      {several && (
        <View style={styles.players}>
          {Array.from({ length: draft.players }, (_, player) => <GamePlayerBadge key={player} player={player} />)}
        </View>
      )}
    </BottomSheet>
  )
}

/** Игрок: номер и фигура, а не только цвет. */
export function GamePlayerBadge({ player }: { player: number }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  return (
    <View style={styles.badge}>
      <Feather name={GAME_PLAYER_ICONS[player] ?? 'circle'} size={16} color={colors.primaryDark} aria-hidden />
      <Body variant="small">{t('gamesStatic:playerName', { number: formatInteger(player + 1) })}</Body>
    </View>
  )
}

/** Заставка «Передаём телефон»: ответ предыдущего игрока скрыт, пока следующий не нажмёт «Я готов». */
export function GamePassPhoneSplash({ player, onReady }: { player: number; onReady: () => void }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  return (
    <View style={[styles.splash, { backgroundColor: colors.primarySoft }]} testID="game-pass-phone">
      <Feather name="smartphone" size={36} color={colors.primaryDark} aria-hidden />
      <Heading level={2} align="center" style={styles.splashTitle}>
        {t('gamesStatic:passTo', { number: formatInteger(player + 1) })}
      </Heading>
      <Button label={t('gamesStatic:ready')} onPress={onReady} style={styles.splashAction} />
    </View>
  )
}

/** «Водитель не смотрит на экран»: один раз за раунд, закрывается кнопкой «Понятно». */
export function GameDriverNotice({ onConfirm, passengerOnly = false }: { onConfirm: () => void; passengerOnly?: boolean }) {
  const { t } = useTranslation()
  return (
    <View style={styles.group} testID="game-driver-notice">
      <SafetyNotice text={t(passengerOnly ? 'gamesStatic:safetyPassengerOnly' : 'gamesStatic:safetyDriver')} dismissible={false} testID="game-driver-safety" />
      <Button label={t('gamesStatic:safetyOk')} onPress={onConfirm} style={styles.inline} />
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  inline: { alignSelf: 'flex-start', minWidth: 160 },
  splashAction: { minWidth: 160 },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: ROW_HEIGHT,
    paddingHorizontal: spacing.md, borderWidth: 1, borderRadius: radii.md,
  },
  optionLabel: { flex: 1, minWidth: 0 },
  counter: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: ROW_HEIGHT, marginTop: spacing.sm },
  players: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  splash: { alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radii.lg },
  splashTitle: { fontSize: 28, lineHeight: 34 },
})
