import { createContext, useCallback, useContext, useMemo, useRef, useState, type Dispatch, type SetStateAction, type ComponentType, type ReactNode } from 'react'
import { StyleSheet, Text } from 'react-native'

import Button from '@/components/ui/Button'
import { translate } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import type { TranslationParams } from '@/i18n/resources'
import type { GameKey, GameNamespace } from './gameText'
import { createGameStyles, type GamePaper } from './gameStyles'
import type { KitGame, MemoryPair } from './types'

export type GameText = (key: GameKey, params?: TranslationParams) => string

export type GameResultProps = {
  text: string
  testID: string
  fortune?: string
}

export type GameTurn = {
  locked: boolean
  host: boolean
  onAnswer: (correct: boolean) => void
  onNext: () => void
  onMemoryOpen?:()=>void
}

export type GameSnapshotFields = Record<string, unknown>
export type GameSnapshot = {
  fields: GameSnapshotFields
  update: (key: string, change: (previous: unknown) => unknown) => void
}

type Options = {
  paper: GamePaper
  cover: { tile: string; edge: string; icon: string }
  namespace: GameNamespace
  prefix?: string
  turn?: GameTurn
  snapshot?: GameSnapshot
  memoryVisualPairs?: boolean
  memoryLayout?: readonly number[]
  memoryCardLabel?: (card: {position:number;matched:boolean;faceUp:boolean;isPhoto:boolean;pair:MemoryPair}) => string
  Medal: ComponentType<{ title: string; caption: string }>
  renderResult: (result: GameResultProps) => ReactNode
}

type GameContext = Omit<Options, 'namespace' | 'prefix'> & {
  prefix: string
  styles: ReturnType<typeof createGameStyles>
  t: GameText
}

const Context = createContext<GameContext | null>(null)

export function GameProvider({ children, namespace, prefix = 'game', paper, cover, Medal, renderResult, turn, snapshot, memoryCardLabel, memoryVisualPairs, memoryLayout }: Options & { children: ReactNode }) {
  const styles = useMemo(() => createGameStyles(paper), [paper])
  const value = useMemo<GameContext>(() => ({
    paper, cover, styles, prefix, Medal, renderResult, turn, snapshot, memoryCardLabel, memoryVisualPairs, memoryLayout,
    t: (key, params) => translate(namespace[key], params),
  }), [paper, cover, styles, prefix, Medal, renderResult, namespace, turn, snapshot, memoryCardLabel, memoryVisualPairs, memoryLayout])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useGameKit() {
  const context = useContext(Context)
  if (!context) throw new Error('GameProvider is required')
  return context
}

/** Optional mini-game-only state bridge; Advent keeps its existing local state. */
export function useKitField<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const { snapshot } = useGameKit()
  const [local, setLocal] = useState(initial)
  const update=snapshot?.update
  const value = snapshot && Object.prototype.hasOwnProperty.call(snapshot.fields, key)
    ? snapshot.fields[key] as T : local
  const set = useCallback((action: SetStateAction<T>) => {
    if (!update) { setLocal(action); return }
    update(key, previous => {
      const current = previous === undefined ? local : previous as T
      return typeof action === 'function' ? (action as (previous: T) => T)(current) : action
    })
  }, [update, key, local])
  return [value, set]
}

export function useKitNumberSet(key: string, initial: number[]): [ReadonlySet<number>, Dispatch<SetStateAction<ReadonlySet<number>>>] {
  const [items, setItems] = useKitField(key, initial)
  const value = useMemo(() => new Set(items), [items])
  return [value, useCallback((action:SetStateAction<ReadonlySet<number>>) => setItems(previous => [...(
    typeof action === 'function' ? action(new Set(previous)) : action
  )]), [setItems])]
}

/** Номер хода растёт с каждой попыткой. Двойное нажатие до перерисовки засчитываем один раз. */
export function useGameTurn(attempt: number, alreadyAnswered = false) {
  const { turn } = useGameKit()
  const answered = useRef(-1)
  const advanced = useRef(-1)
  if (alreadyAnswered) answered.current = Math.max(answered.current, attempt)
  const answer = useCallback((correct: boolean) => {
    if (!turn) return true
    if (turn.locked || answered.current >= attempt) return false
    answered.current = attempt
    turn.onAnswer(correct)
    return true
  }, [attempt, turn])
  const advance = useCallback(() => {
    if (!turn) return true
    if (turn.locked || advanced.current >= attempt || answered.current !== attempt) return false
    advanced.current = attempt
    turn.onNext()
    return true
  }, [attempt, turn])
  return { locked: turn?.locked ?? false, host: turn?.host ?? false, answer, advance }
}

const local = StyleSheet.create({ prompt: { fontSize: 32, lineHeight: 40, fontWeight: '600' } })

export function HostPrompt({ children }: { children: string }) {
  const { styles } = useGameKit()
  return <Text style={[styles.softText, local.prompt]}>{children}</Text>
}

export function ShowAnswerButton({ onPress }: { onPress: () => void }) {
  const { prefix, turn, styles } = useGameKit()
  return (
    <Button label={translate('gamesStatic:showAnswer')} style={styles.button} disabled={turn?.locked}
      onPress={onPress} testID={`${prefix}-show-answer`} />
  )
}

type Outcome =
  | { kind: 'estimate'; score: number; max: number }
  | { kind: 'scratch'; fortune: string }
  | { kind: Exclude<KitGame['kind'], 'estimate' | 'scratch'> }

/** Нейтральная подпись доступна без аккаунта. Решение о награде принимает вызывающий экран. */
export function GameResult(outcome: Outcome) {
  const { t, prefix, renderResult } = useGameKit()
  const { kind } = outcome
  const params = kind === 'estimate' ? { value1: formatInteger(outcome.score), value2: formatInteger(outcome.max) } : undefined
  const text = t(`game.${kind}.done`, params)
  return renderResult({
    text, testID: `${prefix}-${kind}-celebration`,
    fortune: kind === 'scratch' ? outcome.fortune : undefined,
  })
}
