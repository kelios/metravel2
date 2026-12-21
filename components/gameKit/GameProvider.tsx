import { createContext, useCallback, useContext, useMemo, useRef, type ComponentType, type ReactNode } from 'react'
import { StyleSheet, Text } from 'react-native'

import Button from '@/components/ui/Button'
import { translate } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import type { TranslationParams } from '@/i18n/resources'
import type { GameKey, GameNamespace } from './gameText'
import { createGameStyles, type GamePaper } from './gameStyles'
import type { KitGame } from './types'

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
}

type Options = {
  paper: GamePaper
  cover: { tile: string; edge: string; icon: string }
  namespace: GameNamespace
  prefix?: string
  turn?: GameTurn
  Medal: ComponentType<{ title: string; caption: string }>
  renderResult: (result: GameResultProps) => ReactNode
}

type GameContext = Omit<Options, 'namespace' | 'prefix'> & {
  prefix: string
  styles: ReturnType<typeof createGameStyles>
  t: GameText
}

const Context = createContext<GameContext | null>(null)

export function GameProvider({ children, namespace, prefix = 'game', paper, cover, Medal, renderResult, turn }: Options & { children: ReactNode }) {
  const styles = useMemo(() => createGameStyles(paper), [paper])
  const value = useMemo<GameContext>(() => ({
    paper, cover, styles, prefix, Medal, renderResult, turn,
    t: (key, params) => translate(namespace[key], params),
  }), [paper, cover, styles, prefix, Medal, renderResult, namespace, turn])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useGameKit() {
  const context = useContext(Context)
  if (!context) throw new Error('GameProvider is required')
  return context
}

/** Номер хода растёт с каждой попыткой. Двойное нажатие до перерисовки засчитываем один раз. */
export function useGameTurn(attempt: number) {
  const { turn } = useGameKit()
  const answered = useRef(-1)
  const advanced = useRef(-1)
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
