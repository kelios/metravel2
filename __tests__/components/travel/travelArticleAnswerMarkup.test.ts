import { splitTravelArticleAnswer } from '@/components/travel/details/travelArticleAnswerMarkup'
import { prepareStableContentHtml } from '@/components/travel/stableContent/htmlTransform'
import { guardServerSafeHtml } from '@/utils/serverSafeHtml'
import { sanitizeRichText } from '@/utils/sanitizeRichText'

const body = '<p>Рассказ</p><p><img src="/gallery/route.jpg" alt="Фото маршрута" /></p>'
const walk = '<div class="travel-article-answer">' +
  '<p class="travel-article-answer-time">30&nbsp;минут</p>' +
  '<p class="travel-article-answer-distance">2 км</p>' +
  '<p class="travel-article-answer-start">Парковка &amp; озеро</p>' +
  '<p class="travel-article-answer-dog">На поводке</p></div>'

const choices = '<div class="travel-article-answer"><ul>' +
  '<li><a href="#travel-answer-bay">Бухта</a></li>' +
  '<li><a href="#travel-answer-river">Река</a></li>' +
  '<li><a href="#travel-answer-hill">Холм</a></li>' +
  '</ul><p class="travel-article-answer-note">Расстояния по дороге.</p></div>'
const headings =
  '<h3 id="travel-answer-bay"><span id="бухта"></span>Бухта</h3>' +
  '<h2 id="travel-answer-river">Река</h2>' +
  '<h2 id="travel-answer-hill">Холм</h2>'

const facts = '<div class="travel-article-answer"><table><tbody>' +
  '<tr><th scope="row">Вроцлав</th><td>20 ноября 2026 – 7 января 2027, Рынок.</td></tr>' +
  '<tr><th scope="row">Билеты</th><td>11 PLN. Перед выездом проверьте <a href="https://tpn.gov.pl/wstep-do-parku">цены TPN</a>.</td></tr>' +
  '<tr><th scope="row">Связь</th><td>По телефону <a href="tel:+375173538739">+375 17 353 87 39</a></td></tr>' +
  '</tbody></table></div>'

