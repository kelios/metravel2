export const ROAD_BINGO_WIDTH = 4
const SIZE = ROAD_BINGO_WIDTH * ROAD_BINGO_WIDTH
const SYMBOLS = ['tree', 'cloud', 'sun', 'truck', 'home', 'flag', 'wind', 'bridge', 'train', 'bird', 'water', 'cow', 'tractor', 'sign', 'bicycle', 'tower'] as const
export type RoadBingoSymbol = (typeof SYMBOLS)[number]
export type RoadBingoCell = { text: string; symbol: RoadBingoSymbol }
export type RoadBingoCard = {
  id: string
  title: string
  age: '3-5' | 'all'
  cells: RoadBingoCell[]
}
const symbolSet = new Set<string>(SYMBOLS)
const record = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : null
const text = (value: unknown, limit: number) => typeof value === 'string' && value.trim().length <= limit
  ? value.trim() : ''

/** Publication format v1; symbols are local pictograms, not network-loaded images. */
export function parseRoadBingo(value: unknown): RoadBingoCard[] | null {
  const payload = record(value)
  if (payload?.schemaVersion !== 1 || !Array.isArray(payload.cards) || !payload.cards.length || payload.cards.length > 12) return null
  const cards: RoadBingoCard[] = []
  const ids = new Set<string>()
  for (const raw of payload.cards) {
    const card = record(raw)
    if (!card || (card.age !== '3-5' && card.age !== 'all') || !Array.isArray(card.cells) || card.cells.length !== SIZE) return null
    const id = text(card.id, 40)
    const title = text(card.title, 80)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || !title || ids.has(id)) return null
    const cells: RoadBingoCell[] = []
    const labels = new Set<string>()
    for (const rawCell of card.cells) {
      const cell = record(rawCell)
      const label = text(cell?.text, 48)
      const symbol = cell?.symbol
      if (!label || labels.has(label.toLowerCase()) || typeof symbol !== 'string' || !symbolSet.has(symbol)) return null
      labels.add(label.toLowerCase())
      cells.push({ text: label, symbol: symbol as RoadBingoSymbol })
    }
    ids.add(id)
    cards.push({ id, title, age: card.age, cells })
  }
  return cards
}

export const ROAD_BINGO_LINES: readonly (readonly number[])[] = [
  ...Array.from({ length: ROAD_BINGO_WIDTH }, (_, row) => Array.from({ length: ROAD_BINGO_WIDTH }, (_, col) => row * ROAD_BINGO_WIDTH + col)),
  ...Array.from({ length: ROAD_BINGO_WIDTH }, (_, col) => Array.from({ length: ROAD_BINGO_WIDTH }, (_, row) => row * ROAD_BINGO_WIDTH + col)),
  Array.from({ length: ROAD_BINGO_WIDTH }, (_, i) => i * (ROAD_BINGO_WIDTH + 1)),
  Array.from({ length: ROAD_BINGO_WIDTH }, (_, i) => (i + 1) * (ROAD_BINGO_WIDTH - 1)),
]

export function hasRoadBingoLine(marked: ReadonlySet<number>): boolean {
  return ROAD_BINGO_LINES.some(line => line.every(cell => marked.has(cell)))
}

export function countRoadBingoLines(marked: ReadonlySet<number>): number {
  return ROAD_BINGO_LINES.filter(line => line.every(cell => marked.has(cell))).length
}

/** Preschool pictograms use any four finds; the ordinary board keeps bingo lines. */
export function hasRoadBingoGoal(card: RoadBingoCard, marked: ReadonlySet<number>): boolean {
  return card.age === '3-5' ? marked.size >= ROAD_BINGO_WIDTH : hasRoadBingoLine(marked)
}

/** JSON-safe draft, scoped by the shared game owner and edition store. */
export type RoadBingoRound = {
  selectedId: string
  marks: Record<string, number[]>
}

export const startRoadBingoRound = (cards: readonly RoadBingoCard[]): RoadBingoRound =>
  ({ selectedId: cards[0].id, marks: {} })

export function roadBingoMarks(round: RoadBingoRound, id: string): number[] {
  return Array.isArray(round.marks[id]) ? round.marks[id] : []
}

export function restoreRoadBingoRound(stored: unknown, cards: readonly RoadBingoCard[]): RoadBingoRound | null {
  const raw = record(stored)
  const rawMarks = record(raw?.marks)
  if (!raw || !rawMarks) return null
  const selectedId = cards.find(card => card.id === raw.selectedId)?.id ?? cards[0].id
  const marks = Object.fromEntries(cards.flatMap(card => {
    const indices = rawMarks[card.id]
    if (!Array.isArray(indices)) return []
    return [[card.id, [...new Set(indices.filter((index): index is number =>
      typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < SIZE))]]]
  }))
  return { selectedId, marks }
}
