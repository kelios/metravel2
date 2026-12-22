import { useMemo, useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { globalFocusStyles } from '@/styles/globalFocus'
import type { GameSource } from '@/utils/gameAnalytics'
import { printHtml } from '@/utils/printHtml'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameSession } from './useGameSession'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import GameIntro from './GameIntro'
import GamesPdfButton from './GamesPdfButton'
import { hasRoadBingoLine, parseRoadBingo, roadBingoMarks, restoreRoadBingoRound, startRoadBingoRound, ROAD_BINGO_WIDTH, type RoadBingoCard, type RoadBingoRound } from './roadBingo'
import { BINGO_PICTOGRAM } from './roadBingoPictograms'
import { roadBingoPrintHtml } from './roadBingoPrint'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

type BingoProps = { activity: GameActivity; source: GameSource; cards: RoadBingoCard[] }

export default function GameRoadBingoPage({ activity, source }: { activity: GameActivity; source: GameSource }) {
  const { t } = useTranslation()
  const owner = useGameProgressOwner()
  const cards = useMemo(() => parseRoadBingo(activity.payload), [activity.payload])
  if (!cards) return <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
  const scope = { owner, key: gameProgressKey(activity), edition: gameEditionKey(activity) }
  // Keep the first render (including SSR) deterministic; until auth and local
  // hydration are ready, don't allow moves that might enter the wrong account.
  return owner
    ? <ConnectedBingo key={JSON.stringify([owner, scope.key, scope.edition])} {...{ activity, source, cards, owner }} />
    : <BingoBoard {...{ activity, source, cards }} round={startRoadBingoRound(cards)} />
}

function ConnectedBingo({ owner, activity, source, cards }: BingoProps & { owner: string }) {
  const [round, setRound, complete] = useGameSession(
    { owner, key: gameProgressKey(activity), edition: gameEditionKey(activity) },
    stored => restoreRoadBingoRound(stored, cards),
    () => startRoadBingoRound(cards),
  )

  function toggle(id: string, index: number) {
    let completed = false
    setRound(previous => {
      const updated = new Set(roadBingoMarks(previous, id))
      const wonBefore = hasRoadBingoLine(updated)
      if (updated.has(index)) updated.delete(index)
      else updated.add(index)
      completed = !wonBefore && hasRoadBingoLine(updated)
      return { ...previous, marks: { ...previous.marks, [id]: [...updated] } }
    })
    if (completed) complete(null)
  }

  return <BingoBoard {...{ activity, source, cards, round }}
    select={id => setRound(previous => previous.selectedId === id ? previous : { ...previous, selectedId: id })}
    toggle={toggle} />
}

function BingoBoard({ activity, source, cards, round, select, toggle }: BingoProps & {
  round: RoadBingoRound; select?: (id: string) => void; toggle?: (id: string, index: number) => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [printFailed, setPrintFailed] = useState(false)
  const card = cards.find(entry => entry.id === round.selectedId) ?? cards[0]
  const marked = new Set(roadBingoMarks(round, card.id))
  const won = hasRoadBingoLine(marked)
  const instructions = t('gamesStatic:bingoInstructions')
  const safety = t('gamesStatic:bingoSafety')

  return (
    <View style={styles.stack}>
      <GameIntro activity={activity}>
        <Body variant="strong">{safety}</Body>
        <Body>{instructions}</Body>
      </GameIntro>
      <View style={styles.actions}>
        {cards.map(entry => (
          <Chip key={entry.id} label={entry.title} selected={entry.id === card.id}
            webPressableProps={{ 'aria-pressed': entry.id === card.id }} disabled={!select} onPress={() => select?.(entry.id)} />
        ))}
      </View>
      <View style={styles.board} testID="road-bingo-grid">
        {Array.from({ length: ROAD_BINGO_WIDTH }, (_, row) => (
          <View key={row} style={styles.row}>
            {card.cells.slice(row * ROAD_BINGO_WIDTH, (row + 1) * ROAD_BINGO_WIDTH).map((cell, column) => {
              const index = row * ROAD_BINGO_WIDTH + column
              const selected = marked.has(index)
              return (
                <Pressable key={index} accessibilityLabel={cell.text} accessibilityRole="button"
                  accessibilityState={{ selected, disabled: !toggle }} disabled={!toggle} aria-pressed={selected} onPress={() => toggle?.(card.id, index)}
                  style={[styles.cell, globalFocusStyles.focusable, { borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primarySoft : colors.surface }]}>
                  {card.age === '3-5' && (
                    <Svg width={28} height={28} viewBox="0 0 24 24" testID="road-bingo-pictogram" aria-hidden>
                      <Path d={BINGO_PICTOGRAM[cell.symbol]} fill="none" stroke={colors.text} strokeWidth={1.6}
                        strokeLinecap="round" strokeLinejoin="round" />
                    </Svg>
                  )}
                  <Body lang={activity.contentLocale} variant="small" style={[styles.label, selected && styles.crossed]}>{cell.text}</Body>
                </Pressable>
              )
            })}
          </View>
        ))}
      </View>
      <Body aria-live="polite" variant="strong">{won ? t('gamesStatic:bingoLine') : ''}</Body>
      <View style={styles.actions}>
        {Platform.OS === 'web' && (
          <Button size="sm" label={t('gamesStatic:bingoPrint')} onPress={() => {
            setPrintFailed(false)
            const address = `${SITE_CANONICAL_ORIGIN}/games/${activity.id}`
            void printHtml(roadBingoPrintHtml(card, `${safety} ${instructions}`, address, t('gamesStatic:bingoPrint')), { title: card.title })
              .then(result => setPrintFailed(result === 'unavailable'), () => setPrintFailed(true))
          }} />
        )}
        {activity.printUrl && (
          <GamesPdfButton url={activity.printUrl} label={t('gamesStatic:pdfShort')}
            analytics={{ activityId: activity.id, source, kind: 'bingo', asset: 'sheet' }} />
        )}
      </View>
      {printFailed && <Body accessibilityRole="alert">{t('gamesStatic:pdfError')}</Body>}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  board: { gap: spacing.xs, maxWidth: 620, width: '100%' },
  row: { flexDirection: 'row', gap: spacing.xs },
  cell: {
    flex: 1, minWidth: 0, minHeight: touchTarget.minHeight + spacing.md,
    borderRadius: radii.md, borderWidth: 2, padding: spacing.xs, alignItems: 'center', justifyContent: 'center',
  },
  label: { textAlign: 'center' },
  crossed: { textDecorationLine: 'line-through' },
})
