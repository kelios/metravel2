import { buttonLabelGlyphWidth } from '@/constants/buttonLabelGlyphWidths'

// Exact original #5313 calibration, retained as an independent fixture so
// extracting the data cannot alter any measured width.
const ORIGINAL_GLYPH_WIDTH_CLASSES: ReadonlyArray<readonly [number, string]> = [
  [0.275, 'ijlії'],
  [0.3, 'I'],
  [0.325, '\',./:;ІЇ’ʼ\u00A0'],
  [0.35, '!ł'],
  [0.4, 'ft'],
  [0.425, '()r'],
  [0.475, '-гґ'],
  [0.5, '1'],
  [0.525, 'т'],
  [0.55, '"?szśźżзь'],
  [0.575, 'JackvxyąćŁвкхэя'],
  [0.6, 'FLeoóęГаелсучъёєўҐ'],
  [0.625, '27EghnpquĘńЁЕбийноп–'],
  [0.65, '+35PTbdЎЗТУрц'],
  [0.675, '04689BRSZŚŹŻБРЬд'],
  [0.7, 'KVY«»ВКЯ'],
  [0.725, '&ACXĄĆАХЧ'],
  [0.75, 'DGNUŃЄЛСЪЭ'],
  [0.775, 'HOQÓИЙНП'],
  [0.8, 'ДОЦмфы'],
  [0.825, 'w'],
  [0.85, 'жю'],
  [0.875, 'Фш'],
  [0.9, 'MМщ—…'],
  [0.925, '@m'],
  [0.95, 'Ы'],
  [1, '%WШ'],
  [1.025, 'ЖЩ'],
  [1.05, 'Ю'],
];

describe('#5313 button font calibration data', () => {
  it('preserves the original width of every calibrated glyph', () => {
    const expected = new Map<string, number>()
    for (const [width, chars] of ORIGINAL_GLYPH_WIDTH_CLASSES) {
      for (const char of chars) expected.set(char, width)
    }
    for (const [glyph, width] of expected) {
      expect(buttonLabelGlyphWidth(glyph)).toBe(width)
    }
    expect(expected.size).toBeGreaterThan(100)
  })

  it('keeps the conservative unknown-glyph fallback and nonbreaking-space width', () => {
    for (const glyph of ['漢', '🙂', '\u0301', '']) expect(buttonLabelGlyphWidth(glyph)).toBe(1.2)
    expect(buttonLabelGlyphWidth('\u00A0')).toBe(0.325)
  })
})
