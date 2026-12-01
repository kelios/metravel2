// Чистая логика игр дверцы адвента (#3487): звание теста, проверка рюкзака,
// порядок карточек в «парах». Компоненты только рисуют результат.
import type { AdventEstimateQuestion, AdventGame, AdventPickItem, AdventSelfcheckGame, AdventSelfcheckTier, AdventStoryGame, AdventStoryScene, AdventTask } from '@/types/advent'

/** Звание по числу отметок: наибольший порог, который не выше `count`. Общее для теста и «Или — или». */
export function adventSelfcheckTier(game: Pick<AdventSelfcheckGame, 'tiers'>, count: number): AdventSelfcheckTier | null {
  const sorted = [...game.tiers].sort((a, b) => a.min - b.min)
  let tier: AdventSelfcheckTier | null = sorted[0] ?? null
  for (const candidate of sorted) {
    if (count >= candidate.min) tier = candidate
  }
  return tier
}

export type AdventPickVerdict = {
  solved: boolean
  /** Сколько нужных вещей ещё не выбрано. */
  missing: number
  /** Выбранные лишние вещи — по индексу. */
  extra: number[]
}

/** Рюкзак собран, когда выбраны все нужные вещи и ни одной лишней. */
export function adventPickVerdict(items: AdventPickItem[], selected: ReadonlySet<number>): AdventPickVerdict {
  let missing = 0
  const extra: number[] = []
  items.forEach((item, index) => {
    if (item.correct && !selected.has(index)) missing += 1
    if (!item.correct && selected.has(index)) extra.push(index)
  })
  return { solved: missing === 0 && extra.length === 0, missing, extra }
}

/**
 * Порядок правой колонки «пар»: детерминированная перестановка вида
 * `(i·m + s) mod n`, в которой ни одна карточка не стоит напротив своей пары.
 * Одинакова на сервере, клиенте и в тестах — без Math.random.
 */
export function adventMatchOrder(count: number): number[] {
  const identity = Array.from({ length: count }, (_, index) => index)
  if (count < 2) return identity
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
  for (const multiplier of [5, 3, 7, 2, 1]) {
    if (gcd(multiplier, count) !== 1) continue
    for (let shift = 1; shift < count; shift += 1) {
      const order = identity.map((index) => (index * multiplier + shift) % count)
      if (order.every((value, index) => value !== index)) return order
    }
  }
  return identity.map((index) => (index + 1) % count)
}

/** Виды игр, которые умеет рисовать этот клиент (#3487). */
export const ADVENT_SUPPORTED_GAMES: ReadonlySet<AdventGame['kind']> = new Set(['selfcheck', 'match', 'pick', 'wishlist', 'fortune', 'reveal', 'bracket', 'story', 'truefalse', 'thisorthat', 'estimate', 'order', 'memory', 'oddone', 'yearcard', 'yearshare', 'scratch'])

/** Размеры «Битвы» (#3551): только полные сетки, без пропусков в первом круге. */
export const ADVENT_BRACKET_SIZES: ReadonlySet<number> = new Set([4, 8])

const nonEmptyArray = (value: unknown): boolean => Array.isArray(value) && value.length > 0

/**
 * Форма игры, без которой компонент упал бы на `.map`/`.length`. Серверный конфиг
 * проверяется лишь по минимуму (`isValidAdventCampaign`), поэтому битая игра
 * известного вида ведёт себя как неизвестная: задание идёт по `type`.
 */
