import { estimatedCaptionLines } from './captionPrintMetrics'

const FRAME_PADDING_MM = 1.5
const MIN_CAPTION_MM = 8
const ROTATION_DEG = 2.5
const CAPTION_CHAR_MM = 3.2
const CAPTION_LINE_MM = 8 * 1.35 * 0.3528

/** Tallest Polaroid caption strip that still shows the full author string. */
export function polaroidCaptionBlockMm(texts: readonly string[], columnWidthMm: number): number {
  const inner = Math.max(12, columnWidthMm - FRAME_PADDING_MM * 2)
  const charsPerLine = Math.max(1, Math.floor(inner / CAPTION_CHAR_MM))
  let tallest = MIN_CAPTION_MM
  for (const text of texts) {
    const lines = Math.max(1, estimatedCaptionLines(text, charsPerLine))
    tallest = Math.max(tallest, Math.ceil(lines * CAPTION_LINE_MM * 10) / 10)
  }
  return tallest
}

/**
 * Image height that keeps every Polaroid row, frame and caption inside the
 * printable body. Rotation is included because the page clips overflow.
 */
export function fitPolaroidImageHeightMm(input: {
  rows: number
  columns: number
  availableContentHeightMm: number
  contentWidthMm: number
  gapMm: number
  captionMm: number
  targetImageHeightMm: number
}): number {
  const rows = Math.max(1, input.rows)
  const columns = Math.max(1, input.columns)
  const columnWidth = Math.max(1, (input.contentWidthMm - input.gapMm * (columns - 1)) / columns)
  const radians = (ROTATION_DEG * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const chrome = FRAME_PADDING_MM + input.captionMm
  const gaps = input.gapMm * (rows - 1)
  const fixed = rows * (chrome * cos + columnWidth * sin)
  const raw = (input.availableContentHeightMm - gaps - fixed) / (rows * cos)
  if (!Number.isFinite(raw) || raw <= 0) return 0
  const fitted = Math.floor(raw * 100) / 100
  return Math.min(input.targetImageHeightMm, fitted)
}
