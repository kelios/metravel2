#!/usr/bin/env node
// Недельный отчёт «поведение посетителей»: какие страницы из поиска не
// удержали человека, какие сниппеты не кликают, что потеряло клики, где
// обрывается воронка. Склейка GSC (по какому запросу пришёл) и GA4 (ушёл ли
// сразу) по странице. Логика и пороги — scripts/lib/site-behavior-report.js.
//
//   npm run stats:behavior                       # последняя полная неделя Пн–Вс (Минск)
//   npm run stats:behavior -- --week-end 2026-12-13
//   npm run stats:behavior -- --json
const { parseCliArgs, runCli, UsageError } = require('./lib/cli-contract')
const { getAccessToken } = require('./lib/google-token')
const { query } = require('./fetch-gsc-stats')
const { runReport, allRows } = require('./fetch-ga4-stats')
const lib = require('./lib/site-behavior-report')
const { runProdQuery } = require('./lib/prodReadOnlyQuery')

const SITE = 'sc-domain:metravel.by'
const PROPERTY = process.env.GA4_PROPERTY_ID || '362328641'
const CLI_SPEC = {
  name: 'site-behavior-report',
  usage: 'npm run stats:behavior -- [--week-end YYYY-MM-DD] [--json]',
  selection: 'none', // Один отчёт по фиксированным ресурсу GSC и GA4.
  flags: { 'week-end': { type: 'string', valueName: 'YYYY-MM-DD' }, json: { type: 'boolean' } },
}

const GSC_ROW_LIMIT = 25000 // максимум searchAnalytics.query за один запрос
const TOTAL_METRICS = ['activeUsers', 'sessions', 'screenPageViews', 'engagedSessions']

// full=false — для прошлой недели: build() читает из неё только итоги и страницы GSC,
// лишние отчёты не должны ни ронять запуск своими проверками, ни занимать квоту GA4.
async function fetchWeek(period, gsc, ga, { full = true } = {}) {
  const dateRanges = [period]
  const gaReport = async (dimensions, metrics, extra = {}) => {
    const res = await allRows(ga, { dateRanges, dimensions: dimensions.map((name) => ({ name })), metrics: metrics.map((name) => ({ name })), ...extra })
    // Как seo-weekly-report: неполные, сэмплированные или схлопнутые в «(other)» строки не превращаются в выводы.
    const lossy = res.metadata.some((m) => m.dataLossFromOtherRow || m.samplingMetadatas?.length)
    if (!res.complete || lossy) throw new Error(`GA4: неполный ответ (${dimensions.join(',')}) за ${period.endDate}`)
    return lib.gaRows(res, dimensions, metrics)
  }
  // GSC не отдаёт rowCount: ответ ровно в лимит означает обрезку — сниппеты с нулём кликов пропали бы молча.
  const gscReport = async (dimensions) => {
    const res = await gsc({ ...period, dimensions, rowLimit: GSC_ROW_LIMIT, dataState: 'all' })
    if ((res.rows?.length || 0) >= GSC_ROW_LIMIT) throw new Error(`GSC: ответ обрезан лимитом ${GSC_ROW_LIMIT} (${dimensions.join(',')}) за ${period.endDate}`)
    return res
  }
  const skip = async () => []
  const [totals, google, landing, answers, browsers, events, gscTotal, pages, queryPage] = await Promise.all([
    gaReport([], TOTAL_METRICS),
    gaReport(['sessionSource'], ['sessions'], { dimensionFilter: { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'EXACT', value: 'google' } } } }),
    full ? gaReport(['landingPage', 'sessionSource'], ['sessions', 'engagedSessions', 'userEngagementDuration', 'screenPageViews']) : skip(),
    full ? gaReport(['landingPage', 'sessionSource', 'pagePath'], ['sessions'], { dimensionFilter: { filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: lib.ANSWER_IMPRESSION_EVENT } } } }) : skip(),
    full ? gaReport(['browser', 'operatingSystem'], ['sessions', 'engagedSessions']) : skip(),
    full ? gaReport(['eventName'], ['eventCount', 'totalUsers']) : skip(),
    gsc({ ...period, dataState: 'all' }),
    gscReport(['page']),
    full ? gscReport(['query', 'page']) : { rows: [] },
  ])
  const t = totals[0] || {}
  return {
    period,
    ga: {
      activeUsers: t.activeUsers || 0,
      sessions: t.sessions || 0,
      screenPageViews: t.screenPageViews || 0,
      engagementRate: t.sessions ? t.engagedSessions / t.sessions : null,
      googleSessions: google[0]?.sessions || 0,
    },
    gsc: lib.gscTotals(gscTotal),
    landing,
    answers,
    browsers,
    events,
    pages: pages.rows || [],
    queryPage: queryPage.rows || [],
  }
}

/** Ошибки сайта из прод-базы; без ssh отчёт строится, а блок говорит почему пуст. */
function fetchWebErrors(period) {
  try {
    return runProdQuery(lib.buildWebErrorsSql(period), { heredoc: lib.WEB_ERRORS_HEREDOC })
  } catch (err) {
    return { error: err.message.split('\n')[0] }
  }
}

function build(previous, current, webErrors = null) {
  const queryMap = lib.queriesByPage(current.queryPage)
  const answered = lib.answeredLandings(current.answers)
  return {
    site: SITE,
    property: PROPERTY,
    current: { period: current.period, ga: current.ga, gsc: current.gsc },
    previous: { period: previous.period, ga: previous.ga, gsc: previous.gsc },
    disappointing: lib.disappointingLandings(current.pages, current.landing, queryMap, answered),
    snippets: lib.unclickedSnippets(current.pages, queryMap),
    drops: lib.clickDrops(current.pages, previous.pages),
    gscPreliminary: lib.gscPreliminary(current.period.endDate),
    browsers: lib.browserOutliers(current.browsers),
    funnels: lib.funnels(current.events),
    landings: lib.landingTable(current.landing, answered),
    webErrors,
    gaps: lib.GAPS,
  }
}

async function main() {
  const values = parseCliArgs(process.argv, CLI_SPEC)
  let weeks
  try {
    weeks = lib.lastFullWeeks(values.weekEnd ?? undefined)
  } catch (err) {
    throw new UsageError(err.message)
  }
  const { previous, current } = weeks
  const { accessToken } = await getAccessToken([
    'https://www.googleapis.com/auth/webmasters.readonly',
    'https://www.googleapis.com/auth/analytics.readonly',
  ])
  const gsc = (body) => query(accessToken, SITE, body)
  const ga = (body, options) => runReport(accessToken, PROPERTY, body, options)
  const [prev, cur] = await Promise.all([fetchWeek(previous, gsc, ga, { full: false }), fetchWeek(current, gsc, ga)])
  const report = build(prev, cur, fetchWebErrors(current))
  console.log(values.json ? JSON.stringify(report, null, 2) : lib.formatReport(report))
}

if (require.main === module) runCli(main, CLI_SPEC)
module.exports = { fetchWeek, fetchWebErrors, build }
