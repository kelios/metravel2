import { baseStyles } from '@/components/travel/stableContent/webStyles/base'
import { typographyStyles } from '@/components/travel/stableContent/webStyles/typography'
import {
  TRAVEL_FIRST_SCREEN_STYLES,
  TRAVEL_SLIDER_CAPTION_ATTR,
} from '@/components/travel/details/travelFirstScreenLayout'

/**
 * #3513: читаемость тела статьи. Текст был серым `textMuted`, заголовки — с
 * дисплейными межстрочными 1.14/1.19, подписи — мелким серым курсивом. Инвариант
 * закреплён на самой таблице стилей: в headless-превью RN-Web ширины схлопываются.
 */
const COLORS = {
  text: 'TEXT',
  textMuted: 'MUTED',
  primary: 'PRIMARY',
  primaryText: 'PRIMARY_TEXT',
  focusStrong: 'FOCUS',
  border: 'BORDER',
  borderLight: 'BORDER_LIGHT',
  surface: 'SURFACE',
  backgroundSecondary: 'BG2',
} as never

const CLS = 'travel-rich-text'
// Последнее объявление селектора — собственное правило, а не общий список `h1, h2, h3 {`.
const rule = (css: string, selector: string) => {
  const start = css.lastIndexOf(`${selector} {`)
  expect(start).toBeGreaterThanOrEqual(0)
  return css.slice(start, css.indexOf('}', start))
}

describe('читаемость тела статьи (#3513)', () => {
  const base = baseStyles(COLORS, CLS, `${CLS}--full-width`)
  const typography = typographyStyles(COLORS, CLS)

  it('основной текст и цитата — цветом text темы, а не приглушённым', () => {
    expect(rule(base, `.${CLS}`)).toContain('color: TEXT;')
    expect(rule(typography, `.${CLS} blockquote`)).toContain('color: TEXT;')
    expect(rule(base, `.${CLS}`)).not.toContain('MUTED')
  })

  it('заголовки не сжаты: межстрочный h2 ≥ 1.25, h3 ≥ 1.3, мягкий трекинг', () => {
    expect(rule(base, `.${CLS} h2`)).toContain('line-height: 1.25;')
    expect(rule(base, `.${CLS} h3`)).toContain('line-height: 1.3;')
    expect(base).toContain('letter-spacing: -0.01em;')
    expect(base).not.toContain('-0.022em')
  })

  it('подпись к фото в теле — прямым шрифтом читаемого размера', () => {
    const figcaption = rule(typography, `.${CLS} figcaption`)
    expect(figcaption).toContain('font-style: normal;')
    expect(figcaption).toContain('font-size: 15px;')
    expect(figcaption).toContain('color: TEXT;')
  })

  it('подпись галереи на телефоне — 15 px цветом текста, служебный счётчик остаётся мелким', () => {
    const caption = `[${TRAVEL_SLIDER_CAPTION_ATTR}="text"]`
    const line = TRAVEL_FIRST_SCREEN_STYLES.split('\n').find((row) => row.startsWith(caption))
    expect(line).toContain('font:400 15px/21px')
    expect(line).toContain('color:var(--color-text)')
    expect(line).not.toContain('italic')
  })
  it('ссылка в тексте подчёркнута всегда, а не только при наведении (#3528)', () => {
    const link = rule(typography, `.${CLS} a`)
    expect(link).toContain('text-decoration: underline;')
    expect(link).toContain('color: PRIMARY_TEXT;')
    expect(link).not.toContain('text-decoration: none;')
    expect(rule(typography, `.${CLS} a:has(img)`)).toContain('text-decoration: none;')
  })
})
