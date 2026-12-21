import Feather from '@expo/vector-icons/Feather'
import type { ComponentProps, ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import type { GameActivityKind } from './gameActivity'

const { radii, spacing, typography } = DESIGN_TOKENS

export type GameIconName = ComponentProps<typeof Feather>['name']
export type GameTone = 'primary' | 'brand' | 'warning' | 'accent' | 'info' | 'success'

/**
 * Свой тон и значок у каждого вида занятия (#4410): плитка вида стоит там, где у занятия нет
 * обложки, — в карточке, строке блока и шапке страницы. Один источник для всех поверхностей.
 */
export const GAME_KIND_LOOK: Record<GameActivityKind | 'quest', { icon: GameIconName; tone: GameTone }> = {
  quiz: { icon: 'help-circle', tone: 'info' },
  deck: { icon: 'layers', tone: 'brand' },
  coloring: { icon: 'edit-3', tone: 'success' },
  'route-tasks': { icon: 'map-pin', tone: 'warning' },
  bingo: { icon: 'check-square', tone: 'success' },
  hunt: { icon: 'search', tone: 'warning' },
  worksheet: { icon: 'printer', tone: 'info' },
  'mini-game': { icon: 'grid', tone: 'accent' },
  quest: { icon: 'flag', tone: 'primary' },
}

/** Вид словом: бейдж карточки, шапка страницы занятия, подпись состава блока и линия места. */
export const GAME_KIND_WORD_KEYS: Record<GameActivityKind | 'quest', string> = {
  coloring: 'gamesStatic:slotWordColoring',
  'route-tasks': 'gamesStatic:slotWordRouteTasks',
  quiz: 'gamesStatic:slotWordQuiz',
  deck: 'gamesStatic:slotWordDeck',
  bingo: 'gamesStatic:bingoKind',
  hunt: 'gamesStatic:huntKind',
  worksheet: 'gamesStatic:worksheetKind',
  'mini-game': 'gamesStatic:miniKind',
  quest: 'gamesStatic:slotWordQuest',
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1)
}

/** Насыщенный цвет тона (подложка плитки под прозрачностью) и цвет значка и подписи на ней. */
export function gameToneColors(colors: ThemedColors, tone: GameTone): { base: string; ink: string } {
  switch (tone) {
    case 'brand': return { base: colors.brand, ink: colors.brandText }
    case 'warning': return { base: colors.warning, ink: colors.warningDark }
    case 'accent': return { base: colors.accent, ink: colors.accentDark }
    case 'info': return { base: colors.info, ink: colors.infoDark }
    case 'success': return { base: colors.success, ink: colors.successDark }
    default: return { base: colors.primary, ink: colors.primaryText }
  }
}

/**
 * Тонированная плитка со значком. Подложка — цвет тона под прозрачностью: матовые «мягкие»
 * токены палитры на белой карточке почти не видны, а этот слой следует за темой.
 */
export function GameToneTile({ icon, tone, size = 40 }: { icon: GameIconName; tone: GameTone; size?: number }) {
  const colors = useThemedColors()
  const { base, ink } = gameToneColors(colors, tone)
  return (
    <View aria-hidden style={[styles.tile, { width: size, height: size, borderRadius: size >= 48 ? radii.md : radii.sm }]}>
      <View style={[StyleSheet.absoluteFill, styles.tint, { backgroundColor: base }]} />
      <Feather name={icon} size={Math.round(size * 0.45)} color={ink} />
    </View>
  )
}

/** Цветная плашка с иконкой: опознавательный знак раздела или игры. */
export function GameStamp({ icon, tone = 'primary', small = false }: { icon: GameIconName; tone?: GameTone; small?: boolean }) {
  return <GameToneTile icon={icon} tone={tone} size={small ? 36 : 40} />
}

/** Раздел каталога: иконка, заголовок и одна строка подсказки над содержимым. */
export function GamesSection({ icon, title, hint, hintId, children }: {
  icon: GameIconName; title: string; hint?: string; hintId?: string; children: ReactNode
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <GameStamp icon={icon} />
        <View style={styles.sectionText}>
          <Heading level={2} style={styles.sectionTitle}>{title}</Heading>
          {hint ? <Body variant="small" muted nativeID={hintId}>{hint}</Body> : null}
        </View>
      </View>
      {children}
    </View>
  )
}

/** Подпись-переход внизу карточки каталога: «Играть онлайн →». Вся карточка — одна ссылка. */
export function GameCardCue({ label }: { label: string }) {
  const colors = useThemedColors()
  return (
    <View style={styles.cue}>
      <Body variant="strong" color={colors.primaryText} style={styles.cueLabel}>{label}</Body>
      <Feather name="arrow-right" size={16} color={colors.primaryText} aria-hidden />
    </View>
  )
}

export const gameCardStyles = StyleSheet.create({
  /** Плитки раздела в один ряд на десктопе и в столбец на телефоне. */
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  /** Ячейка сетки: карточка растёт до общей высоты ряда. */
  cell: { flexGrow: 1, flexBasis: 280, minWidth: 0 },
  /** Содержимое карточки-ссылки каталога. */
  body: { flexGrow: 1, gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: typography.scale.h3.fontSize, lineHeight: typography.scale.h3.lineHeight },
  /** Подпись-переход прижата к низу карточки, чтобы в ряду они стояли на одной линии. */
  footer: { marginTop: 'auto', paddingTop: spacing.xs },
})

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' },
  tint: { opacity: 0.14 },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sectionText: { flex: 1, minWidth: 0 },
  sectionTitle: { fontSize: typography.scale.h2.fontSize, lineHeight: typography.scale.h2.lineHeight },
  cue: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xxs, minHeight: 32 },
  cueLabel: { fontSize: 15, lineHeight: 20 },
})
