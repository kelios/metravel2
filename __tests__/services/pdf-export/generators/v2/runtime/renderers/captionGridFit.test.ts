import {
  legacyCaptionGridFits,
  gridCaptionBlockMm,
  layoutReadableCaptionPage,
  splitReadableCaptionPages,
} from '@/services/pdf-export/generators/v2/runtime/renderers/captionGridFit'

const width = 160
const height = 201
const gap = 6

describe('caption grid fit (#5404)', () => {
  const photos = [1.6, 0.62, 1.3, 0.48, 1.9, 0.7, 1.15, 0.55, 1.45, 0.8, 1.7, 0.66].map((aspect, index) => ({
    aspect,
    caption: index === 1 ? '02 Łąka i śnieg' : index === 4 ? '05 Длинная русская подпись у кромки озера и тропы' : 'кадр',
  }))

  it('rejects the legacy dense sheet that clips caption cells', () => {
    expect(legacyCaptionGridFits(photos, width, height, gap)).toBe(false)
  })

  it('splits or widens the sheet so every caption cell stays readable', () => {
    const pages = splitReadableCaptionPages(photos, width, height, gap)
    const flat = pages.flatMap((page) => page.rows.flat())
    expect(flat).toHaveLength(photos.length)
    expect(flat.map((photo) => photo.caption)).toEqual(photos.map((photo) => photo.caption))
    for (const page of pages) {
      page.rows.forEach((row, index) => {
        const rowHeight = page.rowHeights[index]
        for (const photo of row) {
          expect(photo.aspect * rowHeight).toBeGreaterThanOrEqual(35.5)
        }
      })
    }
  })
})

// The planner's full-width single-photo fallback must retain positive image
// geometry and budget its actual text width, not discard the planned height.
it('fits an allowed 500-character caption on a narrow portrait using the full page width', () => {
  const photo = {aspect: 0.3, caption: 'W'.repeat(500)}
  expect(layoutReadableCaptionPage([photo], width, height, gap)).toBeNull()
  const [page] = splitReadableCaptionPages([photo], width, height, gap)
  expect(page.fullWidthCaption).toBe(true)
  expect(page.rowHeights[0]).toBeGreaterThan(24)
  expect(page.rowHeights[0] + gridCaptionBlockMm(photo.caption, width)).toBeLessThanOrEqual(height)
})
