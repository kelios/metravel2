/**
 * Calibration data for native system-font button labels, not UI copy.
 * The glyph groups are individual characters with measured numeric width
 * ratios (including punctuation and non-breaking spaces); they are never
 * rendered, translated, or used as accessibility text.
 */
/**
 * Ширина знака полужирной подписи в долях кегля. Снято с настоящей кнопки (SF, 600,
 * 14 px; RU/BE/UK/PL/EN) и округлено вверх до 0,025: оценка слова шире настоящей на
 * 0,5–4 % (в среднем 2 %) и покрывает Roboto, который на тех же словах уже (139 против
 * 146 px у «Зарегистрироваться»). Ошибка вниз рвёт слово посередине, вверх — раньше
 * переносит кнопку: при запасе 5 % пара «Зарегистрироваться / Войти» уже не помещалась
 * в ряд 246 px. Незнакомый знак считается самым широким.
 */
const GLYPH_WIDTH_CLASSES: ReadonlyArray<readonly [number, string]> = [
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
const UNKNOWN_GLYPH_WIDTH = 1.2;

let glyphWidths: Map<string, number> | null = null;
export const buttonLabelGlyphWidth = (char: string): number => {
  if (!glyphWidths) {
    glyphWidths = new Map();
    for (const [width, chars] of GLYPH_WIDTH_CLASSES) for (const glyph of chars) glyphWidths.set(glyph, width);
  }
  return glyphWidths.get(char) ?? UNKNOWN_GLYPH_WIDTH;
};
