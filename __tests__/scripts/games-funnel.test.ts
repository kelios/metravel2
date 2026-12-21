/** @jest-environment node */
const { parseArgs, collectStats } = require('@/scripts/fetch-ga4-stats')
const { GAME_EVENTS, gamesRequest, buildGamesReport, formatGamesReport } = require('@/scripts/lib/games-funnel')
const { GAME_ANALYTICS_EVENTS } = require('@/utils/gameAnalytics')

const row = (event: string, source: string, count: number | string) => ({
  dimensionValues: [event, source].map((value) => ({ value })),
  metricValues: [{ value: String(count) }],
})
const period = { startDate: '2026-12-18', endDate: '2026-12-31', timeZone: 'Europe/Minsk', days: 14 }
const complete = (rows: any[], metadata: any[] = []) => ({ rows, rowCount: rows.length, metadata, complete: true })

describe('games funnel report (#4265)', () => {
  it('queries the emitted game events by the registered source dimension only', () => {
    expect(GAME_EVENTS).toEqual([...GAME_ANALYTICS_EVENTS])
    const request = gamesRequest()
    expect(request.dimensions.map((d: any) => d.name)).toEqual(['eventName', 'customEvent:event_label'])
    expect(request.dimensionFilter.andGroup.expressions).toEqual([
      { filter: { fieldName: 'customEvent:event_category', stringFilter: { matchType: 'EXACT', value: 'games' } } },
      { filter: { fieldName: 'eventName', inListFilter: { values: GAME_EVENTS, caseSensitive: true } } },
    ])
  })

  it('counts events by source, keeps unknown sources as a gap and computes step rates', () => {
    const report = buildGamesReport(complete([
      row('game_open', 'catalog', 10),
      row('game_start', 'catalog', 6),
      row('game_complete', 'catalog', 3),
      row('game_pdf_download', 'article', 3),
      row('game_pdf_download', 'slot', 1),
      row('game_catalog_filter', 'catalog', 5),
      row('game_open', 'direct', 2),
      row('game_start', '(not set)', 1),
    ]), period)
    expect(report.bySource.catalog).toEqual({ game_open: 10, game_start: 6, game_complete: 3, game_pdf_download: 0, game_catalog_filter: 5 })
    expect(report.totals).toEqual({ game_open: 12, game_start: 7, game_complete: 3, game_pdf_download: 4, game_catalog_filter: 5 })
    expect(report.bySource.slot.game_pdf_download).toBe(1)
    expect(report.unknownSourceEvents).toBe(1)
    expect(report.rates.startPerOpen).toBeCloseTo(7 / 12)
    expect(report.rates.completePerStart).toBeCloseTo(3 / 7)
    const text = formatGamesReport(report)
    expect(text).toContain('Старт/открытие: 58.3%')
    expect(text).toMatch(/game_pdf_download +game_catalog_filter/)
    expect(text).toMatch(/slot +0 +0 +0 +1 +0/)
  })

  it('withholds counts from a thresholded or malformed response', () => {
    const thresholded = buildGamesReport(complete([row('game_open', 'catalog', 1)], [{ subjectToThresholding: true }]), period)
    expect(thresholded.totals.game_open).toBeNull()
    expect(formatGamesReport(thresholded)).toContain('непригоден')
    expect(buildGamesReport(complete([row('game_open', 'catalog', 'x')]), period).quality.reason).toBe('INVALID_EVENT_COUNT')
  })

  it('collects the report through the --games flag', async () => {
    const args = parseArgs(['node', 'stats', '--games', '--start-date', period.startDate, '--end-date', period.endDate])
    expect(args.games).toBe(true)
    const report = jest.fn(async (body: any) => {
      const dims = body.dimensions?.map((d: any) => d.name) || []
      if (!dims.length) return { rows: [{ metricValues: ['0', '0', '0', '0', '0'].map((value) => ({ value })) }], metadata: { timeZone: period.timeZone } }
      if (dims[0] === 'eventName') {
        expect(body).toMatchObject({ ...gamesRequest(), dateRanges: [{ startDate: period.startDate, endDate: period.endDate }] })
        return { rows: [row('game_open', 'catalog', 5)], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    })
    const stats = await collectStats(args, report)
    expect(stats.games.period).toEqual(period)
    expect(stats.games.totals.game_open).toBe(5)
  })
})
