import type { Href } from 'expo-router'
import { useId, useState, type ReactNode } from 'react'
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { GAME_KIND_LOOK, GameToneTile } from './GamesUi'
import type { GameActivityKind } from './gameActivity'
import type { GameCoverMedia } from './gameCoverMedia'

const { radii, spacing } = DESIGN_TOKENS

/**
 * Плитка занятия (#4410): обложка, если она есть, иначе тонированная плитка вида со значком.
 * Локальные миниатюры первого выпуска имеют пропорции 3:2.
 */
export function GameKindTile({ kind, cover, size = 48 }: {
  kind: GameActivityKind | 'quest'; cover?: GameCoverMedia; size?: number
}) {
  const colors = useThemedColors()
  if (!cover?.src && cover?.source == null) return <GameToneTile icon={GAME_KIND_LOOK[kind].icon} tone={GAME_KIND_LOOK[kind].tone} size={size} />
  const width = cover.source != null ? size * 1.5 : size
  return (
    <View aria-hidden style={[styles.cover, { width, height: size, backgroundColor: colors.backgroundSecondary }]}>
      <ImageCardMedia src={cover.src} source={cover.source} alt="" width={width} height={size} fit="contain" loading="lazy" />
    </View>
  )
}

/**
 * Описание карточки для вспомогательных технологий: `ids` — видимые строки внутри ссылки (web,
 * `aria-describedby`), `text` — те же строки текстом (native, `accessibilityHint`).
 */
export type GameCardDescription = { ids: readonly string[]; text: string }

/**
 * Связь видимых строк карточки с её ссылкой (#4410, ревью): короткое имя ссылки
 * («Открыть: …») подменяет для скринридера всё содержимое, поэтому вид, условия и описание
 * объявляются описанием. `parts` — строки в порядке показа; пустая строка не попадает ни в
 * описание, ни в разметку. `idOf(i)` — `nativeID` для строки `i` (на web это `id`).
 */
export function useGameCardDescription(parts: readonly (string | null | undefined)[]): {
  description: GameCardDescription | null; idOf: (index: number) => string | undefined
} {
  const base = useId()
  const idOf = (index: number) => (parts[index] ? `${base}-d${index}` : undefined)
  const shown = parts.map((part, index) => [part, idOf(index)] as const).filter(([part]) => !!part)
  return {
    description: shown.length > 0
      ? { ids: shown.map(([, id]) => id as string), text: shown.map(([part]) => part).join('. ') }
      : null,
    idOf,
  }
}

/** Пропсы ссылки под описание: web — `aria-describedby`, native — `accessibilityHint`. */
function describedByProps(description: GameCardDescription | null | undefined): object | null {
  if (!description || description.ids.length === 0) return null
  return Platform.OS === 'web'
    ? { 'aria-describedby': description.ids.join(' ') }
    : { accessibilityHint: description.text }
}

/**
 * Карточка-ссылка занятия (#4410): вся карточка — одна ссылка с коротким именем для
 * скринридера и описанием из её видимых строк (`description`), без
 * отдельной кнопки «Открыть». Второе действие (PDF, «Убрать» набора) — соседний элемент, а не
 * кнопка внутри ссылки: `trailing` справа в ряд (`side`) или в правом нижнем углу поверх поля
 * карточки (`corner`, карточка каталога с подписью-переходом слева внизу).
 *
 * `card` — компактная карточка в ряд «плитка + текст» с рамкой (главная, рельс), `catalog` —
 * карточка каталога `/games` в столбец, `row` — строка без рамки внутри панели блока.
 * Наведение подсвечивает всю карточку: состояние поднято из ссылки в оболочку.
 */
export default function GameCardLink({
  href, documentLink, onPress, accessibilityLabel, description = null, testID, linkTestID, nativeID, variant = 'card', trailing = null,
  trailingPlacement = 'side', style, contentStyle, children,
}: {
  href: string
  documentLink?: boolean
  onPress?: () => void
  /** Короткое имя ссылки: действие и название. */
  accessibilityLabel: string
  /** Остальные видимые строки карточки — из `useGameCardDescription`. */
  description?: GameCardDescription | null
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
        documentLink={documentLink}
        onPress={() => onPress?.()}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        accessibilityLabel={accessibilityLabel}
        {...describedByProps(description)}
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
  cardLink: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  rowLink: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
  catalogLink: { flex: 1, minWidth: 0, gap: spacing.xs, padding: spacing.md },
  side: { justifyContent: 'center', paddingRight: spacing.xs },
  corner: { position: 'absolute', right: spacing.xs, bottom: spacing.xs },
})
