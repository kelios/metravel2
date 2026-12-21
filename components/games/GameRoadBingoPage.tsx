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
import { useGameProgressStore } from '@/stores/gameProgressStore'
import { useGameProgressOwner } from './useGameProgressOwner'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import GameIntro from './GameIntro'
import GamesPdfButton from './GamesPdfButton'
import { hasRoadBingoLine, parseRoadBingo, ROAD_BINGO_WIDTH } from './roadBingo'
import { BINGO_PICTOGRAM } from './roadBingoPictograms'
import { roadBingoPrintHtml } from './roadBingoPrint'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

export default function GameRoadBingoPage({ activity, source }: { activity: GameActivity; source: GameSource }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const owner = useGameProgressOwner()
  const cards = useMemo(() => parseRoadBingo(activity.payload), [activity.payload])
  const [selectedId, setSelectedId] = useState<string>()
  const [marks, setMarks] = useState<Record<string, ReadonlySet<number>>>({})
  const [printFailed, setPrintFailed] = useState(false)
  const card = cards?.find(entry => entry.id === selectedId) ?? cards?.[0]
  if (!card || !cards) return <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
  const marked = marks[card.id] ?? new Set<number>()
  const won = hasRoadBingoLine(marked)
  const instructions = t('gamesStatic:bingoInstructions')
  const safety = t('gamesStatic:bingoSafety')

  function toggle(id: string, index: number) {
    const updated = new Set(marks[id])
    if (updated.has(index)) updated.delete(index)
    else updated.add(index)
    setMarks({ ...marks, [id]: updated })
    if (owner && !won && hasRoadBingoLine(updated)) {
      useGameProgressStore.getState().completeGame(owner, gameProgressKey(activity), gameEditionKey(activity), null, new Date().toISOString())
    }
  }

  return (
    <View style={styles.stack}>
      <GameIntro activity={activity}>
        <Body variant="strong">{safety}</Body>
        <Body>{instructions}</Body>
      </GameIntro>
      <View style={styles.actions}>
        {cards.map(entry => (
          <Chip key={entry.id} label={entry.title} selected={entry.id === card.id}
            webPressableProps={{ 'aria-pressed': entry.id === card.id }} onPress={() => setSelectedId(entry.id)} />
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
                  accessibilityState={{ selected }} aria-pressed={selected} onPress={() => toggle(card.id, index)}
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
