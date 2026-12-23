import { fitPolaroidImageHeightMm, polaroidCaptionBlockMm } from '@/services/pdf-export/generators/v2/runtime/renderers/polaroidPrintFit'

const availableMm = 285 - 25 * 2 - 14 - 16 - 4
const contentWidthMm = 210 - 25 * 2

describe('polaroid A4 fit (#5405)', () => {
  it('shrinks a four-photo sheet so the second row stays inside the printable body', () => {
    const captionMm = polaroidCaptionBlockMm(['02 Łąka i śnieg', 'Доўгі подпіс', 'Підпис', 'Caption'], (contentWidthMm - 6) / 2)
    const height = fitPolaroidImageHeightMm({
      rows: 2,
      columns: 2,
      availableContentHeightMm: availableMm,
      contentWidthMm,
      gapMm: 6,
      captionMm,
      targetImageHeightMm: 130,
    })
    const radians = (2.5 * Math.PI) / 180
    const columnWidth = (contentWidthMm - 6) / 2
    const card = 1.5 + height + captionMm
    const row = card * Math.cos(radians) + columnWidth * Math.sin(radians)
    expect(height).toBeGreaterThan(40)
    expect(height).toBeLessThan(97)
    expect(2 * row + 6).toBeLessThanOrEqual(availableMm + 0.05)
  })

  it.each([1, 2, 5])('keeps %i polaroids inside the same A4 budget', (count) => {
    const columns = count === 1 ? 1 : 2
    const rows = Math.ceil(count / columns)
    const captionMm = polaroidCaptionBlockMm(['Коротко', ''], (contentWidthMm - 6 * (columns - 1)) / columns)
    const height = fitPolaroidImageHeightMm({
      rows,
      columns,
      availableContentHeightMm: availableMm,
      contentWidthMm,
      gapMm: 6,
      captionMm,
      targetImageHeightMm: count === 1 ? 210 : count === 2 ? 175 : 110,
    })
    expect(height).toBeGreaterThan(36)
  })

  it('grows the caption strip for a long author line instead of keeping 8mm', () => {
    const text = 'Довгий український підпис '.repeat(8).trim()
    expect(polaroidCaptionBlockMm([text], 70)).toBeGreaterThan(8)
    expect(polaroidCaptionBlockMm(['Коротко'], 70)).toBe(8)
    expect(polaroidCaptionBlockMm([''], 70)).toBe(8)
  })
})