const isRenderableGame = (game: AdventGame): boolean => {
  switch (game.kind) {
    case 'selfcheck':
      return nonEmptyArray(game.items) && nonEmptyArray(game.tiers)
    case 'match':
      return nonEmptyArray(game.pairs)
    case 'pick':
      return nonEmptyArray(game.items)
    case 'wishlist':
      return nonEmptyArray(game.places) && Number.isInteger(game.goal) && game.goal > 0
    case 'fortune':
      return nonEmptyArray(game.items)
    case 'reveal':
      return (
        typeof game.image === 'string' &&
        game.image.length > 0 &&
        Array.isArray(game.options) &&
        game.options.length >= 2 &&
        Number.isInteger(game.answer) &&
        game.answer >= 0 &&
        game.answer < game.options.length
      )
    case 'bracket':
      return Array.isArray(game.entries) && ADVENT_BRACKET_SIZES.has(game.entries.length)
    case 'story':
      return nonEmptyArray(game.scenes) && adventStoryScene(game, game.start) !== null
    case 'truefalse':
      return nonEmptyArray(game.items)
    case 'thisorthat':
      return nonEmptyArray(game.rounds) && nonEmptyArray(game.tiers)
    case 'estimate':
      return nonEmptyArray(game.questions) && game.questions.every((q) => q.max > q.min && q.step > 0)
    case 'order':
      return Array.isArray(game.items) && game.items.length >= 2
    case 'memory':
      return Array.isArray(game.pairs) && game.pairs.length >= 2
    case 'yearcard':
      return typeof game.title === 'string' && nonEmptyArray(game.prompts) && game.prompts.every((prompt) => Array.isArray(prompt.options) && prompt.options.length >= 2)
    case 'yearshare':
      return true
    case 'scratch':
      return nonEmptyArray(game.items)
    case 'oddone':
      return nonEmptyArray(game.rounds) && game.rounds.every((round) => Array.isArray(round.items) && Number.isInteger(round.odd) && round.odd >= 0 && round.odd < round.items.length)
    default:
      return false
  }
}

/** Игра задания, если клиент её знает; иначе задание идёт по `type`, как в старых сборках. */
export const adventTaskGame = (task: AdventTask): AdventGame | null =>
  task.game && ADVENT_SUPPORTED_GAMES.has(task.game.kind) && isRenderableGame(task.game) ? task.game : null

/**
 * Засчитывается ли задание самим открытием дверцы. `open` с игрой — нет:
 * `open` там лишь запасной путь для сборок, которые игру не знают.
 */
export const adventTaskCreditsOnOpen = (task: AdventTask): boolean => task.type === 'open' && !adventTaskGame(task)

/**
 * Номер предсказания гадания (#3487): FNV-1a от «аккаунт:год:день». Одно и то же
 * у человека на любом устройстве и при повторном открытии; у разных людей — разное.
 */
export function adventFortuneIndex(seed: string, count: number): number {
  if (count <= 0) return 0
  let hash = 0x811c9dc5
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash % count
}

/** Плиток в сетке «Фото по кусочкам» (#3551): 3×3. */
export const ADVENT_REVEAL_TILES = 9

/**
 * Порядок таяния: сначала центр (он открыт с начала), затем углы и края.
 * Неверный вариант растапливает следующую закрытую плитку из этого списка.
 */
export const ADVENT_REVEAL_ORDER: readonly number[] = [4, 0, 8, 2, 6, 1, 7, 3, 5]

/** Следующая закрытая плитка штрафа; если всё открыто — тот же набор. */
export function adventRevealPenalty(opened: ReadonlySet<number>): ReadonlySet<number> {
  const tile = ADVENT_REVEAL_ORDER.find((candidate) => !opened.has(candidate))
  if (tile === undefined) return opened
  const next = new Set(opened)
  next.add(tile)
  return next
}

/** Снежинки за разгадку: до трёх открытых плиток — 3, до шести — 2, дальше — 1. */
export function adventRevealStars(openedCount: number): 1 | 2 | 3 {
  if (openedCount <= 3) return 3
  if (openedCount <= 6) return 2
  return 1
}

/**
 * Состояние «Битвы»: участники текущего круга (индексы `entries`), победители
 * уже сыгранных пар и номер пары. Круг из одного участника — победитель.
 */
export type AdventBracketState = { round: readonly number[]; winners: readonly number[]; pair: number }

export const adventBracketStart = (count: number): AdventBracketState => ({
  round: Array.from({ length: count }, (_, index) => index),
  winners: [],
  pair: 0,
})

/** Текущая пара; `null`, когда победитель уже выбран. */
export function adventBracketPair(state: AdventBracketState): [number, number] | null {
  if (state.round.length < 2) return null
  const left = state.round[state.pair * 2]
  const right = state.round[state.pair * 2 + 1]
  return left === undefined || right === undefined ? null : [left, right]
}

