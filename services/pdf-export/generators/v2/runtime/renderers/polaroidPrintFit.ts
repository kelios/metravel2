const FRAME_PADDING_MM = 1.5
const MIN_CAPTION_MM = 8
const ROTATION_DEG = 2.5
/** Ниже этой высоты фото на листе не читается: лист делится, а не ужимается до нуля. */
const MIN_IMAGE_MM = 36
const CAPTION_CHAR_MM = 2.2
const CAPTION_LINE_MM = 8 * 1.35 * 0.3528

/** Tallest Polaroid caption strip that still shows the full author string. */
export function polaroidCaptionBlockMm(texts: readonly string[], columnWidthMm: number): number {
  const inner = Math.max(12, columnWidthMm - FRAME_PADDING_MM * 2)
  const charsPerLine = Math.max(4, Math.floor(inner / CAPTION_CHAR_MM))
  let tallest = MIN_CAPTION_MM
  for (const text of texts) {
    const lines = Math.max(1, Math.ceil(Math.max(text.length, 1) / charsPerLine))
    tallest = Math.max(tallest, Math.ceil(lines * CAPTION_LINE_MM * 10) / 10)
  }
  return tallest
}

type PolaroidSheet = {
  rows: number
  columns: number
  availableContentHeightMm: number
  contentWidthMm: number
  gapMm: number
  captionMm: number
}

/**
 * Image height left when every Polaroid row, frame and caption is inside the
 * printable body. Rotation is included because the page clips overflow.
 */
function polaroidImageRoomMm(input: PolaroidSheet): number {
  const rows = Math.max(1, input.rows)
  const columns = Math.max(1, input.columns)
  const columnWidth = Math.max(1, (input.contentWidthMm - input.gapMm * (columns - 1)) / columns)
  const radians = (ROTATION_DEG * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const chrome = FRAME_PADDING_MM + input.captionMm
  const gaps = input.gapMm * (rows - 1)
  const fixed = rows * (chrome * cos + columnWidth * sin)
  return Math.floor(((input.availableContentHeightMm - gaps - fixed) / (rows * cos)) * 100) / 100
}

export function polaroidSheetFits(input: PolaroidSheet): boolean {
  return polaroidImageRoomMm(input) >= MIN_IMAGE_MM
}

/** Never below the readable floor: an overfull sheet must be split, not printed without photos. */
export function fitPolaroidImageHeightMm(input: PolaroidSheet & { targetImageHeightMm: number }): number {
  return Math.min(input.targetImageHeightMm, Math.max(MIN_IMAGE_MM, polaroidImageRoomMm(input)))
}
