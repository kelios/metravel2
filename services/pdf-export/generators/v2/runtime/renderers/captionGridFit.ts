import { pickBestRowPartition } from './justifiedGalleryPartition'

const MIN_CELL_MM = 36
const CHAR_MM = 1.9
const LINE_MM = 7.5 * 1.3 * 0.3528
const FIXED_CAPTION_MM = 8
const FIXED_TEXT_MM = FIXED_CAPTION_MM - 1.6

export type CaptionGridPhoto = { aspect: number; caption?: string }

export type ReadableCaptionLayout<T> = {
  rows: T[][]
  rowHeights: number[]
}

function textOf(photo: CaptionGridPhoto): string {
  return photo.caption?.trim() ?? ''
}

export function gridCaptionTextMm(caption: string | undefined, cellWidthMm: number): number {
  const text = caption?.trim()
  if (!text) return 0
  const charsPerLine = Math.max(4, Math.floor(Math.max(MIN_CELL_MM, cellWidthMm) / CHAR_MM))
  return Math.ceil(text.length / charsPerLine) * LINE_MM
}

export function gridCaptionBlockMm(caption: string | undefined, cellWidthMm: number): number {
  const text = gridCaptionTextMm(caption, cellWidthMm)
  return text ? 1.6 + text : 0
}

function aspectSum(row: readonly CaptionGridPhoto[]): number {
  return row.reduce((sum, photo) => sum + photo.aspect, 0)
}

function heightMax(row: readonly CaptionGridPhoto[], contentWidthMm: number, gapMm: number): number {
  const inner = contentWidthMm - gapMm * Math.max(0, row.length - 1)
  return inner / Math.max(0.01, aspectSum(row))
}

function heightMin(row: readonly CaptionGridPhoto[]): number {
  return Math.max(...row.map((photo) => MIN_CELL_MM / photo.aspect))
}

function captionAt<T extends CaptionGridPhoto>(row: readonly T[], rowHeightMm: number): number {
  let tallest = 0
  for (const photo of row) {
    tallest = Math.max(tallest, gridCaptionBlockMm(photo.caption, photo.aspect * rowHeightMm))
  }
  return tallest
}

function stackMm<T extends CaptionGridPhoto>(rows: readonly (readonly T[])[], heights: readonly number[], gapMm: number): number {
  const body = rows.reduce((sum, row, index) => sum + heights[index] + captionAt(row, heights[index]), 0)
  return body + gapMm * Math.max(0, rows.length - 1)
}

export function packReadableCaptionRows<T extends CaptionGridPhoto>(
  photos: readonly T[],
  contentWidthMm: number,
  gapMm: number,
): T[][] {
  const rows: T[][] = []
  let current: T[] = []
  const fits = (row: readonly T[]) => {
    if (!row.length) return false
    const height = heightMax(row, contentWidthMm, gapMm)
    return height + 0.05 >= heightMin(row)
  }
  for (const photo of photos) {
    const next = [...current, photo]
    if (current.length && !fits(next)) {
      rows.push(current)
      current = [photo]
    } else {
      current = next
    }
  }
  if (current.length) rows.push(current)
  return rows
}

function fitReadableRows<T extends CaptionGridPhoto>(
  rows: T[][],
  contentWidthMm: number,
  contentHeightMm: number,
  gapMm: number,
): ReadableCaptionLayout<T> | null {
  const limits = rows.map((row) => ({
    row,
    min: heightMin(row),
    max: heightMax(row, contentWidthMm, gapMm),
  }))
  const at = (scale: number) => limits.map((limit) => Math.min(limit.max, Math.max(limit.min, limit.max * scale)))
  if (stackMm(rows, at(1), gapMm) <= contentHeightMm + 0.2) {
    return { rows, rowHeights: at(1) }
  }
  let low = 0
  let high = 1
  for (let step = 0; step < 24; step += 1) {
    const mid = (low + high) / 2
    if (stackMm(rows, at(mid), gapMm) <= contentHeightMm + 0.2) low = mid
    else high = mid
  }
  const heights = at(low)
  if (stackMm(rows, heights, gapMm) > contentHeightMm + 0.35) return null
  return { rows, rowHeights: heights }
}

