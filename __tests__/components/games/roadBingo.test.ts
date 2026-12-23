import QRCode from 'qrcode'

import { countRoadBingoLines, hasRoadBingoGoal, hasRoadBingoLine, parseRoadBingo, restoreRoadBingoRound, ROAD_BINGO_LINES } from '@/components/games/roadBingo'
import { roadBingoPrintHtml } from '@/components/games/roadBingoPrint'

const validCard = {
  id: 'test-card', title: '<title>', age: '3-5',
  cells: Array.from({ length: 16 }, (_, i) => ({ text: '<test> ' + i, symbol: 'tree' })),
}
const release = { schemaVersion: 1, cards: [validCard] }

it('recognizes exactly the four rows, four columns and two diagonals', () => {
  expect(new Set(ROAD_BINGO_LINES.map(line => line.join(','))).size).toBe(10)
  expect(ROAD_BINGO_LINES).toContainEqual([3, 6, 9, 12])
  expect(ROAD_BINGO_LINES).toContainEqual([0, 5, 10, 15])
  for (const line of ROAD_BINGO_LINES) {
    expect(hasRoadBingoLine(new Set(line))).toBe(true)
    expect(hasRoadBingoLine(new Set(line.slice(0, -1)))).toBe(false)
  }
  expect(hasRoadBingoLine(new Set([2, 3, 4, 5, 16, -1]))).toBe(false)
})

it('rejects bad versions, incomplete boards, repeated squares and unknown pictograms', () => {
  expect(parseRoadBingo(release)).toEqual([validCard])
  expect(parseRoadBingo({ ...release, schemaVersion: 2 })).toBeNull()
  expect(parseRoadBingo({ ...release, cards: [validCard, validCard] })).toBeNull()
  expect(parseRoadBingo({ ...release, cards: [{ ...validCard, cells: validCard.cells.slice(1) }] })).toBeNull()
  expect(parseRoadBingo({ ...release, cards: [{ ...validCard, cells: validCard.cells.map(() => validCard.cells[0]) }] })).toBeNull()
  expect(parseRoadBingo({ ...release, cards: [{ ...validCard, cells: [{ text: 'Valid', symbol: 'remote.svg' }, ...validCard.cells.slice(1)] }] })).toBeNull()
})

it('prints the selected board in A4 with escaped editorial text and local symbols', () => {
  const [card] = parseRoadBingo(release)!
  const html = roadBingoPrintHtml(card, '<instructions>', 'https://metravel.by/games/bingo', 'Print A4')
  expect(html).toContain('@page{size:A4 portrait')
  expect(html).toContain('&lt;title&gt;')
  expect(html).toContain('&lt;instructions&gt;')
  expect(html.match(/class="pictogram"/g)).toHaveLength(16)
  expect(html).toContain('data-print-action')
  expect(html).toContain('<svg')
  expect(html.match(/class="cell"/g)).toHaveLength(16)
  expect(html).not.toContain('<test>')
})

it('encodes the same bare canonical address printed beside the QR', () => {
  const [card] = parseRoadBingo(release)!
  const address = 'https://metravel.by/games/road-bingo'
  const encode = jest.spyOn(QRCode, 'create')
  try {
    const html = roadBingoPrintHtml(card, 'Instructions', address, 'Print A4')
    expect(encode).toHaveBeenCalledTimes(1)
    expect(encode).toHaveBeenCalledWith(address, { errorCorrectionLevel: 'M' })
    expect(html).toContain(address)
  } finally {
    encode.mockRestore()
  }
})

it('restores only known card ids and valid unique cell indices from persisted JSON', () => {
  const cards = parseRoadBingo(release)!
  expect(restoreRoadBingoRound({ selectedId: 'missing', marks: {
    'test-card': [0, 0, 15, 16, -1, 1.5, '2'], missing: [3],
  } }, cards)).toEqual({ selectedId: 'test-card', marks: { 'test-card': [0, 15] } })
  expect(restoreRoadBingoRound({ selectedId: 'test-card', marks: true }, cards)).toBeNull()
})

it('counts all real bingo lines without changing ordinary rules, while preschool uses any four finds', () => {
  const [preschool] = parseRoadBingo(release)!
  const ordinary = { ...preschool, age: 'all' as const }
  const fourScattered = new Set([0, 1, 5, 6])
  expect(countRoadBingoLines(fourScattered)).toBe(0)
  expect(hasRoadBingoGoal(ordinary, fourScattered)).toBe(false)
  expect(hasRoadBingoGoal(preschool, fourScattered)).toBe(true)
  expect(hasRoadBingoGoal(preschool, new Set([0, 1, 5]))).toBe(false)
  expect(countRoadBingoLines(new Set(Array.from({ length: 16 }, (_, i) => i)))).toBe(10)
})
