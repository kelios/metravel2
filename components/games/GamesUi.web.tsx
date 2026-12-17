import Feather from '@expo/vector-icons/Feather'
import type { ComponentProps, ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'

const { radii, spacing, typography } = DESIGN_TOKENS

export type GameIconName = ComponentProps<typeof Feather>['name']
type StampTone = 'primary' | 'warning' | 'accent' | 'info' | 'success'

/** Цветная плашка с иконкой: опознавательный знак раздела или игры. */
export function GameStamp({ icon, tone = 'primary', small = false }: { icon: GameIconName; tone?: StampTone; small?: boolean }) {
  const colors = useThemedColors()
  const palette: Record<StampTone, [string, string]> = {
    primary: [colors.primarySoft, colors.primaryDark],
    warning: [colors.warningSoft, colors.warningDark],
    accent: [colors.accentSoft, colors.accentDark],
    info: [colors.infoSoft, colors.infoDark],
    success: [colors.successSoft, colors.successDark],
  }
  const [background, foreground] = palette[tone]

  return (
    <View aria-hidden style={[styles.stamp, small && styles.stampSmall, { backgroundColor: background }]}>
      <Feather name={icon} size={small ? 18 : 22} color={foreground} />
    </View>
  )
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

export const gameCardStyles = StyleSheet.create({
  /** Плитки раздела в один ряд на десктопе и в столбец на телефоне. */
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: {
    flexGrow: 1,
    flexBasis: 280,
    minWidth: 0,
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: radii.lg,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: typography.scale.h3.fontSize, lineHeight: typography.scale.h3.lineHeight },
  /** Кнопки прижаты к низу карточки, чтобы в ряду они стояли на одной линии. */
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: 'auto' },
})

const styles = StyleSheet.create({
  stamp: { width: 40, height: 40, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  stampSmall: { width: 36, height: 36, borderRadius: radii.sm },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sectionText: { flex: 1, minWidth: 0 },
  sectionTitle: { fontSize: typography.scale.h2.fontSize, lineHeight: typography.scale.h2.lineHeight },
})