/** Выбор в паре: победитель уходит в следующий круг; после последней пары круг сменяется. */
export function adventBracketPick(state: AdventBracketState, winner: number): AdventBracketState {
  const pair = adventBracketPair(state)
  if (!pair || !pair.includes(winner)) return state
  const winners = [...state.winners, winner]
  const nextPair = state.pair + 1
  if (nextPair * 2 < state.round.length) return { round: state.round, winners, pair: nextPair }
  return { round: winners, winners: [], pair: 0 }
}

export const adventBracketChampion = (state: AdventBracketState): number | null =>
  state.round.length === 1 ? (state.round[0] ?? null) : null

/** Сцена истории по `id`; `null`, если ссылки нет (битая история уходит в запасной type). */
export const adventStoryScene = (game: Pick<AdventStoryGame, 'scenes'>, id: string): AdventStoryScene | null =>
  game.scenes.find((scene) => scene.id === id) ?? null

/** Концовка — сцена без выборов. */
export const adventStoryIsEnding = (scene: AdventStoryScene): boolean => !scene.choices || scene.choices.length === 0

/** Значение шкалы «Угадай число»: в пределах и кратно шагу от `min`. */
export function adventEstimateClamp(question: Pick<AdventEstimateQuestion, 'min' | 'max' | 'step'>, value: number): number {
  const stepped = question.min + Math.round((value - question.min) / question.step) * question.step
  return Math.min(question.max, Math.max(question.min, stepped))
}

/** Снежинки за ответ: ошибка до 5 % размаха — 3, до 15 % — 2, дальше — 1. */
export function adventEstimateStars(question: Pick<AdventEstimateQuestion, 'min' | 'max' | 'answer'>, value: number): 1 | 2 | 3 {
  const share = Math.abs(value - question.answer) / (question.max - question.min)
  if (share <= 0.05) return 3
  if (share <= 0.15) return 2
  return 1
}

/**
 * Карточки «Мемори»: у пары `i` фото — `2i`, название — `2i + 1`. Раскладка — перемешивание
 * с зерном из подписей и адресов фото (#3553): аффинная перестановка «пар» ставила все названия
 * в одну колонку, а фото — на ряд ниже своего названия, и игра решалась без памяти.
 */
export const adventMemoryLayout = (pairs: ReadonlyArray<{ image: string; label: string }>): number[] =>
  adventOrderShuffle(pairs.flatMap((pair) => [pair.image, pair.label]))

/** Индекс пары по номеру карточки. */
export const adventMemoryPairOf = (card: number): number => Math.floor(card / 2)

/**
 * Перемешанный порядок «По порядку» (#3553): Фишер — Йетс на генераторе от FNV-зерна
 * подписей. Одинаков на сервере, клиенте и в тестах; если перестановка случайно
 * совпала с верным порядком, ряд сдвигается на один.
 */
export function adventOrderShuffle(labels: readonly string[]): number[] {
  const order = labels.map((_, index) => index)
  let state = adventFortuneIndex(labels.join('|'), 0x7fffffff) || 1
  for (let index = order.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state, 48271) >>> 0) % 0x7fffffff
    const swap = state % (index + 1)
    const current = order[index] as number
    order[index] = order[swap] as number
    order[swap] = current
  }
  return order.every((value, index) => value === index) ? order.map((_, index) => (index + 1) % order.length) : order
}

/** Сетка инея «Сотри иней» (#3554): колонки × ряды; стёртая доля открывает карточку. */
export const ADVENT_SCRATCH_COLUMNS = 8
export const ADVENT_SCRATCH_ROWS = 5
export const ADVENT_SCRATCH_REVEAL_SHARE = 0.6

/** Ячейки под точкой (x, y) в рамке ширины × высоты — с соседями, как след пальца. */
export function adventScratchCells(x: number, y: number, width: number, height: number): number[] {
  if (!(width > 0) || !(height > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return []
  const column = Math.floor((x / width) * ADVENT_SCRATCH_COLUMNS)
  const row = Math.floor((y / height) * ADVENT_SCRATCH_ROWS)
  const cells: number[] = []
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      const r = row + dr
      const c = column + dc
      if (r >= 0 && r < ADVENT_SCRATCH_ROWS && c >= 0 && c < ADVENT_SCRATCH_COLUMNS && Math.abs(dr) + Math.abs(dc) <= 1) cells.push(r * ADVENT_SCRATCH_COLUMNS + c)
    }
  }
  return cells
}