function photoAreaMm2<T extends CaptionGridPhoto>({ rows, rowHeights }: ReadableCaptionLayout<T>): number {
  return rows.reduce((sum, row, index) => sum + aspectSum(row) * rowHeights[index] ** 2, 0)
}

export function layoutReadableCaptionPage<T extends CaptionGridPhoto>(
  photos: readonly T[],
  contentWidthMm: number,
  contentHeightMm: number,
  gapMm: number,
): ReadableCaptionLayout<T> | null {
  if (!photos.length) return { rows: [], rowHeights: [] }
  const packed = fitReadableRows(packReadableCaptionRows(photos, contentWidthMm, gapMm), contentWidthMm, contentHeightMm, gapMm)
  // The densest rows are not always the best ones: two landscape photos in one
  // row leave most of the page empty. Keep the stock rows when they print larger.
  const stockRows = pickBestRowPartition([...photos], contentWidthMm, contentHeightMm, gapMm, true, FIXED_CAPTION_MM).rows
  const stock = stockRows.every((row) => heightMax(row, contentWidthMm, gapMm) + 0.05 >= heightMin(row))
    ? fitReadableRows(stockRows, contentWidthMm, contentHeightMm, gapMm)
    : null
  if (!packed || !stock) return packed ?? stock
  return photoAreaMm2(stock) > photoAreaMm2(packed) ? stock : packed
}

export function splitReadableCaptionPages<T extends CaptionGridPhoto>(
  photos: readonly T[],
  contentWidthMm: number,
  contentHeightMm: number,
  gapMm: number,
): ReadableCaptionLayout<T>[] {
  const pages: ReadableCaptionLayout<T>[] = []
  let start = 0
  while (start < photos.length) {
    let count = 1
    let fitted: ReadableCaptionLayout<T> | null = null
    while (start + count <= photos.length) {
      const layout = layoutReadableCaptionPage(photos.slice(start, start + count), contentWidthMm, contentHeightMm, gapMm)
      if (!layout) break
      fitted = layout
      count += 1
    }
    const take = Math.max(1, count - 1)
    if (fitted && take === fitted.rows.reduce((sum, row) => sum + row.length, 0)) {
      pages.push(fitted)
    } else {
      const only = photos[start]
      const height = Math.min(
        heightMax([only], contentWidthMm, gapMm),
        Math.max(12, contentHeightMm - gridCaptionBlockMm(only.caption, contentWidthMm)),
      )
      pages.push({ rows: [[only]], rowHeights: [height] })
    }
    start += take
  }
  return pages
}

export function legacyCaptionGridFits<T extends CaptionGridPhoto>(
  photos: readonly T[],
  contentWidthMm: number,
  contentHeightMm: number,
  gapMm: number,
): boolean {
  if (!photos.some((photo) => textOf(photo))) return true
  const { rows, rowHeights } = pickBestRowPartition([...photos], contentWidthMm, contentHeightMm, gapMm, true, FIXED_CAPTION_MM)
  let stack = 0
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]
    const height = rowHeights[index]
    if (!Number.isFinite(height) || height <= 0) return false
    const widths = row.map((photo) => photo.aspect * height)
    const used = widths.reduce((sum, width) => sum + width, 0) + gapMm * Math.max(0, row.length - 1)
    if (used > contentWidthMm + 1) return false
    let hasCaption = false
    for (let cell = 0; cell < row.length; cell += 1) {
      const text = textOf(row[cell])
      if (!text) continue
      hasCaption = true
      if (widths[cell] < MIN_CELL_MM - 0.25) return false
      const lines = Math.ceil(text.length / Math.max(4, Math.floor(widths[cell] / CHAR_MM)))
      // The stock caption strip is two lines. A wider cell that already fits
      // those two lines keeps the legacy row; only a longer caption is reflowed.
      if (lines > 2 && lines * LINE_MM > FIXED_TEXT_MM + 0.2) return false
    }
    stack += height + (hasCaption ? FIXED_CAPTION_MM : 0)
  }
  stack += gapMm * Math.max(0, rows.length - 1)
  return stack <= contentHeightMm + 0.5
}
