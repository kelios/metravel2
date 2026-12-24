import { pickBestRowPartition } from './justifiedGalleryPartition'
import { estimatedCaptionLines } from './captionPrintMetrics'

const MIN_CELL_MM = 36
// 7.5pt is 2.646mm; allow at least one full em per code unit.
const CHAR_MM = 2.7
const LINE_MM = 7.5 * 1.3 * 0.3528
const FIXED_CAPTION_MM = 8
const FIXED_TEXT_MM = FIXED_CAPTION_MM - 1.6

export type CaptionGridPhoto = { aspect: number; caption?: string }

export type ReadableCaptionLayout<T> = {
  rows: T[][]
  rowHeights: number[]
  fullWidthCaption?: boolean
}

function textOf(photo: CaptionGridPhoto): string {
  return photo.caption?.trim() ?? ''
}

export function gridCaptionTextMm(caption: string | undefined, cellWidthMm: number): number {
  const text = caption?.trim()
  if (!text) return 0
  const charsPerLine = Math.max(1, Math.floor(cellWidthMm / CHAR_MM))
  return estimatedCaptionLines(text, charsPerLine) * LINE_MM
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

export function layoutReadableCaptionPage<T extends CaptionGridPhoto>(
  photos: readonly T[],
  contentWidthMm: number,
  contentHeightMm: number,
  gapMm: number,
): ReadableCaptionLayout<T> | null {
  if (!photos.length) return { rows: [], rowHeights: [] }
  const rows = packReadableCaptionRows(photos, contentWidthMm, gapMm)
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
      // A narrow portrait cannot always carry even a valid 500-character
      // caption in its own figure width. Give the caption the full page body,
      // center the aspect-correct photograph above it, and keep this exact
      // geometry in the page plan (never fall back to the fixed-strip solver).
      const height = Math.min(
        heightMax([only], contentWidthMm, gapMm),
        contentHeightMm - gridCaptionBlockMm(only.caption, contentWidthMm),
      )
      if (!(height >= 12)) throw new Error('PDF_GALLERY_CAPTION_PAGE_UNFIT')
      pages.push({ rows: [[only]], rowHeights: [height], fullWidthCaption: true })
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
      const lines = estimatedCaptionLines(text, Math.max(1, Math.floor(widths[cell] / CHAR_MM)))
      // Two physical lines at 7.5pt/1.3 exceed the fixed text strip. Do not
      // assume that a two-line character count is safe to hide in that strip.
      if (lines * LINE_MM > FIXED_TEXT_MM) return false
    }
    stack += height + (hasCaption ? FIXED_CAPTION_MM : 0)
  }
  stack += gapMm * Math.max(0, rows.length - 1)
  return stack <= contentHeightMm + 0.5
}
