import { baseStyles } from '@/components/travel/stableContent/webStyles/base'
import { typographyStyles } from '@/components/travel/stableContent/webStyles/typography'

/**
 * #5565: «Бещадски/й», «Карконош/ский» — слова в заголовках строк рвались посреди слога.
 * Ширину таблицы jsdom не считает, поэтому закреплены правила, от которых она зависит.
 */
const CLS = 'travel-rich-text'
const COLORS = {} as never
const ROW_HEADER = `.${CLS} table th[scope="row"]`

const css = typographyStyles(COLORS, CLS)
const phoneStart = css.indexOf('@media (max-width: 768px)')
const common = css.slice(0, phoneStart)
const phone = css.slice(phoneStart, css.indexOf('/* ===== FIGURE IMAGES', phoneStart))

const declarations = (source: string, selector: string) =>
  [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.split(/,\n/).some((item) => item.trim() === selector))
    .map(([, , body]) => body)
    .join('')

describe('заголовки строк таблицы статьи (#5565)', () => {
  it('корень статьи по-прежнему разрешает разрыв длинных адресов', () => {
    expect(baseStyles(COLORS, CLS, `${CLS}--full-width`)).toContain('overflow-wrap: anywhere;')
  })

  it.each([
    ['заголовок строки', ROW_HEADER],
    ['ссылка в заголовке', `${ROW_HEADER} a`],
  ])('%s держит ширину колонки по целому слову', (_name, selector) => {
    const rule = declarations(common, selector)
    expect(rule).toContain('overflow-wrap: break-word;')
    expect(rule).toContain('word-break: normal;')
    expect(rule).not.toMatch(/anywhere|word-break: break-word/)
  })

  it('на телефоне колонка ограничена, по слогам переносятся только длинные слова', () => {
    expect(phoneStart).toBeGreaterThan(0)
    const rule = declarations(phone, ROW_HEADER)
    expect(rule).toContain('max-width: min(9.4em, 50vw);')
    expect(rule).toContain('hyphenate-limit-chars: 15 4 4;')
    // Без порога длины `hyphens: auto` снова сжимает колонку до слога.
    expect(phone).toMatch(/@supports \(hyphenate-limit-chars: 15 4 4\) \{[^}]*hyphens: auto;/)
    expect(common).not.toContain('hyphens: auto;')
  })
})
