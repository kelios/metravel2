import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from 'react'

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

type Options = {
  paper: GamePaper
  cover: { tile: string; edge: string; icon: string }
  namespace: GameNamespace
  prefix?: string
  Medal: ComponentType<{ title: string; caption: string }>
  renderResult: (result: GameResultProps) => ReactNode
}

type GameContext = Omit<Options, 'namespace' | 'prefix'> & {
  prefix: string
  styles: ReturnType<typeof createGameStyles>
  t: GameText
}

const Context = createContext<GameContext | null>(null)

export function GameProvider({ children, namespace, prefix = 'game', paper, cover, Medal, renderResult }: Options & { children: ReactNode }) {
  const styles = useMemo(() => createGameStyles(paper), [paper])
  const value = useMemo<GameContext>(() => ({
    paper, cover, styles, prefix, Medal, renderResult,
    t: (key, params) => translate(namespace[key], params),
  }), [paper, cover, styles, prefix, Medal, renderResult, namespace])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useGameKit() {
  const context = useContext(Context)
  if (!context) throw new Error('GameProvider is required')
  return context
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
