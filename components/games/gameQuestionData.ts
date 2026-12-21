import { asGameRecord } from '@/utils/games/gameProgressMerge'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import type { GameActivityBinding } from './gameActivity'

type Source = { travelId: number }
type Reveal = Source & {
  kind: 'reveal'
  image: string
  alt: string
  options: string[]
  answer: number
  fact?: string
}
type Pair = Source & { image: string; label: string }
type Statement = Source & { statement: string; isTrue: boolean; explain: string }
type Estimate = Source & {
  question: string
  min: number
  max: number
  step: number
  answer: number
  unit: string
  fact?: string
}

export type MiniGameEdition =
  | Reveal
  | { kind: 'memory'; pairs: Pair[] }
  | { kind: 'truefalse'; items: Statement[] }
  | { kind: 'estimate'; questions: Estimate[] }

type MiniGameDetail = {
  kind: string
  engine?: string
  bindings: readonly Pick<GameActivityBinding, 'targetType' | 'targetId'>[] | null
  payload: unknown
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

// Одно и то же название может прийти с составными буквами, например ń и n + ◌́.
function uniqueLabels(labels: string[]): boolean {
  return new Set(labels.map(label => label.normalize('NFC'))).size === labels.length
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

export function isGamePhotoPath(path: string): boolean {
  return /^\/travel-games-media\/[a-z0-9_-]+\/[a-z0-9_-]+\.webp$/.test(path)
}

// Сравниваем кадры по пути, даже если один адрес абсолютный, а другой относительный.
function photo(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const path = value.startsWith(SITE_CANONICAL_ORIGIN) ? value.slice(SITE_CANONICAL_ORIGIN.length) : value
  return isGamePhotoPath(path) ? path : null
}

type Entry = Record<string, unknown> & Source

function hasSource(entry: Record<string, unknown> | null, sources: ReadonlySet<string>): entry is Entry {
  const id = entry?.travelId
  return integer(id) && id > 0 && sources.has(String(id))
}

function parseEntries<T>(
  value: unknown, sources: ReadonlySet<string>, parse: (entry: Entry) => T | null,
): T[] | null {
  if (!Array.isArray(value) || !value.length) return null
  const entries: T[] = []
  for (const raw of value) {
    const entry = asGameRecord(raw)
    if (!hasSource(entry, sources)) return null
    const parsed = parse(entry)
    if (parsed === null) return null
    entries.push(parsed)
  }
  return entries
}

function parseReveal(game: Entry): Reveal | null {
  const { travelId, answer, options, fact } = game
  const image = photo(game.image)
  const alt = text(game.alt)
  if (!image || !alt || !Array.isArray(options) || options.length < 2 ||
      !integer(answer) || answer < 0 || answer >= options.length || (fact !== undefined && !text(fact))) return null
  const labels = Array.from(options, text)
  if (labels.includes('') || !uniqueLabels(labels)) return null
  return { kind: 'reveal', travelId, image, alt, options: labels, answer, ...(fact === undefined ? {} : { fact: text(fact) }) }
}

function parsePair(entry: Entry): Pair | null {
  const image = photo(entry.image)
  const label = text(entry.label)
  return image && label ? { travelId: entry.travelId, image, label } : null
}

function parseStatement(entry: Entry): Statement | null {
  const statement = text(entry.statement)
  const explain = text(entry.explain)
  const { travelId, isTrue } = entry
  return statement && explain && typeof isTrue === 'boolean' ? { travelId, statement, isTrue, explain } : null
}

function parseEstimate(entry: Entry): Estimate | null {
  const { travelId, min, max, step, answer, fact } = entry
  const question = text(entry.question)
  const unit = text(entry.unit)
  if (!question || !unit || (fact !== undefined && !text(fact)) ||
      !integer(min) || !integer(max) || !integer(step) || !integer(answer) ||
      min >= max || step <= 0 || answer < min || answer > max ||
      !Number.isSafeInteger(max - min) || (max - min) % step !== 0 || (answer - min) % step !== 0) return null
  return { travelId, question, unit, min, max, step, answer, ...(fact === undefined ? {} : { fact: text(fact) }) }
}

/** Проверяет выпуск целиком. Заголовок и язык уже есть в карточке каталога. */
export function parseMiniGameEdition(detail: MiniGameDetail): MiniGameEdition | null {
  const payload = asGameRecord(detail.payload)
  if (detail.kind !== 'mini-game' || payload?.schemaVersion !== 1 || !detail.bindings) return null
  const game = asGameRecord(payload.game)
  if (!game || game.kind !== detail.engine) return null
  const sources = new Set(detail.bindings.filter(b => b.targetType === 'travel').map(b => b.targetId))

  switch (game.kind) {
    case 'reveal':
      return hasSource(game, sources) ? parseReveal(game) : null
    case 'memory': {
      const pairs = parseEntries(game.pairs, sources, parsePair)
      if (!pairs || pairs.length < 2 || new Set(pairs.map(p => p.image)).size !== pairs.length ||
          !uniqueLabels(pairs.map(p => p.label))) return null
      return { kind: 'memory', pairs }
    }
    case 'truefalse': {
      const items = parseEntries(game.items, sources, parseStatement)
      return items && { kind: 'truefalse', items }
    }
    case 'estimate': {
      const questions = parseEntries(game.questions, sources, parseEstimate)
      return questions && { kind: 'estimate', questions }
    }
    default:
      return null
  }
}
