import { Platform } from 'react-native'

import type { AdventCardSpec } from '@/utils/advent/adventShareImage'
import { shareOrCopy } from '@/utils/shareOrCopy'
import type { GameCardRenderer, GameShareRequest, GameShareResult } from './gameResultShareTypes'

export type { GameCardRenderer, GameShareRequest, GameShareResult } from './gameResultShareTypes'

/**
 * Приложения: карточку-картинку не рисуем (canvas есть только на сайте), результат уходит
 * текстом со ссылкой через системный лист (`shareOrCopy`). Пара — `gameResultShare.web.ts`.
 */
export async function prepareGameShareArtwork(
  _coverUrl: string | null,
  _stamp: { mark: string; result: string },
): Promise<HTMLImageElement | null> {
  return null
}

export function loadGameCardRenderer(): Promise<GameCardRenderer | null> {
  return Promise.resolve(null)
}

export function renderGameResultCard(
  _render: GameCardRenderer | null,
  _spec: AdventCardSpec,
  _artwork: HTMLImageElement | null,
): Blob | null {
  return null
}

export async function shareGameResult({ title, text, url }: GameShareRequest): Promise<GameShareResult> {
  const message = `${text}\n${url}`
  const result = await shareOrCopy({
    web: { title, text, url },
    native: Platform.OS === 'ios' ? { message: text, url } : { message, title },
    copyText: message,
  })
  return result === 'unavailable' ? 'failed' : result
}
