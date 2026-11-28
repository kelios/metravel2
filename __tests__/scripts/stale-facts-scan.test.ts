const {
  classify,
  isFreshlyChecked,
  monthsAhead,
  requireOwnArticles,
  scanArticle,
  scoreArticle,
  seasonMonth,
  stripHtml,
} = require('../../scripts/stale-facts-scan')

describe('stale facts scan (#3252)', () => {
  const now = new Date('2026-11-28T12:00:00Z')

  it('finds prices, timetables, dated notes and dated seasonal events, not the word «сезон» in a story', () => {
    expect(classify('Билет стоит 30 zł для взрослых.')).toContain('цена')
    expect(classify('Музей открыт ежедневно 10:00–18:00.')).toContain('расписание')
    expect(classify('Цены актуальны на ноябрь 2026 года, проверьте на сайте.')).toContain('актуальность')
    expect(classify('Ярмарка работает с 22 ноября по 24 декабря.')).toContain('сезон')
    expect(classify('Весна — один из наших любимых сезонов в Кракове.')).toEqual([])
  })

  it('reads text of all article fields without markup', () => {
    expect(stripHtml('<p>Вход&nbsp;<b>20 zł</b></p><p>Дальше</p>')).toBe('Вход 20 zł . Дальше.')
    const facts = scanArticle(
      { description: '<p>Мы гуляли весь день по старому городу.</p><p>Билет в замок стоит 45 zł в 2024 году.</p>', recommendation: '', plus: '', minus: '' },
      now,
      60,
    )
    expect(facts).toHaveLength(1)
    expect(facts[0]).toMatchObject({ field: 'description', kinds: ['цена'], years: ['2024'] })
  })

  it('ranks facts tied to a past year above facts rechecked this year', () => {
    const old = { kinds: ['цена'], years: ['2023'], seasonSoon: false }
    const fresh = { kinds: ['актуальность', 'цена'], years: ['2026'], seasonSoon: false }
    expect(isFreshlyChecked(fresh, 2026)).toBe(true)
    expect(isFreshlyChecked(old, 2026)).toBe(false)
    expect(scoreArticle([old], now)).toBeGreaterThan(scoreArticle([fresh], now))
    expect(scoreArticle([fresh], now)).toBe(0)
    expect(scoreArticle([{ ...fresh, seasonSoon: true }], now)).toBe(1)
  })

  it('raises seasonal facts whose season starts within the window', () => {
    expect(seasonMonth('Рождественская ярмарка с 22 ноября')).toBe(10)
    expect(seasonMonth('Ярмарка к Рождеству')).toBe(11)
    expect(monthsAhead(11, now, 60)).toBe(true)
    expect(monthsAhead(10, now, 60)).toBe(true)
    expect(monthsAhead(5, now, 60)).toBe(false)
    expect(monthsAhead(null, now, 60)).toBe(false)
  })

  it('refuses a green run when no listed article belongs to the author in the detail', () => {
    expect(() => requireOwnArticles({ listed: 350, otherAuthor: 350, failed: 0, userId: 1 })).toThrow(/0 of them by author 1/)
    expect(() => requireOwnArticles({ listed: 350, otherAuthor: 2, failed: 0, userId: 1 })).not.toThrow()
    // Failed reads are the batch check's verdict, not an empty selection.
    expect(() => requireOwnArticles({ listed: 3, otherAuthor: 1, failed: 2, userId: 1 })).not.toThrow()
  })
})
