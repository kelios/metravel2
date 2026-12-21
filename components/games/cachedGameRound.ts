import type { QueryClient } from '@tanstack/react-query'
import { gameEditionKey, type GameActivity } from './gameActivity'
import { gameQueryKeys } from './gameQueryKeys'

/** In-memory rounds are usable in this session only, with the same language and edition. */
export function hasCachedGameRound(client: QueryClient, game: GameActivity, locale: string) {
  return (game.kind === 'quiz' || game.kind === 'deck') &&
    client.getQueryData(gameQueryKeys.payload(
      game.kind, game.id, gameEditionKey(game), game.origin === 'api' ? locale : '',
    )) !== undefined
}
