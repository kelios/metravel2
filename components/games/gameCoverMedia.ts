import { gameMediaLocation } from '@/utils/games/gameMediaLocation'

import { gameTwinKey, type GameActivity } from './gameActivity'

// Обложки первого выпуска привязаны к той же паре, что и двойники каталога.
// Локальная иллюстрация нужна только в UI, в SEO и ссылку для отправки она не попадает.
const illustrations: Partial<Record<string, { full: number; thumb: number }>> = {
  'quiz:belarus': {
    full: require('../../assets/games/quiz-belarus.webp'),
    thumb: require('../../assets/games/quiz-belarus-thumb.webp'),
  },
  'quiz:poland': {
    full: require('../../assets/games/quiz-poland.webp'),
    thumb: require('../../assets/games/quiz-poland-thumb.webp'),
  },
  'quiz:world': {
    full: require('../../assets/games/quiz-world.webp'),
    thumb: require('../../assets/games/quiz-world-thumb.webp'),
  },
  'deck:kids': {
    full: require('../../assets/games/gorodskie-sledopyty.webp'),
    thumb: require('../../assets/games/gorodskie-sledopyty-thumb.webp'),
  },
  'deck:adults': {
    full: require('../../assets/games/gorod-na-dvoih.webp'),
    thumb: require('../../assets/games/gorod-na-dvoih-thumb.webp'),
  },
  'coloring:belarus-poland-01': {
    full: require('../../assets/games/raskraska-belarus-polsha.webp'),
    thumb: require('../../assets/games/raskraska-belarus-polsha-thumb.webp'),
  },
}

export function gameCoverMedia(activity: GameActivity, size: 'full' | 'thumb' = 'thumb') {
  const src = activity.coverUrl ? gameMediaLocation(activity.coverUrl) : null
  const source = src ? undefined : illustrations[gameTwinKey(activity)]?.[size]
  return { src, source, generated: src ? activity.coverOrigin === 'generated' : source != null }
}

export type GameCoverMedia = ReturnType<typeof gameCoverMedia>
