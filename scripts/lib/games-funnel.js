'use strict'

const { reportQuality } = require('./ga4-source-breakdown')

// Воронка раздела игр (#4265): `utils/gameAnalytics.ts`, словарь —
// docs/features/analytics-events.md → «Игры и викторины». Срез — только по
// зарегистрированному в GA4 `event_label` (источник входа): `activity_id` и `kind`
// не зарегистрированы как измерения, запрос с ними GA4 Data API отклонил бы.
const GAME_SOURCES = ['catalog', 'article', 'slot', 'direct']
const GAME_EVENTS = ['game_open', 'game_start', 'game_complete', 'game_pdf_download', 'game_catalog_filter']
const GAME_DIMENSIONS = ['eventName', 'customEvent:event_label']

function gamesRequest() {
  return {
    dimensions: GAME_DIMENSIONS.map((name) => ({ name })),
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: { andGroup: { expressions: [
      { filter: { fieldName: 'customEvent:event_category', stringFilter: { matchType: 'EXACT', value: 'games' } } },
      { filter: { fieldName: 'eventName', inListFilter: { values: GAME_EVENTS, caseSensitive: true } } },
    ] } },
    orderBys: GAME_DIMENSIONS.map((dimensionName) => ({ dimension: { dimensionName } })),
  }
}

const ratio = (part, whole) => (whole > 0 && part !== null ? part / whole : null)

function buildGamesReport(report, period) {
  let quality = reportQuality(report)
  const parsed = (report?.rows || []).map((raw) => {
    const [event, source] = GAME_DIMENSIONS.map((_, i) => raw.dimensionValues?.[i]?.value)
    const metric = raw.metricValues?.[0]?.value
    const count = typeof metric === 'string' && /^\d+$/.test(metric) ? Number(metric) : NaN
    return { event, source, count }
  })
  if (quality.status === 'collected' && parsed.some((r) => !Number.isSafeInteger(r.count) || r.count < 0)) {
    quality = { ...quality, status: 'invalid', reason: 'INVALID_EVENT_COUNT' }
  }
  const usable = quality.status === 'collected'
  const zero = () => Object.fromEntries(GAME_EVENTS.map((event) => [event, usable ? 0 : null]))
  const bySource = Object.fromEntries(GAME_SOURCES.map((source) => [source, zero()]))
  const totals = zero()
  // Неизвестный источник — только размер разрыва, без эха произвольной строки.
  let unknownSourceEvents = usable ? 0 : null
  if (usable) {
    for (const { event, source, count } of parsed) {
      if (!GAME_EVENTS.includes(event)) continue
      totals[event] += count
      if (GAME_SOURCES.includes(source)) bySource[source][event] += count
      else unknownSourceEvents += count
    }
  }
  return {
    period,
    quality,
    totals,
    bySource,
    unknownSourceEvents,
    rates: {
      startPerOpen: ratio(totals.game_start, totals.game_open),
      completePerStart: ratio(totals.game_complete, totals.game_start),
    },
  }
}

const pct = (value) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`)

function formatGamesReport(report) {
  const lines = [`\n   Воронка игр (${report.period?.startDate ?? '?'} — ${report.period?.endDate ?? '?'}), качество: ${report.quality.status}`]
  if (report.quality.status !== 'collected') {
    lines.push('   ⚠️  Ответ GA4 непригоден для счёта — числа не показываются')
    return lines.join('\n')
  }
  const columnWidth = Math.max(...GAME_EVENTS.map(event => event.length)) + 1
  lines.push(`   ${'источник'.padEnd(10)} ${GAME_EVENTS.map((event) => event.padStart(columnWidth)).join('')}`)
  for (const source of GAME_SOURCES) {
    lines.push(`   ${source.padEnd(10)} ${GAME_EVENTS.map((event) => String(report.bySource[source][event]).padStart(columnWidth)).join('')}`)
  }
  lines.push(`   ${'всего'.padEnd(10)} ${GAME_EVENTS.map((event) => String(report.totals[event]).padStart(columnWidth)).join('')}`)
  if (report.unknownSourceEvents) lines.push(`   Событий с неизвестным источником: ${report.unknownSourceEvents}`)
  lines.push(`   Старт/открытие: ${pct(report.rates.startPerOpen)}; финал/старт: ${pct(report.rates.completePerStart)}`)
  lines.push('   Раунд колоды, восстановленный после перезагрузки, даёт game_start без game_open: доли — ориентир, а не точная конверсия.')
  return lines.join('\n')
}

module.exports = { GAME_EVENTS, GAME_SOURCES, gamesRequest, buildGamesReport, formatGamesReport }
