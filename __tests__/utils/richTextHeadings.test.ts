import { normalizeTravelArticleHeadings } from '@/utils/richTextHeadings'
import { prepareStableContentHtml } from '@/components/travel/stableContent/htmlTransform'

const article = '<p><a href="#гора-задзерна">Гора Задзерна</a></p>' +
  '<h2 id="гора-задзерна"><br></h2><p>Между якорями</p>' +
  '<h2 id="гора-задзерна"><span id="legacy-summit"></span>Гора Задзерна</h2>' +
  '<h3 id="skala">Скала</h3><h3 id="skala"> &nbsp;<br/> </h3>' +
  '<h2 id="unique-anchor"><br></h2>'

describe('public article heading display (#3593)', () => {
  it.each([true, false])('omits empty visual spacers without altering named sections, sanitized=%s (#4062)', serverSanitized => {
    const input = '<h2><strong>Усадьба Альбертин в Слониме</strong></h2><h2><br /></h2>' +
      '<h2>Усадьба Котлубаев в Ястрембеле</h2><h2> &nbsp;<br> </h2>' +
      '<h2>Дворец Рдултовских начала XIX века</h2><h2><br /></h2><h2>Усадьба Гартингов</h2>'
    const result = prepareStableContentHtml(input, { serverSanitized })
    expect(result.match(/<h2\b[^>]*>/g)).toHaveLength(4)
    expect(result.replace(/<[^>]+>/g, '')).toBe(
      'Усадьба Альбертин в СлонимеУсадьба Котлубаев в ЯстрембелеДворец Рдултовских начала XIX векаУсадьба Гартингов',
    )
  })

  it('only removes whitespace and bare BR, preserving headings with semantic elements or attributes', () => {
    const keep = '<h2><img src="/image.jpg" alt="Раздел"></h2><h2><a id="bookmark"></a></h2>' +
      '<h2 role="heading"><br></h2><h2 id="spacer"><br></h2>' +
      '<h3 aria-label="Раздел"><br></h3><h3><br class="separator"></h3>'
    expect(normalizeTravelArticleHeadings('<h2> &#160; &#xA0; <br/></h2>' + keep + '<h4></h4>')).toBe(keep)
  })

  it('removes only empty duplicates and preserves links and unique named anchors', () => {
    const result = normalizeTravelArticleHeadings(article)
    expect(result).not.toContain('<h2 id="гора-задзерна"><br>')
    expect(result).not.toContain('<h3 id="skala"> &nbsp;')
    expect(result).toContain('<a href="#гора-задзерна">')
    expect(result).toContain('<h2 id="гора-задзерна"><span id="legacy-summit"></span>Гора Задзерна</h2>')
    expect(result).toContain('<h3 id="skala">Скала</h3>')
    expect(result).toContain('<h2 id="unique-anchor"><br></h2>')
    expect(normalizeTravelArticleHeadings(result)).toBe(result)
  })

  it.each([
    '<h2 id="summit" hidden>Недоступный заголовок</h2>',
    '<div inert><h2 id="summit">Недоступный заголовок</h2></div>',
    '<h2 id="summit"><span aria-hidden="true">Скрытый текст</span></h2>',
    '<h2 id="summit"><script>not a heading</script></h2>',
    '<h2 id="summit"><svg><text>Не заголовок</text></svg></h2>',
  ])('does not drop the only plain target when the other heading is not readable', hidden => {
    const input = '<h2 id="summit"><br></h2>' + hidden
    expect(normalizeTravelArticleHeadings(input)).toBe(input)
  })

  it('preserves empty headings that carry their own focus and accessible name', () => {
    const input = '<h2 id="summit" tabindex="0" aria-label="Ранний ориентир"><br></h2>' +
      '<h2 id="summit">Гора</h2>'
    expect(normalizeTravelArticleHeadings(input)).toBe(input)
  })

  it.each([true, false])('does not reintroduce the duplicate after hydration, sanitized=%s', serverSanitized => {
    const result = prepareStableContentHtml(article, { serverSanitized })
    expect(result.match(/id="гора-задзерна"/g)).toHaveLength(1)
    expect(result).toContain('Гора Задзерна</h2>')
  })
})
