import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import Chip from '@/components/ui/Chip'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { formatInteger } from '@/i18n'
import { confirmAction } from '@/utils/confirmAction'
import { buildGameOwnerKey, selectGameRecord, useGameProgressStore } from '@/stores/gameProgressStore'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'
import { useGameSessionIdentity } from './gameSessionIdentity'
import { globalFocusStyles } from '@/styles/globalFocus'
import type { GameSource } from '@/utils/gameAnalytics'
import { printHtml } from '@/utils/printHtml'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameSession } from './useGameSession'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import GameIntro from './GameIntro'
import GamesPdfButton from './GamesPdfButton'
import { countRoadBingoLines, hasRoadBingoGoal, parseRoadBingo, roadBingoMarks, restoreRoadBingoRound, startRoadBingoRound, ROAD_BINGO_WIDTH, type RoadBingoCard, type RoadBingoRound } from './roadBingo'
import { BINGO_PICTOGRAM } from './roadBingoPictograms'
import { roadBingoPrintHtml } from './roadBingoPrint'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

type BingoProps = { activity: GameActivity; source: GameSource; cards: RoadBingoCard[] }

export default function GameRoadBingoPage({ activity, source }: { activity: GameActivity; source: GameSource }) {
  const { t } = useTranslation()
  const owner = useGameProgressOwner()
  const sessionIdentity = useGameSessionIdentity()
  const transitionRevision = useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0)
  const cards = useMemo(() => parseRoadBingo(activity.payload), [activity.payload])
  if (!cards) return <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
  const scope = { owner, key: gameProgressKey(activity), edition: gameEditionKey(activity) }
  // Keep the first render (including SSR) deterministic; until auth and local
  // hydration are ready, don't allow moves that might enter the wrong account.
  return owner && !isAuthTransitionBlocked()
    ? <ConnectedBingo key={JSON.stringify([owner, sessionIdentity, transitionRevision, scope.key, scope.edition])} {...{ activity, source, cards, owner }} />
    : <BingoBoard {...{ activity, source, cards }} round={startRoadBingoRound(cards)} />
}

function ConnectedBingo({ owner, activity, source, cards }: BingoProps & { owner: string }) {
  const [round, setRound, complete] = useGameSession(
    { owner, key: gameProgressKey(activity), edition: gameEditionKey(activity) },
    stored => restoreRoadBingoRound(stored, cards),
    () => startRoadBingoRound(cards),
  )

  const { t } = useTranslation()
  const pendingReset = useRef<AbortController | null>(null)
  const mounted = useRef(false)
  const [session] = useState(() => ({
    generation: getAuthSessionGeneration(), mark: getSessionWriteMark(), transition: getAuthTransitionRevision(),
  }))
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; pendingReset.current?.abort() }
  }, [])
  const isCurrent = () => mounted.current && !isAuthTransitionBlocked()
    && buildGameOwnerKey(useAuthStore.getState()) === owner
    && getAuthSessionGeneration() === session.generation && getSessionWriteMark() === session.mark
    && getAuthTransitionRevision() === session.transition

  async function reset(id: string) {
    if (!isCurrent() || pendingReset.current || round.selectedId !== id || !roadBingoMarks(round, id).length) return
    const controller = new AbortController()
    pendingReset.current = controller
    try {
      const confirmed = await confirmAction({
        title: t('gamesStatic:bingoNewRound'),
        message: t('gamesStatic:bingoResetConfirm'),
        confirmText: t('gamesStatic:bingoNewRound'),
        signal: controller.signal,
      })
      // Confirmation may finish after card/account/edition changed. Never
      // clear another card or write through an old session's closure.
      if (!confirmed || controller.signal.aborted || pendingReset.current !== controller || !isCurrent()) return
      setRound(previous => isCurrent() && previous === round && previous.selectedId === id && roadBingoMarks(previous, id).length
        ? { ...previous, marks: { ...previous.marks, [id]: [] } } : previous)
    } catch {
      // A platform dialog may reject during native Activity teardown. Treat
      // that as cancellation: no reset is allowed without explicit confirmation.
    } finally {
      if (pendingReset.current === controller) pendingReset.current = null
    }
  }

  function toggle(id: string, index: number) {
    if (!isCurrent()) return
    const card = cards.find(entry => entry.id === id)
    if (!card) return
    let completed = false
    setRound(previous => {
      if (!isCurrent() || previous.selectedId !== id) return previous
      const updated = new Set(roadBingoMarks(previous, id))
      const wonBefore = hasRoadBingoGoal(card, updated)
      if (updated.has(index)) updated.delete(index)
      else updated.add(index)
      completed = !wonBefore && hasRoadBingoGoal(card, updated)
      return { ...previous, marks: { ...previous.marks, [id]: [...updated] } }
    })
    if (completed && isCurrent() && selectGameRecord(owner, gameProgressKey(activity))(useGameProgressStore.getState())?.status !== 'completed') complete(null)
  }

  return <BingoBoard {...{ activity, source, cards, round }}
    select={id => {
      if (!isCurrent()) return
      if (round.selectedId !== id) pendingReset.current?.abort()
      setRound(previous => !isCurrent() || previous.selectedId === id ? previous : { ...previous, selectedId: id })
    }}
    toggle={toggle} reset={reset} />
}

function BingoBoard({ activity, source, cards, round, select, toggle, reset }: BingoProps & {
  round: RoadBingoRound; select?: (id: string) => void; toggle?: (id: string, index: number) => void; reset?: (id: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [printFailed, setPrintFailed] = useState(false)
  const card = cards.find(entry => entry.id === round.selectedId) ?? cards[0]
  const marked = new Set(roadBingoMarks(round, card.id))
  const won = hasRoadBingoGoal(card, marked)
  const preschool = card.age === '3-5'
  const instructions = t(preschool ? 'gamesStatic:bingoPreschoolInstructions' : 'gamesStatic:bingoInstructions')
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
      <Body testID="road-bingo-progress" accessibilityLiveRegion="polite" aria-live="polite">
        {t('gamesStatic:bingoProgress', { marked: formatInteger(marked.size), total: formatInteger(ROAD_BINGO_WIDTH ** 2), lines: formatInteger(countRoadBingoLines(marked)) })}
      </Body>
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
      <Body aria-live="polite" variant="strong">{won ? t(preschool ? 'gamesStatic:bingoPreschoolWin' : 'gamesStatic:bingoLine') : ''}</Body>
      <View style={styles.actions}>
        <ButtonGroup fill={false}>
        <Button size="sm" variant="secondary" label={t('gamesStatic:bingoNewRound')}
          disabled={!reset || marked.size === 0} onPress={() => { void reset?.(card.id) }} />
        {Platform.OS === 'web' && (
          <Button size="sm" label={t('gamesStatic:bingoPrint')} onPress={() => {
            setPrintFailed(false)
            const address = `${SITE_CANONICAL_ORIGIN}/games/${activity.id}`
            void printHtml(roadBingoPrintHtml(card, `${safety} ${instructions}`, address, t('gamesStatic:bingoPrint')), { title: card.title })
              .then(result => setPrintFailed(result === 'unavailable'), () => setPrintFailed(true))
          }} />
        )}
        </ButtonGroup>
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
