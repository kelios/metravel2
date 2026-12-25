import { StyleSheet } from 'react-native'

import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import GameCardLink, { GameKindTile, useGameCardDescription } from '../GameCardLink'
import { GAME_KIND_LOOK, gameToneColors } from '../GamesUi'
import type { GameActivity } from '../gameActivity'
import { gameCoverMedia } from '../gameCoverMedia'
import { gameActivityTitle } from '../gameActivityText'
import {
  capitalize, SLOT_WORD_KEYS, SlotActivityText, slotActivityHref, slotActivityNote, slotHasPdf, slotOpenLabel,
  SlotPdf,
} from './ActivitySlotRow'
import type { SlotEntrySource } from './slotPlacement'

/** Ширина карточки рельса города квестов. */
export const SLOT_CARD_WIDTH = 272
/** Плитка вида в карточке. */
const CARD_TILE = 56

/**
 * Карточка занятия (#4410, макет `docs/design/games-in-trip.md` → 1.1 и 1.3): компактная
 * карточка в ряд — плитка вида (или обложка), вид словом в цвете вида, название до двух строк и
 * строка условий. Вся карточка — ссылка на страницу занятия; у раскраски справа пилюля «PDF»,
 * у остальных — шеврон. Одна на рельс города квестов (#4278) и секцию главной (#4283).
 * `fluid` — карточка во всю колонку сетки (главная), иначе фиксированная ширина рельса.
 */
export default function ActivitySlotCard({ activity, entry, onClick, fluid = false, titleLevel = 4, testID, presentation }: {
  activity: GameActivity
  entry: SlotEntrySource
  onClick: () => void
  fluid?: boolean
  /** Уровень заголовка карточки: на 1 ниже заголовка секции. */
  titleLevel?: 3 | 4
  testID?: string
  /** Home-only verified coloring metadata; other slot presentation stays unchanged. */
  presentation?: { title: { text: string; lang: string | undefined }; note: string; pdfContext: string }
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const own = presentation?.title ?? gameActivityTitle(activity)
  const cover = gameCoverMedia(activity)
  const note = [presentation?.note, capitalize(slotActivityNote(activity, t, cover.generated, false))].filter(Boolean).join(' · ')
  const hasPdf = slotHasPdf(activity)
  const kindWord = capitalize(t(SLOT_WORD_KEYS[activity.kind]))
  // Имя ссылки — «Открыть: …»; вид и условия объявляются её описанием.
  const { description, idOf } = useGameCardDescription([kindWord, note])

  return (
    <GameCardLink
      href={slotActivityHref(activity, entry)}
      accessibilityLabel={slotOpenLabel(own.text, t)}
      description={description}
      onPress={onClick}
      testID={testID ?? `activity-slot-card-${activity.id}`}
      style={fluid ? styles.fluid : styles.fixed}
      trailing={hasPdf ? <SlotPdf activity={activity} title={own.text} entry={entry} onClick={onClick} accessibilityContext={presentation?.pdfContext} /> : null}
    >
      <GameKindTile kind={activity.kind} cover={cover} size={CARD_TILE} />
      <SlotActivityText
        eyebrow={kindWord}
        eyebrowId={idOf(0)}
        noteId={idOf(1)}
        eyebrowColor={gameToneColors(colors, GAME_KIND_LOOK[activity.kind].tone).ink}
        title={own.text}
        titleLang={own.lang}
        note={note}
        level={titleLevel}
        chevron={!hasPdf}
      />
    </GameCardLink>
  )
}

const styles = StyleSheet.create({
  fixed: { width: SLOT_CARD_WIDTH, flexShrink: 0 },
  fluid: { minWidth: 0 },
})
