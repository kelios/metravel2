import type { Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { GAME_KIND_LOOK, GameToneTile } from './GamesUi'
import type { GameActivityKind } from './gameActivity'

const { radii, spacing } = DESIGN_TOKENS

/**
 * Плитка занятия (#4410): обложка, если она есть, иначе тонированная плитка вида со значком.
 * Пустой серой обложки нет: у занятий без `cover_url` место берёт компактная плитка.
 */
export function GameKindTile({ kind, coverUrl = null, size = 48 }: {
  kind: GameActivityKind | 'quest'; coverUrl?: string | null; size?: number
}) {
  const colors = useThemedColors()
  if (!coverUrl) return <GameToneTile icon={GAME_KIND_LOOK[kind].icon} tone={GAME_KIND_LOOK[kind].tone} size={size} />
  return (
    <View aria-hidden style={[styles.cover, { width: size, height: size, backgroundColor: colors.backgroundSecondary }]}>
      <ImageCardMedia src={coverUrl} alt="" width={size} height={size} fit="contain" loading="lazy" />
    </View>
  )
}

/**
 * Карточка-ссылка занятия (#4410): вся карточка — одна ссылка с подписью для скринридера, без
 * отдельной кнопки «Открыть». Второе действие (PDF, «Убрать» набора) — соседний элемент, а не
 * кнопка внутри ссылки: `trailing` справа в ряд (`side`) или в правом нижнем углу поверх поля
 * карточки (`corner`, карточка каталога с подписью-переходом слева внизу).
 *
 * `card` — компактная карточка в ряд «плитка + текст» с рамкой (главная, рельс), `catalog` —
 * карточка каталога `/games` в столбец, `row` — строка без рамки внутри панели блока.
 * Наведение подсвечивает всю карточку: состояние поднято из ссылки в оболочку.
 */
export default function GameCardLink({
  href, onPress, accessibilityLabel, testID, linkTestID, nativeID, variant = 'card', trailing = null, trailingPlacement = 'side',
  style, contentStyle, children,
}: {
  href: string
  onPress?: () => void
  accessibilityLabel: string
  /** Оболочка карточки. */
  testID?: string
  /** Сама ссылка. */
  linkTestID?: string
  nativeID?: string
  variant?: 'card' | 'catalog' | 'row'
  trailing?: ReactNode
  trailingPlacement?: 'side' | 'corner'
  style?: StyleProp<ViewStyle>
  contentStyle?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const colors = useThemedColors()
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  const card = variant !== 'row'
  const corner = trailing !== null && trailingPlacement === 'corner'
  const linkStyle = variant === 'catalog' ? styles.catalogLink : card ? styles.cardLink : styles.rowLink
  const shell: StyleProp<ViewStyle> = card
    ? [styles.card, { backgroundColor: colors.surface, borderColor: hovered ? colors.primary : colors.border }]
    : [styles.row, hovered || pressed ? { backgroundColor: colors.backgroundSecondary } : null]

  return (
    <View testID={testID} nativeID={nativeID} style={[shell, pressed && card && { backgroundColor: colors.backgroundSecondary }, style]}>
      <LinkPressable
        href={href as Href}
        onPress={() => onPress?.()}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        accessibilityLabel={accessibilityLabel}
        testID={linkTestID}
        style={[linkStyle, contentStyle]}
      >
        {children}
      </LinkPressable>
      {trailing !== null && (
        <View pointerEvents="box-none" style={corner ? styles.corner : styles.side}>{trailing}</View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  cover: { borderRadius: radii.sm, overflow: 'hidden', flexShrink: 0 },
  card: { flexDirection: 'row', alignItems: 'stretch', borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: radii.md },
  cardLink: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  rowLink: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
  catalogLink: { flex: 1, minWidth: 0, gap: spacing.xs, padding: spacing.md },
  side: { justifyContent: 'center', paddingRight: spacing.xs },
  corner: { position: 'absolute', right: spacing.xs, bottom: spacing.xs },
})
