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

describe('travel article answer', () => {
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
