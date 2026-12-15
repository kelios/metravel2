const {
  EXPERIMENT,
  buildAuthUrl,
  classifyLine,
  experimentValues,
  extractCode,
  lineStats,
  median,
  medianRaw,
  netFromFollowsAndUnfollows,
  ratePct,
  snapshotGrowth,
  windowDays,
  parseArgs,
  pickLeaderAndOutsider,
  previousWeekWindow,
  renderMarkdown,
  toWarsawHours,
} = require('../../scripts/instagram-insights')

describe('instagram-insights', () => {
  it('takes the previous Monday–Sunday as the default window', () => {
    expect(previousWeekWindow(new Date('2026-10-05T07:00:00Z'))).toEqual({ since: '2026-09-28', until: '2026-10-04' })
    expect(previousWeekWindow(new Date('2026-10-11T22:00:00Z'))).toEqual({ since: '2026-09-28', until: '2026-10-04' })
  })

  it('names a leader only when it doubles the median', () => {
    expect(median([316, 739, 580])).toBe(580)
    const week = [
      { id: 'a', views: 739 },
      { id: 'b', views: 580 },
      { id: 'c', views: 316 },
    ]
    expect(pickLeaderAndOutsider(week)).toMatchObject({ median: 580, leader: null, outsider: { id: 'c' } })
    expect(pickLeaderAndOutsider([...week, { id: 'd', views: 1400 }]).leader).toMatchObject({ id: 'd' })
  })

  it('rejects malformed dates', () => {
    expect(() => parseArgs(['--since', '05.10.2026'])).toThrow('YYYY-MM-DD')
    expect(parseArgs(['--since', '2026-09-28', '--until', '2026-10-04'])).toMatchObject({ since: '2026-09-28' })
  })

  it('prints missing metrics as «нет данных» and zero story views as 0%', () => {
    const md = renderMarkdown({
      window: { since: '2026-09-28', until: '2026-10-04' },
      profile: { username: 'metravelby', followers_count: 7098 },
      account: { views: 1774, website_clicks: null },
      breakdowns: { follow_type: { FOLLOWER: 71 }, media_product_type: { REELS: 100 } },
      audience: { country: [], city: [] },
      media: [],
      errors: { 'account.website_clicks': 'refused' },
    })
    expect(md).toContain('| Клики на внешнюю ссылку | нет данных |')
    expect(md).toContain('| Доля историй в просмотрах | 0% |')
    expect(md).toContain('| Доля подписчиков в просмотрах | 71% |')
    expect(md).toContain('- account.website_clicks: refused')
  })

  it('builds the consent address and reads the code back from the redirect', () => {
    const url = new URL(buildAuthUrl({ appId: '42', redirectUri: 'https://metravel.by/cb/' }))
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('scope')).toContain('instagram_manage_insights')
    expect(extractCode('https://metravel.by/cb/?code=AQx-1_y#_=_\n')).toBe('AQx-1_y')
    expect(extractCode(' AQx-1_y ')).toBe('AQx-1_y')
    expect(extractCode('Instagram oauth callback\nGET /api/cb/?code=AQx-1_y\nHTTP 400 Bad Request')).toBe('AQx-1_y')
    expect(() => extractCode('https://metravel.by/cb/?error=access_denied')).toThrow('no ?code=')
  })

  it('re-keys Pacific-day hours of online followers to Warsaw hours', () => {
    // the day ending 2026-10-03T07:00Z starts at 09:00 Warsaw (CEST) on 02.10
    expect(toWarsawHours({ end_time: '2026-10-03T07:00:00+0000', value: { 0: 5, 15: 9 } })).toEqual({ 9: 5, 0: 9 })
    expect(toWarsawHours(undefined)).toBeNull()
  })

  describe('growth metrics (audit 2026-11, section 4)', () => {
    const window = { since: '2026-11-21', until: '2026-11-27' }
    const media = [
      { id: 'c1', timestamp: '2026-11-21T10:00:00+0000', media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', permalink: 'https://i/c1', caption: 'Карусель один', views: 900, reach: 400, saved: 2, shares: 1, follows: 3, profile_visits: 12 },
      { id: 'c2', timestamp: '2026-11-23T10:00:00+0000', media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', permalink: 'https://i/c2', caption: 'Карусель два', views: 2000, reach: 1000, saved: 20, shares: 15, follows: null, profile_visits: null },
      { id: 'r1', timestamp: '2026-11-22T10:00:00+0000', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://i/r1', caption: 'Ролик один', views: 1500, reach: 600, saved: 1, shares: 3, ig_reels_avg_watch_time: 7450 },
      { id: 'r2', timestamp: '2026-11-24T10:00:00+0000', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://i/r2', caption: 'Ролик два', views: 4000, reach: 2000, saved: 0, shares: 10, ig_reels_avg_watch_time: null },
    ]

    it('computes rates without rounding and refuses a zero reach', () => {
      expect(ratePct(2, 400)).toBe(0.5)
      expect(ratePct(2, 0)).toBeNull()
      expect(ratePct(null, 400)).toBeNull()
      expect(medianRaw([0.5, 2])).toBe(1.25)
      expect(windowDays(window)).toBe(7)
    })

    it('reads net growth from follows_and_unfollows and leaves an empty answer unknown', () => {
      expect(netFromFollowsAndUnfollows({ FOLLOWER: 41, NON_FOLLOWER: 18 })).toEqual({
        source: 'follows_and_unfollows',
        follows: 41,
        unfollows: 18,
        net: 23,
      })
      expect(netFromFollowsAndUnfollows({})).toBeNull()
      expect(netFromFollowsAndUnfollows(null)).toBeNull()
    })

    it('takes the snapshot closest to the window start for the fallback growth', () => {
      const snaps = [
        { fetched_at: '2026-11-01T06:00:00Z', profile: { followers_count: 7056 } },
        { fetched_at: '2026-11-22T08:00:00Z', profile: { followers_count: 7030 } },
        { fetched_at: '2026-11-28T20:00:00Z', profile: { followers_count: 7015 } }, // after the window end
        { fetched_at: '2026-11-20T08:00:00Z', profile: {} }, // no followers_count
      ]
      const g = snapshotGrowth(snaps, window, { followers_count: 7015, fetched_at: '2026-11-29T08:00:00Z' })
      expect(g).toMatchObject({ source: 'snapshots', from: '2026-11-22', to: '2026-11-29', net: -15, span_days: 7 })
      expect(snapshotGrowth([], window, { followers_count: 7015, fetched_at: '2026-11-29T08:00:00Z' })).toBeNull()
    })

    it('fills the experiment values from the fixtures', () => {
      const v = experimentValues({
        window,
        account: { views: 10000 },
        breakdowns: { follow_type: { FOLLOWER: 80, NON_FOLLOWER: 20 }, media_product_type: { REEL: 60 } },
        media,
        growth: { source: 'snapshots', net: -20, span_days: 14 },
      })
      expect(v.nonFollowerViews.value).toBe(2000)
      expect(v.nonFollowerShare.value).toBe(20)
      expect(v.netFollowers).toEqual({ value: -20, weekly: -10 })
      expect(v.reelReachMedian.value).toBe(1300)
      expect(v.carouselSaveRateMedian.value).toBe(1.25) // 0.5 % and 2 %
      expect(v.bestShareRate.value).toBe(1.5)
      expect(v.storyShare.value).toBe(0)
      const empty = experimentValues({ window, account: { views: 10000 }, breakdowns: { follow_type: {}, media_product_type: {} }, media, growth: null })
      expect(empty.nonFollowerShare.value).toBeNull()
      expect(empty.storyShare.value).toBeNull()
      expect(empty.nonFollowerViews.value).toBeNull()
      const none = experimentValues({ window, account: {}, breakdowns: { follow_type: null, media_product_type: null }, media: [], growth: null })
      expect(Object.values(none).filter((x) => typeof x === 'object').every((x) => x.value == null)).toBe(true)
    })

    it('keeps the targets of the experiment in one constant', () => {
      expect(EXPERIMENT.targets.map((t: { label: string; target: number }) => [t.label, t.target])).toEqual([
        ['Просмотры неподписчиков в неделю', 3000],
        ['Доля неподписчиков', 30],
        ['Чистый прирост за неделю', 30],
        ['Медиана охвата Reel', 1500],
        ['Медиана сохр/охват карусели', 1.5],
        ['Пересылки/охват лучшего поста', 1],
        ['Доля историй', 10],
      ])
    })

    it('renders the new columns, account rows and the experiment block', () => {
      const md = renderMarkdown({
        window,
        profile: { username: 'metravelby', followers_count: 7015 },
        account: { views: 10000 },
        breakdowns: { follow_type: { FOLLOWER: 80, NON_FOLLOWER: 20 }, media_product_type: { REEL: 60 } },
        growth: { source: 'follows_and_unfollows', follows: 41, unfollows: 18, net: 23 },
        audience: { country: [], city: [] },
        media,
        errors: { 'media.follows (REELS)': 'metric not supported' },
      })
      expect(md).toContain('| Просмотры от неподписчиков | 2 000 (20% от просмотров) |')
      expect(md).toContain('| Чистый прирост подписчиков | +23 (подписались 41, отписались 18) |')
      expect(md).toContain('| Сохр./охват | Пересл./охват | Подписки | Визиты профиля | Ср. просмотр, с |')
      // carousel: 0,5 % saves, 0,25 % shares, follows and profile visits, no watch time
      expect(md).toContain('| 0,5 % | 0,25 % | 3 | 12 | — |')
      // carousel the per-post metrics were refused for
      expect(md).toContain('| 2 % | 1,5 % | нет данных | нет данных | — |')
      // reel watch time in seconds; a reel without follows or watch time → «нет данных»
      expect(md).toContain('| 7,5 |')
      expect(md).toMatch(/Ролик два.*\| нет данных \| нет данных \| нет данных \|$/m)
      expect(md).toContain('### Эксперимент 30.11–27.12')
      expect(md).toContain('| Просмотры неподписчиков в неделю | 2 000 | ≥ 3 000 | нет |')
      expect(md).toContain('| Чистый прирост за неделю | +23 | ≥ +30 | нет |')
      expect(md).toContain('| Медиана охвата Reel | 1 300 | ≥ 1 500 | нет |')
      expect(md).toContain('| Пересылки/охват лучшего поста | 1,5 % | ≥ 1 % | да |')
      expect(md).toContain('| Доля историй | 0 % | ≥ 10 % | нет |')
      expect(md).toContain('- media.follows (REELS): metric not supported')
    })

    it('marks snapshot growth and prints unknown experiment values as «нет данных»', () => {
      const md = renderMarkdown({
        window,
        profile: { username: 'metravelby', followers_count: 7015 },
        account: {},
        breakdowns: { follow_type: null, media_product_type: null },
        growth: { source: 'snapshots', from: '2026-11-09', to: '2026-11-28', from_followers: 7044, to_followers: 7015, net: -29, span_days: 19 },
        audience: { country: [], city: [] },
        media: [],
        errors: {},
      })
      expect(md).toContain('| Чистый прирост подписчиков | −29 — по снимкам 2026-11-09 → 2026-11-28, 19 дн. (7 044 → 7 015) |')
      expect(md).toContain('| Чистый прирост за неделю | −29 (≈ −10,7 в неделю), по снимкам 2026-11-09 → 2026-11-28 | ≥ +30 | нет |')
      expect(md).toContain('| Доля неподписчиков | нет данных | ≥ 30 % | — |')
      expect(md).toContain('| Просмотры от неподписчиков | нет данных |')
    })
  })

  describe('content lines (canon §11, analysis 15.12.2026)', () => {
    it('classifies a post by the first caption line, Kraków first', () => {
      expect(classifyLine('Ярмарка на Рынке в Кракове идёт до 6 января\nМинск').label).toBe('Краков в 1-й строке')
      expect(classifyLine('Около 50 км от Минска, а в лесу…').label).toBe('Беларусь')
      expect(classifyLine('Бытом, Польша: «промышленный собор»').label).toBe('Польша')
      expect(classifyLine('Хампи, Индия: сложили домик\nиз Кракова в Индию').label).toBe('Другие страны')
      expect(classifyLine('Польское Камино: первый этап').label).toBe('Польша')
      expect(classifyLine('Bobrowisko в Старом Сонче, 10 км от Нового Сонча').label).toBe('Польша')
      expect(classifyLine('Белорусская деревня под Слуцком').label).toBe('Беларусь')
      expect(classifyLine('Моравия в ноябре: Оломоуц').label).toBe('Другие страны')
      expect(classifyLine(undefined).label).toBe('Другие страны')
    })

    it('keeps saves plus shares to reach per line and format, missing values as zero', () => {
      const stats = lineStats([
        { caption: 'Минск, Лысая гора', media_product_type: 'FEED', views: 2400, reach: 1000, saved: 20, shares: 10, follows: 2 },
        { caption: 'Минск, парки', media_product_type: 'FEED', views: 4000, reach: 2000, saved: 10, follows: 1 },
        { caption: 'Краков, ярмарка', media_product_type: 'REELS', views: 850, reach: 700, saved: 0, shares: 0 },
      ])
      expect(stats.map((r) => [r.line, r.format, r.count])).toEqual([
        ['Краков в 1-й строке', 'Reel', 1],
        ['Беларусь', 'лента', 2],
      ])
      expect(stats[1].reachMedian).toBe(1500)
      expect(stats[1].keepRateMedian).toBeCloseTo(1.75)
      expect(stats[1].saved).toBe(30)
      expect(stats[0].keepRateMedian).toBe(0)
      expect(stats[1].viewsMedian).toBe(3200)
      expect(stats[1].follows).toBe(3)
      expect(stats[0].viewsMedian).toBe(850)
      expect(stats[0].follows).toBeNull()
    })
  })
})
