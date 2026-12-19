import type { GameOwnerProgress } from '@/utils/games/gameProgressMerge'

/** В приложениях старых ключей браузера не было: переносить нечего (web — `legacyGameProgress.web.ts`). */
export function takeLegacyGameProgress(): GameOwnerProgress | null {
  return null
}