describe('travel article answer', () => {
  it('lifts an authored facts table with its source links and keeps the narrative', () => {
    expect(splitTravelArticleAnswer(facts + body)).toEqual({
      answer: {
        kind: 'facts',
        rows: [
          { label: 'Вроцлав', value: [{ text: '20 ноября 2026 – 7 января 2027, Рынок.' }] },
          {
            label: 'Билеты',
            value: [
              { text: '11 PLN. Перед выездом проверьте ' },
              { text: 'цены TPN', href: 'https://tpn.gov.pl/wstep-do-parku' },
              { text: '.' },
            ],
          },
          {
            label: 'Связь',
            value: [{ text: 'По телефону ' }, { text: '+375 17 353 87 39', href: 'tel:+375173538739' }],
          },
        ],
      },
      body,
    })
  })

  it('keeps a facts table through the public and legacy sanitizers', () => {
    const server = splitTravelArticleAnswer(guardServerSafeHtml(facts + body))?.answer
    expect(server?.kind === 'facts' && server.rows[2].value[1]).toEqual({ text: '+375 17 353 87 39', href: 'tel:+375173538739' })
    // #5520: the client sanitizer stands on the write path, so it keeps tel: like the backend.
    const legacy = splitTravelArticleAnswer(sanitizeRichText(facts + body))?.answer
    expect(legacy?.kind === 'facts' && legacy.rows[2].value[1]).toEqual({ text: '+375 17 353 87 39', href: 'tel:+375173538739' })
  })

  it('keeps the spaces between cell links and drops the padding of a formatted cell', () => {
    const cell = '<td>\n  Тел.: <a href="tel:+375291111111">+375 29 111</a> ' +
      '<a href="tel:+375292222222">+375 29 222</a>&nbsp;<a href="https://a.by">сайт</a>\n</td>'
    const answer = splitTravelArticleAnswer(facts.replace(/<td>По телефону[\s\S]*?<\/td>/, cell) + body)?.answer
    expect(answer?.kind === 'facts' && answer.rows[2].value).toEqual([
      { text: 'Тел.: ' },
      { text: '+375 29 111', href: 'tel:+375291111111' },
      { text: ' ' },
      { text: '+375 29 222', href: 'tel:+375292222222' },
      { text: ' ' },
      { text: 'сайт', href: 'https://a.by' },
    ])
  })

  it.each([
    ['javascript:alert(1)'],
    ['/travels/other'],
    ['//evil.example/'],
  ])('shows a cell link to %s as its words', (href) => {
    const answer = splitTravelArticleAnswer(facts.replace('https://tpn.gov.pl/wstep-do-parku', href) + body)?.answer
    expect(answer?.kind === 'facts' && answer.rows[1].value[1]).toEqual({ text: 'цены TPN' })
  })

  it.each([
    ['one row', facts.replace(/<tr><th scope="row">Билеты[\s\S]*<\/tr>/, '')],
    ['thirteen rows', facts.replace('<tbody>', '<tbody>' + '<tr><th>Ещё</th><td>Факт</td></tr>'.repeat(10))],
    ['a link without words', facts.replace('>цены TPN<', '><')],
    ['an image in a cell', facts.replace('Рынок.', 'Рынок.<img src="/x.jpg" />')],
    ['a row without a label', facts.replace('<th scope="row">Вроцлав</th>', '')],
    ['an empty value', facts.replace('20 ноября 2026 – 7 января 2027, Рынок.', ' ')],
  ])('keeps the facts table in the narrative when it has %s', (_reason, html) => {
    expect(splitTravelArticleAnswer(html + body)).toBeNull()
  })

  it('extracts four editorial facts as plain text and leaves the article markup intact', () => {
    expect(splitTravelArticleAnswer(walk + body)).toEqual({
      answer: {
        kind: 'walk',
        facts: [
          { field: 'time', text: '30 минут' },
          { field: 'distance', text: '2 км' },
          { field: 'start', text: 'Парковка & озеро' },
          { field: 'dog', text: 'На поводке' },
        ],
      },
      body,
    })
  })

  it('preserves the article answer through the public and legacy sanitizers', () => {
    const raw = choices.replace('<ul>', '<ul onclick="bad()">') + body + headings
    for (const html of [guardServerSafeHtml(raw), sanitizeRichText(raw)]) {
      expect(html).not.toContain('onclick')
      expect(splitTravelArticleAnswer(html)?.answer).toEqual({
        kind: 'collection',
        choices: [
          { id: 'travel-answer-bay', text: 'Бухта' },
          { id: 'travel-answer-river', text: 'Река' },
          { id: 'travel-answer-hill', text: 'Холм' },
        ],
        note: 'Расстояния по дороге.',
      })
    }
  })

  it.each([true, false])('keeps h2 and h3 anchors in the complete body, serverSanitized=%s', (serverSanitized) => {
    const split = splitTravelArticleAnswer(choices + body + headings)
    expect(split?.body).toBe(body + headings)
    const renderedBody = prepareStableContentHtml(split!.body, { serverSanitized })
    expect(renderedBody).toContain('<h3 id="travel-answer-bay">')
    expect(renderedBody).toContain('<span id="бухта"></span>')
    expect(renderedBody).toContain('<h2 id="travel-answer-river">')
    expect(renderedBody).toContain('<h2 id="travel-answer-hill">')
    expect(renderedBody).toContain('Фото маршрута')
  })

  it.each([
    ['no answer', body],
    ['answer later in the narrative', body + walk],
    ['nested answer', `<blockquote>${walk}</blockquote>${body}`],
    ['missing fact', walk.replace('travel-article-answer-dog', 'unknown') + body],
    ['extra non-fact markup', walk.replace('</div>', '<img src="/gallery/other.jpg" /></div>') + body],
    ['a missing target', choices + body + headings.replace('id="travel-answer-river"', '')],
    ['a duplicate target', choices + body + headings + '<p id="travel-answer-river">Дубль</p>'],
    ['non-local link', choices.replace('#travel-answer-bay', 'https://metravel.by/#travel-answer-bay') + body + headings],
    ['target is outside a heading', choices + body + headings.replaceAll('h3', 'p')],
  ])('keeps the original narrative when it has %s', (_reason, html) => {
    expect(splitTravelArticleAnswer(html)).toBeNull()
  })
})
