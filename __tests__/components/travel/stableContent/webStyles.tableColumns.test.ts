import { responsiveStyles } from '@/components/travel/stableContent/webStyles/responsive'

/**
 * #5568: статья 628, таблица из четырёх столбцов: на телефоне рвались шапка и числа
 * («Подъ/ём», «25,/6»). Ширину колонок jsdom не считает, поэтому закреплены правила.
 */
const CLS = 'travel-rich-text'
const WIDE_TABLE = `.${CLS} table:has(tr > :nth-child(3))`

const css = responsiveStyles({} as never, CLS)
const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`)
  expect(start).toBeGreaterThan(css.indexOf('@media (max-width: 768px)'))
  return css.slice(start, css.indexOf('}', start))
}

describe('таблица статьи от трёх столбцов на телефоне (#5568)', () => {
  it('слова и числа в ячейках держат ширину колонки', () => {
    const cells = rule(`${WIDE_TABLE} :is(th, td)`)
    expect(cells).toContain('min-width: 0;')
    // Без отступа целые числа соседних столбцов слипаются: «24,8257».
    expect(cells).toMatch(/padding-inline-end: [1-9]\d*px;/)
    expect(cells).toContain('overflow-wrap: break-word;')
    expect(cells).toContain('word-break: normal;')
  })

  it('не поместившаяся таблица прокручивается внутри себя, а не обрезается', () => {
    const table = rule(WIDE_TABLE)
    expect(table).toContain('display: block;')
    expect(table).toContain('overflow-x: auto;')
  })

  it('под правило попадает только таблица, где в строке есть третья ячейка', () => {
    const table = (cells: string) => {
      const host = document.createElement('div')
      host.innerHTML = `<table><tbody><tr>${cells}</tr></tbody></table>`
      return host.querySelector('tr > :nth-child(3)')
    }
    expect(table('<th scope="row">Вроцлав</th><td>11 PLN</td>')).toBeNull()
    expect(table('<th scope="row">1</th><td>Дьеп</td><td>25,6</td>')).not.toBeNull()
  })
})
