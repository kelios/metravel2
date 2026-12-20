import { MODERN_MATTE_PALETTE } from '@/constants/modernMattePalette'
import type { AdventCardSpec } from '@/utils/advent/adventShareImage'
import { shareOrCopy } from '@/utils/shareOrCopy'
import type { GameCardRenderer, GameShareRequest, GameShareResult } from './gameResultShareTypes'

export type { GameCardRenderer, GameShareRequest, GameShareResult } from './gameResultShareTypes'

/**
 * Карточка результата игры 1080×1350 (#4272) рисуется тем же `drawAdventCard`, что и карточки
 * адвента: фон — обложка занятия или бумажная плитка со штампом, поверх — название, результат
 * на контрастной плашке и адрес. Имён игроков на карточке нет. Фон готовится до нажатия:
 * Safari пускает `navigator.share` только синхронно из жеста.
 */
const FONT = '"Helvetica Neue", Arial, sans-serif'
// Размер холста `drawAdventCard` (`ADVENT_CARD_WIDTH/HEIGHT`); равенство держит тест модуля.
export const GAME_CARD_WIDTH = 1080
export const GAME_CARD_HEIGHT = 1350

type CardKit = typeof import('@/utils/advent/adventShareKit')
let kitPromise: Promise<CardKit> | null = null

/**
 * Рисовальщик карточки приходит из ленивого чанка адвента `adventShareKit` (#4388): своего
 * файла релиза у шаринга игр нет, а код холста не попадает в чанк страницы занятия.
 */
export function loadGameCardRenderer(): Promise<GameCardRenderer | null> {
  kitPromise ??= Promise.resolve(import('@/utils/advent/adventShareKit')).catch((error: unknown) => {
    kitPromise = null
    throw error
  })
  return kitPromise.then(kit => kit.renderAdventCardPng)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Game card background unavailable'))
    image.src = src
  })
}

/** Бумажная плитка с круглым оттиском: код страны или место и результат. */
function paperTile(stamp: { mark: string; result: string }): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = GAME_CARD_WIDTH
  canvas.height = GAME_CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = MODERN_MATTE_PALETTE.primaryDark
  ctx.fillRect(0, 0, GAME_CARD_WIDTH, GAME_CARD_HEIGHT)
  const x = GAME_CARD_WIDTH - 260
  const y = GAME_CARD_HEIGHT - 400
  ctx.strokeStyle = MODERN_MATTE_PALETTE.backgroundSecondary
  ctx.fillStyle = MODERN_MATTE_PALETTE.backgroundSecondary
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(x, y, 150, 0, Math.PI * 2)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `800 64px ${FONT}`
  ctx.fillText(stamp.mark.slice(0, 6), x, y - 36)
  ctx.font = `700 44px ${FONT}`
  ctx.fillText(stamp.result.slice(0, 10), x, y + 40)
  try {
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

/** Фон карточки: обложка (не сгенерированная — её без подписи не разносим) или плитка со штампом. */
export async function prepareGameShareArtwork(
  coverUrl: string | null,
  stamp: { mark: string; result: string },
): Promise<HTMLImageElement | null> {
  try {
    if (coverUrl) return await loadImage(coverUrl)
  } catch {
    // Обложка не загрузилась — карточка остаётся на плитке.
  }
  const tile = paperTile(stamp)
  return tile ? loadImage(tile).catch(() => null) : null
}

export function renderGameResultCard(
  render: GameCardRenderer | null,
  spec: AdventCardSpec,
  artwork: HTMLImageElement | null,
): Blob | null {
  return render && artwork ? render(spec, artwork) : null
}

const isAbort = (error: unknown) => !!error && typeof error === 'object' && (error as { name?: unknown }).name === 'AbortError'

/** Картинка с текстом — где браузер умеет делиться файлом; иначе ссылка или копирование (`shareOrCopy`). */
export async function shareGameResult({ title, text, url, image, filename }: GameShareRequest): Promise<GameShareResult> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  if (image && nav?.share && typeof nav.canShare === 'function' && typeof File !== 'undefined') {
    const files = [new File([image], filename, { type: 'image/png' })]
    if (nav.canShare({ files })) {
      try {
        await nav.share({ title, text: `${text}\n${url}`, files })
        return 'shared'
      } catch (error) {
        if (isAbort(error)) return 'dismissed'
      }
    }
  }
  const result = await shareOrCopy({ web: { title, text, url }, native: { message: `${text}\n${url}` }, copyText: `${text}\n${url}` })
  return result === 'unavailable' ? 'failed' : result
}
