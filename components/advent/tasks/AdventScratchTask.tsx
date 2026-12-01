import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { type GestureResponderEvent, type LayoutChangeEvent, Platform, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { ADVENT_REVEAL_FROST } from '@/constants/adventVisuals'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useAuth } from '@/context/AuthContext'
import { translate as i18nT } from '@/i18n'
import type { AdventScratchGame } from '@/types/advent'
import {
  ADVENT_SCRATCH_COLUMNS,
  ADVENT_SCRATCH_REVEAL_SHARE,
  ADVENT_SCRATCH_ROWS,
  adventFortuneIndex,
  adventScratchCells,
} from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import AdventGameShare, { type AdventGameShareContext } from './AdventGameShare'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventScratchGame
  seed: string
  xp?: number
  guest?: boolean
  onComplete: () => void
  share: AdventGameShareContext
}

const TOTAL = ADVENT_SCRATCH_COLUMNS * ADVENT_SCRATCH_ROWS

/**
 * Точка касания внутри рамки. Native даёт `locationX/Y` от вида под пальцем — поэтому
 * у всего содержимого рамки (текст, ячейки, подсказка) `pointerEvents: 'none'`, и касание всегда
 * приходит в рамку. На native `currentTarget` тоже умеет `getBoundingClientRect`, но
 * `window.scrollX` там нет — DOM-расчёт только для web: `pageX/Y` минус прокрутка и рамка.
 */
const touchPoint = (event: GestureResponderEvent): { x: number; y: number } => {
  const native = event.nativeEvent
  const target = event.currentTarget as unknown as { getBoundingClientRect?: () => { left: number; top: number } } | null
  if (Platform.OS === 'web' && target && typeof target.getBoundingClientRect === 'function' && Number.isFinite(native.pageX)) {
    const rect = target.getBoundingClientRect()
    return { x: native.pageX - window.scrollX - rect.left, y: native.pageY - window.scrollY - rect.top }
  }
  return { x: native.locationX, y: native.locationY }
}

/**
 * «Сотри иней» (#3554): под инеем — дорожное предсказание (своё у каждого аккаунта,
 * как у гадания). Иней стирается пальцем или мышью; при 60 % стёртого карточка
 * открывается целиком. Для скринридера и клавиатуры — кнопка «Стереть иней».
 */
function AdventScratchTask({ game, seed, xp, guest = false, onComplete, share }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const { userId } = useAuth((auth) => ({ userId: auth.userId }))
  const fortune = game.items[adventFortuneIndex(`${userId ?? 'guest'}:${seed}`, game.items.length)] ?? ''
  const [cleared, setCleared] = useState<ReadonlySet<number>>(() => new Set())
  // Несколько `responderMove` между рендерами: без ref второе событие стирало бы от устаревшего набора.
  const clearedRef = useRef<ReadonlySet<number>>(cleared)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const completed = useRef(false)
  const revealed = cleared.size >= TOTAL * ADVENT_SCRATCH_REVEAL_SHARE

  const reveal = useCallback(() => {
    clearedRef.current = new Set(Array.from({ length: TOTAL }, (_, index) => index))
    setCleared(clearedRef.current)
    if (completed.current) return
    completed.current = true
    onComplete()
  }, [onComplete])

  const scrape = useCallback(
    (event: GestureResponderEvent) => {
      const current = clearedRef.current
      if (current.size >= TOTAL * ADVENT_SCRATCH_REVEAL_SHARE) return
      const { x, y } = touchPoint(event)
      const cells = adventScratchCells(x, y, size.width, size.height)
      if (cells.length === 0 || cells.every((cell) => current.has(cell))) return
      const next = new Set(current)
      cells.forEach((cell) => next.add(cell))
      clearedRef.current = next
      setCleared(next)
      if (next.size >= TOTAL * ADVENT_SCRATCH_REVEAL_SHARE && !completed.current) {
        completed.current = true
        onComplete()
      }
    },
    [onComplete, size.height, size.width],
  )

  return (
    <View style={styles.wrap} testID="advent-scratch">
      {revealed ? null : <Text style={styles.lead}>{i18nT('adventStatic:game.scratch.lead')}</Text>}
      <View
        onLayout={(event: LayoutChangeEvent) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
        onStartShouldSetResponder={() => !revealed}
        onMoveShouldSetResponder={() => !revealed}
        onResponderGrant={scrape}
        onResponderMove={scrape}
        // Палец на инее — жест стирания: прокрутка листа его не перехватывает; лист листают за рамкой.
        onResponderTerminationRequest={() => false}
        accessible={false}
        style={[local.frame, { borderColor: paper.gold, backgroundColor: paper.tag }]}
        testID="advent-scratch-frame"
      >
        {/* Под инеем текст скрыт и от скринридера (web — `aria-hidden`), и от касаний: точку считаем от рамки. */}
        <View
          style={local.passThrough}
          accessibilityElementsHidden={!revealed}
          importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
          aria-hidden={!revealed}
        >
          <Text style={[styles.softText, local.fortune]} testID="advent-scratch-fortune">
            {fortune}
          </Text>
        </View>
        {revealed
          ? null
          : Array.from({ length: TOTAL }, (_, cell) => {
              if (cleared.has(cell)) return null
              const row = Math.floor(cell / ADVENT_SCRATCH_COLUMNS)
              const column = cell % ADVENT_SCRATCH_COLUMNS
              return (
                <View
                  key={cell}
                  testID={`advent-scratch-cell-${cell}`}
                  style={[
                    local.cell,
                    {
                      left: `${(column * 100) / ADVENT_SCRATCH_COLUMNS}%`,
                      top: `${(row * 100) / ADVENT_SCRATCH_ROWS}%`,
                      width: `${100 / ADVENT_SCRATCH_COLUMNS + 0.5}%`,
                      height: `${100 / ADVENT_SCRATCH_ROWS + 0.5}%`,
                    },
                  ]}
                />
              )
            })}
        {revealed || cleared.size > 0 ? null : (
          <View style={local.hint}>
            <Feather name="wind" size={22} color={ADVENT_REVEAL_FROST.icon} />
          </View>
        )}
      </View>
      {revealed ? (
        <>
          <AdventCelebration
            testID="advent-scratch-celebration"
            text={guest ? i18nT('adventStatic:game.scratch.doneGuest') : i18nT('adventStatic:game.scratch.done')}
            xp={xp}
          />
          <AdventGameShare
            {...share}
            kind="fortune"
            title={fortune}
            subtitle={i18nT('adventStatic:game.scratch.shareSubtitle')}
            shareLabel={i18nT('adventStatic:game.fortune.share')}
            shareText={i18nT('adventStatic:game.scratch.shareText')}
            filename={`metravel-mesyac-${share.year}.png`}
            testIDPrefix="advent-scratch"
          />
        </>
      ) : (
        <Button
          labelNumberOfLines={2}
          style={styles.button}
          label={i18nT('adventStatic:game.scratch.all')}
          variant="ghost"
          size="sm"
          onPress={reveal}
          testID="advent-scratch-all"
        />
      )}
    </View>
  )
}

const local = StyleSheet.create({
  frame: {
    minHeight: 150,
    justifyContent: 'center',
    padding: DESIGN_TOKENS.spacing.md,
    borderRadius: DESIGN_TOKENS.radii.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  passThrough: { pointerEvents: 'none' },
  fortune: { fontSize: 16, lineHeight: 23, textAlign: 'center', fontWeight: '600' },
  cell: { position: 'absolute', backgroundColor: ADVENT_REVEAL_FROST.tile, pointerEvents: 'none' },
  hint: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
})

export default memo(AdventScratchTask)
