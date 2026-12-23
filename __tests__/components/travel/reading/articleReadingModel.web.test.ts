/** @jest-environment jsdom */
import { publicArticleReadingTarget } from '@/components/travel/reading/articleReadingPublicPath'
import { articleScrollOwner, currentReadingHeading, findArticleMatches, readReadingHeading, readingOwner,
  saveReadingHeading, scrollReadingTarget, visibleArticleHeadings } from '@/components/travel/reading/articleReadingModel.web'

describe('published article semantic reading navigation', () => {
  function body(html: string) {
    const element = document.createElement('article')
    // Synthetic author DOM (not a production rich-text sink).
    element.innerHTML = html
    document.body.appendChild(element)
    return element
  }
  afterEach(() => { document.body.replaceChildren(); window.localStorage.clear(); jest.restoreAllMocks() })

  it('uses literal unicode folding across inline visible text, excluding attributes and hidden descendants', () => {
    const element = body('<h2>Łódź</h2><p>Кра<span>каў</span> [a.b] café <span hidden>SECRET</span><span style="display:none">OTHER</span></p>'
      + '<p aria-hidden="true">SECRET</p><p data-private>SECRET</p><p title="SECRET">ordinary</p><details><summary>Open</summary>SECRET</details>'
      + '<p>c<span hidden>SECRET</span>afé</p>')
    expect(findArticleMatches(element, 'lodz')).toHaveLength(1)
    expect(findArticleMatches(element, 'КРАКАУ')).toHaveLength(1)
    expect(findArticleMatches(element, '[a.b]')).toHaveLength(1)
    expect(findArticleMatches(element, 'a.*b')).toHaveLength(0)
    expect(findArticleMatches(element, 'cafe')).toHaveLength(2)
    expect(findArticleMatches(element, 'secret')).toHaveLength(0)
    expect(findArticleMatches(element, 'other')).toHaveLength(0)
    expect(findArticleMatches(element, 'cafe').map(match => match.snippet).join(' ')).not.toContain('SECRET')
    expect(findArticleMatches(element, 'кракау')[0].start).not.toBe(findArticleMatches(element, 'кракау')[0].end)
    expect(visibleArticleHeadings(element).map(heading => heading.label)).toEqual(['Łódź'])
  })

  it('keeps bounded, exact owner/article/locale/revision records; never saves heading text or queries', () => {
    const now = 100_000
    const base = { owner: 'guest', article: 1, locale: 'ru:ru', revision: 'abc-def' }
    expect(readingOwner(false, false, null)).toBeNull()
    expect(readingOwner(true, true, null)).toBeNull()
    expect(readingOwner(true, false, null)).toBe('guest')
    expect(readingOwner(true, false, '42')).toBeNull()
    expect(readingOwner(true, true, '42')).toBe('user:42')
    saveReadingHeading(window.localStorage, base, '1:some-hash', now)
    saveReadingHeading(window.localStorage, { ...base, owner: 'user:42' }, '2:other-hash', now)
    expect(readReadingHeading(window.localStorage, base, now)).toBe('1:some-hash')
    expect(readReadingHeading(window.localStorage, { ...base, owner: 'user:42' }, now)).toBe('2:other-hash')
    for (const change of [{ owner: 'user:99' }, { article: 2 }, { locale: 'pl:ru' }, { revision: 'abc-other' }, { locale: 'ru:und' }]) {
      expect(readReadingHeading(window.localStorage, { ...base, ...change }, now)).toBeNull()
    }
    const element = body('<h2>one</h2><h2>two</h2>')
    expect(visibleArticleHeadings(element).some(heading => heading.key === '1:some-hash')).toBe(false)
    saveReadingHeading(window.localStorage, { ...base, locale: 'ru:und' }, '3:unknown-hash', now)
    expect(readReadingHeading(window.localStorage, { ...base, locale: 'ru:und' }, now)).toBe('3:unknown-hash')
    expect(readReadingHeading(window.localStorage, base, now)).toBe('1:some-hash')
    saveReadingHeading(window.localStorage, base, 'raw search text', now)
    expect(readReadingHeading(window.localStorage, base, now)).toBe('1:some-hash')
    expect(window.localStorage.getItem('metravel.article-reading.v1')).not.toContain('raw search text')
    for (let article = 3; article < 100; article++) saveReadingHeading(window.localStorage, { ...base, article }, '0:a-b', now)
    expect(JSON.parse(window.localStorage.getItem('metravel.article-reading.v1')!)).toHaveLength(64)
    expect(readReadingHeading(window.localStorage, base, now)).toBeNull()
  })

  it('requires exact canonical public slug and noncontradictory publication flags', () => {
    const travel = { id: 8, slug: 'public-story', publication_status: 'published' as const, publish: true, moderation: true }
    expect(publicArticleReadingTarget(travel, '/travels/public-story')).toEqual({ articleId:8,path:'/travels/public-story' })
    expect(publicArticleReadingTarget(travel, '/travels/8')).toBeUndefined()
    expect(publicArticleReadingTarget({ ...travel, slug:'8' }, '/travels/8')).toBeUndefined()
    expect(publicArticleReadingTarget({ ...travel, publish:false }, '/travels/public-story')).toBeUndefined()
    expect(publicArticleReadingTarget({ ...travel, moderation:false }, '/travels/public-story')).toBeUndefined()
    expect(publicArticleReadingTarget({ ...travel, publication_status:'draft' }, '/travels/public-story')).toBeUndefined()
  })

  it('distinguishes heading occurrences and moves the actual scroll owner without touching URL', () => {
    const element = body('<h2>Start</h2><p>text</p><h2>Start</h2>')
    const owner = document.createElement('div')
    owner.style.overflowY = 'scroll'
    document.body.appendChild(owner)
    owner.appendChild(element)
    Object.defineProperties(owner, { scrollHeight: { value: 1000 }, clientHeight: { value: 500 } })
    owner.scrollTop = 300
    const bounds = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) })
    jest.spyOn(owner, 'getBoundingClientRect').mockReturnValue(bounds(20, 520))
    jest.spyOn(element, 'getBoundingClientRect').mockReturnValue(bounds(-300, 1800))
    const headings = visibleArticleHeadings(element)
    expect(headings[0].key).not.toBe(headings[1].key)
    jest.spyOn(headings[0].element, 'getBoundingClientRect').mockReturnValue(bounds(-10, 10))
    jest.spyOn(headings[1].element, 'getBoundingClientRect').mockReturnValue(bounds(400, 440))
    const scroll = jest.fn((options: { y?: number }) => { owner.scrollTop = options.y ?? 0 })
    owner.scrollTo = scroll as unknown as typeof owner.scrollTo
    const href = window.location.href
    expect(articleScrollOwner(element)).toBe(owner)
    expect(currentReadingHeading(element, headings)?.key).toBe(headings[0].key)
    expect(scrollReadingTarget(element, headings[1].element)).toBe(true)
    // Requested 552, but this particular nested owner ends at scrollTop 500.
    expect(owner.scrollTop).toBe(500)
    expect(scroll).not.toHaveBeenCalled()
    const match = findArticleMatches(element, 'text')[0]
    const range = document.createRange()
    Object.defineProperty(range, 'getBoundingClientRect', { value: () => bounds(100, 120) })
    jest.spyOn(document, 'createRange').mockReturnValueOnce(range)
    expect(scrollReadingTarget(element, match)).toBe(true)
    expect(owner.scrollTop).toBe(452)
    expect(scroll).not.toHaveBeenCalled()
    expect(scrollReadingTarget(element, headings[0].element)).toBe(true)
    expect(owner.scrollTop).toBe(294)
    expect(window.location.href).toBe(href)
    element.removeChild(headings[1].element)
    expect(scrollReadingTarget(element, headings[1].element)).toBe(false)
  })
})
