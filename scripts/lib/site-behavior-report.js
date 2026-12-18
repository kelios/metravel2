// Чистые построители недельного отчёта «поведение посетителей» (stats:behavior).
//
// Зачем. Дайджесты GSC и GA4 жили раздельно: GSC знает, по какому запросу
// человек пришёл, GA4 — ушёл ли он сразу. Вопрос владельца «открыл статью по
// запросу, она не подошла — какую править» отвечается только их склейкой по
// странице. Здесь вся логика без сети, чтобы пороги проверялись тестом.
//
// Ограничения, которые отчёт печатает сам, а не прячет:
// - GA4 видит только давших согласие на аналитику (utils/consent.ts), поэтому
//   доля отказов — оценка по выборке, а число сессий — нижняя граница.
//   Покрытие = сессии GA4 из google / клики GSC по той же странице.
// - GSC за последние ~3 дня предварительный (dataState: 'all').

const DAY = 86400000
const iso = (d) => d.toISOString().slice(0, 10)
const SITE_HOST = /^(www\.)?metravel\.by$/i

// Пороги одной таблицы — здесь, чтобы тест держал их явно.
const THRESHOLDS = {
  disappointMinClicks: 5, // клики GSC за неделю, ниже — шум
  disappointMinGaSessions: 3, // сессии GA4 из поиска на лендинге
  disappointEngagedRate: 0.5, // доля вовлечённых сессий ниже — «не подошла»
  disappointEngagementSec: 10, // или почти нулевое вовлечение на сессию
  snippetMinImpressions: 50,
  snippetMaxPosition: 8,
  snippetMaxCtr: 0.015,
  dropMinPrevClicks: 5,
  dropRatio: 0.5,
  browserMinSessions: 10,
  browserBounceFactor: 1.5,
}

/** Последняя полная неделя Пн–Вс по календарю Минска и предыдущая. */
function lastFullWeeks(weekEnd, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Minsk' }).format(now)
  const todayMs = Date.parse(today)
  let end
  if (weekEnd !== undefined) {
    end = new Date(weekEnd)
    if (!Number.isFinite(+end) || iso(end) !== weekEnd || end.getUTCDay() !== 0 || +end >= todayMs) {
      throw new Error('--week-end должен быть прошедшим воскресеньем YYYY-MM-DD')
    }
  } else {
    const t = new Date(todayMs - DAY)
    end = new Date(+t - t.getUTCDay() * DAY)
  }
  const week = (offset) => ({
    startDate: iso(new Date(+end - (offset + 6) * DAY)),
    endDate: iso(new Date(+end - offset * DAY)),
  })
  return { previous: week(7), current: week(0) }
}

/**
 * GSC отдаёт полный URL (sc-domain: http/https, www), GA4 — путь. Ключ
 * склейки — декодированный путь без слеша в конце; чужой хост остаётся URL.
 */
function pagePath(url) {
  if (!url) return ''
  let path = String(url)
  const absolute = /^https?:\/\/([^/?#]+)/i.exec(path)
  if (absolute && SITE_HOST.test(absolute[1])) path = path.slice(absolute[0].length)
  path = path.split('?')[0].split('#')[0]
  try {
    path = decodeURI(path)
  } catch {
    // Битая %-последовательность: оставляем как пришла.
  }
  if (path.length > 1) path = path.replace(/\/+$/, '')
  return path || '/'
}

/**
 * Строки GSC [page] → одна строка на путь: варианты со слешем, www или
 * параметрами суммируются, позиция взвешивается по показам.
 */
function pagesByPath(rows) {
  const map = new Map()
  for (const r of rows || []) {
    const path = pagePath(r.keys[0])
    const acc = map.get(path) || { path, clicks: 0, impressions: 0, weightedPosition: 0 }
    acc.clicks += r.clicks
    acc.impressions += r.impressions
    acc.weightedPosition += r.position * r.impressions
    map.set(path, acc)
  }
  return [...map.values()].map(({ weightedPosition, ...a }) => ({
    ...a,
    ctr: a.impressions ? a.clicks / a.impressions : 0,
    position: a.impressions ? weightedPosition / a.impressions : null,
  }))
}

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** Строки GA4 runReport → объекты с именами измерений и метрик. */
function gaRows(response, dimensions, metrics) {
  return (response?.rows || []).map((r) => ({
    ...Object.fromEntries(dimensions.map((d, i) => [d, r.dimensionValues?.[i]?.value ?? '(not set)'])),
    ...Object.fromEntries(metrics.map((m, i) => [m, num(r.metricValues?.[i]?.value)])),
  }))
}

function gscTotals(response) {
  const r = response?.rows?.[0]
  return r ? { clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position } : { clicks: 0, impressions: 0, ctr: 0, position: null }
}

/** Топ запросов по странице из ответа GSC с измерениями [query, page]. */
function queriesByPage(queryPageRows, limit = 5) {
  const map = new Map()
  for (const r of queryPageRows || []) {
    const path = pagePath(r.keys[1])
    if (!map.has(path)) map.set(path, new Map())
    // Один запрос к вариантам пути (/a и /a/) — одна строка, как в pagesByPath.
    const byQuery = map.get(path)
    const q = byQuery.get(r.keys[0]) || { query: r.keys[0], clicks: 0, impressions: 0, weightedPosition: 0 }
    q.clicks += r.clicks
    q.impressions += r.impressions
    q.weightedPosition += r.position * r.impressions
    byQuery.set(r.keys[0], q)
  }
  for (const [path, byQuery] of map) {
    const list = [...byQuery.values()].map(({ weightedPosition, ...q }) => ({ ...q, position: q.impressions ? weightedPosition / q.impressions : null }))
    list.sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
    map.set(path, list.slice(0, limit))
  }
  return map
}

const SEARCH_SOURCE = /^(google|yandex(\.[a-z.]+)?|ya\.ru|bing|duckduckgo)$/i
/** Показ блока «Коротко» статьи (#4223, utils/growthFunnelAnalytics.ts). */
const ANSWER_IMPRESSION_EVENT = 'article_answer_impression'
const ARTICLE_PATH = /^\/travels\/[^/]+$/

/**
 * Сессии, увидевшие «Коротко» на своей странице-входе: строки GA4
 * [landingPage, sessionSource, pagePath] с sessions по ANSWER_IMPRESSION_EVENT.
 * Показ на другой странице визита в долю входа не идёт. Встроенные измерения,
 * а не параметр `landing`: параметру нужна регистрация в GA4, задним числом
 * она не действует.
 */
function answeredLandings(rows) {
  const map = new Map()
  for (const r of rows) {
    const path = pagePath(r.landingPage)
    if (path !== pagePath(r.pagePath)) continue
    const acc = map.get(path) || { sessions: 0, searchSessions: 0 }
    acc.sessions += r.sessions
    if (SEARCH_SOURCE.test(r.sessionSource)) acc.searchSessions += r.sessions
    map.set(path, acc)
  }
  return map
}

/** Доля дошедших до ответа; у страниц, которые не статьи, блока нет — «—». */
const answeredShare = (path, answered, sessions) => (ARTICLE_PATH.test(path) ? ratio(answered, sessions) : null)

/**
 * Лендинги из поиска, которые не удержали человека.
 * gaLanding — строки GA4 [landingPage, sessionSource] с sessions,
 * engagedSessions, userEngagementDuration; gscPages — строки GSC [page];
 * answered — answeredLandings().
 */
function disappointingLandings(gscPages, gaLanding, queryMap, answered, t = THRESHOLDS) {
  const ga = new Map()
  for (const r of gaLanding) {
    if (!SEARCH_SOURCE.test(r.sessionSource)) continue
    const path = pagePath(r.landingPage)
    const acc = ga.get(path) || { sessions: 0, googleSessions: 0, engaged: 0, engagementSec: 0 }
    acc.sessions += r.sessions
    if (/^google$/i.test(r.sessionSource)) acc.googleSessions += r.sessions
    acc.engaged += r.engagedSessions
    acc.engagementSec += r.userEngagementDuration
    ga.set(path, acc)
  }
  const out = []
  for (const row of pagesByPath(gscPages)) {
    const { path } = row
    if (row.clicks < t.disappointMinClicks) continue
    const g = ga.get(path)
    if (!g || g.sessions < t.disappointMinGaSessions) continue
    const engagedRate = g.engaged / g.sessions
    const secPerSession = g.engagementSec / g.sessions
    if (engagedRate >= t.disappointEngagedRate && secPerSession >= t.disappointEngagementSec) continue
    out.push({
      path,
      gscClicks: row.clicks,
      position: row.position,
      gaSearchSessions: g.sessions,
      coverage: g.googleSessions / row.clicks, // GSC знает только Google
      engagedRate,
      secPerSession,
      answeredRate: answeredShare(path, answered.get(path)?.searchSessions ?? 0, g.sessions),
      queries: queryMap.get(path) || [],
    })
  }
  return out.sort((a, b) => b.gscClicks - a.gscClicks)
}

/** Высокие позиции, но сниппет не кликают: правка title/description. */
function unclickedSnippets(gscPages, queryMap, t = THRESHOLDS) {
  return pagesByPath(gscPages)
    .filter((r) => r.impressions >= t.snippetMinImpressions && r.position <= t.snippetMaxPosition && r.ctr < t.snippetMaxCtr)
    .map((r) => ({ ...r, queries: queryMap.get(r.path) || [] }))
    .sort((a, b) => b.impressions - a.impressions)
}

/** Страницы, потерявшие клики относительно прошлой недели. */
function clickDrops(currentPages, previousPages, t = THRESHOLDS) {
  const now = new Map(pagesByPath(currentPages).map((r) => [r.path, r]))
  return pagesByPath(previousPages)
    .filter((p) => p.clicks >= t.dropMinPrevClicks)
    .map((p) => {
      const { path } = p
      const c = now.get(path)
      return { path, previousClicks: p.clicks, clicks: c?.clicks ?? 0, previousPosition: p.position, position: c?.position ?? null }
    })
    .filter((r) => r.clicks <= r.previousClicks * t.dropRatio)
    .sort((a, b) => b.previousClicks - b.clicks - (a.previousClicks - a.clicks))
}

/** Браузеры/ОС с отказами заметно выше среднего по сайту. */
function browserOutliers(browserRows, t = THRESHOLDS) {
  const total = browserRows.reduce((s, r) => s + r.sessions, 0)
  const engaged = browserRows.reduce((s, r) => s + r.engagedSessions, 0)
  if (!total) return { siteBounce: null, rows: [] }
  const siteBounce = 1 - engaged / total
  const rows = browserRows
    .filter((r) => r.sessions >= t.browserMinSessions)
    .map((r) => ({ browser: r.browser, os: r.operatingSystem, sessions: r.sessions, bounce: 1 - r.engagedSessions / r.sessions }))
    .filter((r) => r.bounce >= siteBounce * t.browserBounceFactor)
    .sort((a, b) => b.sessions - a.sessions)
  return { siteBounce, rows }
}

/** Воронки из событий GA4: доли считаются только внутри одной воронки. */
const FUNNELS = {
  quest: ['quest_view', 'quest_start', 'quest_point_1_done', 'quest_progress_50', 'quest_finish'],
  questGuestGate: ['quest_guest_gate_view', 'quest_guest_gate_register_click', 'quest_guest_gate_login_click', 'quest_guest_progress_migrated'],
  registration: ['registration_view', 'registration_submit', 'registration_complete', 'registration_error'],
  travelSearch: ['search_submit', 'search_zero_results', 'search_result_click'],
}

function funnels(eventRows) {
  const byName = new Map(eventRows.map((r) => [r.eventName, r]))
  return Object.fromEntries(Object.entries(FUNNELS).map(([key, names]) => [key, names.map((name) => ({
    event: name,
    count: byName.get(name)?.eventCount ?? 0,
    users: byName.get(name)?.totalUsers ?? 0,
  }))]))
}

const pct = (v, digits = 0) => (v == null || !Number.isFinite(v) ? '—' : (100 * v).toFixed(digits) + '%')
const delta = (a, b) => (a ? ((b - a) / a >= 0 ? '+' : '') + Math.round((100 * (b - a)) / a) + '%' : '—')
// Запрос GSC или путь с «|» иначе разорвал бы строку таблицы Markdown.
const cell = (text) => String(text).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ')
const short = (path, max = 90) => cell(path.length > max ? path.slice(0, max - 1) + '…' : path)
const queryList = (qs) => qs.slice(0, 4).map((q) => `«${cell(q.query)}» ${q.impressions}/${q.clicks}`).join('; ') || '—'
const ratio = (a, b) => (b ? a / b : null)
const round = (v, digits = 0) => (v == null ? '—' : v.toFixed(digits))

/**
 * GSC относит клики к дню по Калифорнии и дописывает их ~3 дня. Неделя,
 * кончившаяся позже этого порога, сравнивается с полной прошлой неделей
 * неравноправно — раздел падений помечается как предварительный.
 */
function gscPreliminary(endDate, now = new Date()) {
  const la = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' }).format(now)
  return endDate > iso(new Date(Date.parse(la) - 3 * DAY))
}

function formatReport(r) {
  const { current: c, previous: p } = r
  const L = []
  L.push(`# Поведение посетителей metravel.by: ${c.period.startDate} — ${c.period.endDate}`, '')
  L.push(`Сравнение с ${p.period.startDate} — ${p.period.endDate}. Источники: GSC \`${r.site}\` (dataState=all, последние ~3 дня предварительные), GA4 \`${r.property}\` (только посетители с согласием на аналитику).`, '')
  L.push('## Итоги недели', '', '| Показатель | Прошлая | Эта | Δ |', '|---|---:|---:|---:|')
  const rows = [
    ['Клики из Google (GSC)', p.gsc.clicks, c.gsc.clicks],
    ['Показы в Google (GSC)', p.gsc.impressions, c.gsc.impressions],
    ['Пользователи GA4', p.ga.activeUsers, c.ga.activeUsers],
    ['Сессии GA4', p.ga.sessions, c.ga.sessions],
    ['Просмотры GA4', p.ga.screenPageViews, c.ga.screenPageViews],
  ]
  for (const [name, a, b] of rows) L.push(`| ${name} | ${a} | ${b} | ${delta(a, b)} |`)
  L.push(`| Вовлечённые сессии GA4 | ${pct(p.ga.engagementRate)} | ${pct(c.ga.engagementRate)} | |`)
  L.push(`| Средняя позиция GSC | ${round(p.gsc.position, 1)} | ${round(c.gsc.position, 1)} | |`, '')
  L.push(`Покрытие GA4: ${c.ga.googleSessions} сессий из google на ${c.gsc.clicks} кликов GSC = ${pct(ratio(c.ga.googleSessions, c.gsc.clicks))}. Остальные посетители отклонили аналитику или блокируют счётчик.`, '')

  L.push('## Пришли из поиска и не задержались', '', `Клики GSC ≥ ${THRESHOLDS.disappointMinClicks}, сессий GA4 из поиска ≥ ${THRESHOLDS.disappointMinGaSessions}, вовлечённых < ${pct(THRESHOLDS.disappointEngagedRate)} или < ${THRESHOLDS.disappointEngagementSec} с на сессию. Что проверить: виден ли ответ на запрос на первом экране телефона. «Дошли до ответа» — доля этих сессий, увидевших блок «Коротко» на странице-входе.`, '')
  if (!r.disappointing.length) L.push('Таких страниц нет.', '')
  else {
    L.push('| Страница | Клики GSC | Поз. | Сессии GA4 | Вовлечены | с/сессию | Дошли до ответа | Запросы (показы/клики) |', '|---|---:|---:|---:|---:|---:|---:|---|')
    for (const d of r.disappointing) L.push(`| ${short(d.path)} | ${d.gscClicks} | ${round(d.position, 1)} | ${d.gaSearchSessions} | ${pct(d.engagedRate)} | ${Math.round(d.secPerSession)} | ${pct(d.answeredRate)} | ${queryList(d.queries)} |`)
    L.push('')
  }
  L.push('## Высоко в выдаче, но не кликают', '', `Показы ≥ ${THRESHOLDS.snippetMinImpressions}, позиция ≤ ${THRESHOLDS.snippetMaxPosition}, CTR < ${pct(THRESHOLDS.snippetMaxCtr, 1)}. Что править: title и description под формулировку запроса.`, '')
  if (!r.snippets.length) L.push('Таких страниц нет.', '')
  else {
    L.push('| Страница | Показы | Клики | CTR | Поз. | Запросы (показы/клики) |', '|---|---:|---:|---:|---:|---|')
    for (const s of r.snippets) L.push(`| ${short(s.path)} | ${s.impressions} | ${s.clicks} | ${pct(s.ctr, 1)} | ${round(s.position, 1)} | ${queryList(s.queries)} |`)
    L.push('')
  }
  L.push('## Потеряли клики к прошлой неделе', '')
  if (r.gscPreliminary) L.push(`⚠️ Предварительно: последние дни недели в GSC ещё дописываются, падение может оказаться ложным. Финальная проверка — тот же запуск с \`--week-end ${c.period.endDate}\` через 3 дня.`, '')
  if (!r.drops.length) L.push('Падений вдвое и больше нет.', '')
  else {
    L.push('| Страница | Клики было → стало | Позиция было → стало |', '|---|---:|---:|')
    for (const d of r.drops) L.push(`| ${short(d.path)} | ${d.previousClicks} → ${d.clicks} | ${round(d.previousPosition, 1)} → ${round(d.position, 1)} |`)
    L.push('')
  }
  L.push('## Браузеры с отказами выше среднего', '', `Средний отказ по сайту: ${pct(r.browsers.siteBounce)}. Порог — в ${THRESHOLDS.browserBounceFactor} раза выше при ≥ ${THRESHOLDS.browserMinSessions} сессиях. Высокий отказ в одном браузере — повод открыть сайт в нём.`, '')
  if (!r.browsers.rows.length) L.push('Выбросов нет.', '')
  else for (const b of r.browsers.rows) L.push(`- ${b.browser} / ${b.os}: ${b.sessions} сессий, отказ ${pct(b.bounce)}`)
  L.push('', '## Воронки (события GA4, событие · раз · пользователей)', '')
  const titles = { quest: 'Квест', questGuestGate: 'Гостевой гейт квеста', registration: 'Регистрация на сайте', travelSearch: 'Поиск маршрутов' }
  for (const [key, steps] of Object.entries(r.funnels)) {
    L.push(`- ${titles[key]}: ` + steps.map((s) => `${s.event} ${s.count}·${s.users}`).join(' → '))
  }
  L.push('', '## Страницы-входы (GA4, все источники)', '', '«Дошли до ответа» — доля сессий, увидевших блок «Коротко» статьи на странице-входе (`article_answer_impression`).', '')
  L.push('| Вход | Сессии | Вовлечены | с/сессию | Просмотров/сессию | Дошли до ответа |', '|---|---:|---:|---:|---:|---:|')
  for (const l of r.landings) L.push(`| ${short(l.path)} | ${l.sessions} | ${pct(l.engagedRate)} | ${round(l.secPerSession)} | ${round(l.viewsPerSession, 1)} | ${pct(l.answeredRate)} |`)
  L.push('', ...webErrorsSection(r.webErrors))
  L.push('', '## Чего отчёт не видит', '', ...r.gaps.map((g) => `- ${g}`))
  return L.join('\n')
}

/** Сводка лендингов по всем источникам: топ по сессиям; answered — answeredLandings(). */
function landingTable(rows, answered, limit = 15) {
  const map = new Map()
  for (const r of rows) {
    const path = pagePath(r.landingPage)
    const acc = map.get(path) || { path, sessions: 0, engaged: 0, sec: 0, views: 0 }
    acc.sessions += r.sessions
    acc.engaged += r.engagedSessions
    acc.sec += r.userEngagementDuration
    acc.views += r.screenPageViews
    map.set(path, acc)
  }
  return [...map.values()]
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, limit)
    // Строка «(not set)» бывает с 0 сессий при ненулевом вовлечении — без деления.
    .map((a) => ({
      path: a.path,
      sessions: a.sessions,
      engagedRate: ratio(a.engaged, a.sessions),
      secPerSession: ratio(a.sec, a.sessions),
      viewsPerSession: ratio(a.views, a.sessions),
      answeredRate: answeredShare(a.path, answered.get(a.path)?.sessions ?? 0, a.sessions),
    }))
}

const WEB_ERRORS_HEREDOC = 'METRAVEL_WEB_ERRORS_SQL'
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Топ ошибок сайта за неделю из app_telemetry (platform=web, #4222): падения
 * по классу, первому кадру и странице, ответы API 5xx и обрывы сети по пути.
 * Тестовые источники (свой трафик, не прод) не считаются.
 */
function buildWebErrorsSql({ startDate, endDate }, limit = 10) {
  if (!ISO_DATE.test(startDate) || !ISO_DATE.test(endDate)) throw new Error(`buildWebErrorsSql: небезопасная дата ${startDate}..${endDate}`)
  const window = `platform = 'web' AND NOT test_source AND ts >= DATE '${startDate}' AND ts < DATE '${endDate}' + 1`
  return `WITH crashes AS (
  SELECT kind, message, split_part(stack, E'\\n', 1) AS frame, component,
         count(*) AS reports, count(DISTINCT session_id) AS sessions,
         string_agg(DISTINCT device_model, ', ') AS browsers
  FROM app_telemetry_appcrashreport WHERE ${window}
  GROUP BY 1, 2, 3, 4 ORDER BY reports DESC LIMIT ${limit}
), api AS (
  SELECT props->>'status' AS status, props->>'method' AS method, props->>'api_path' AS api_path,
         count(*) AS events, count(DISTINCT session_id) AS sessions,
         string_agg(DISTINCT props->>'page_path', ', ') AS pages
  FROM app_telemetry_apptelemetryevent WHERE ${window} AND name = 'web_api_error'
  GROUP BY 1, 2, 3 ORDER BY events DESC LIMIT ${limit}
)
SELECT json_build_object(
  'crashTotal', (SELECT count(*) FROM app_telemetry_appcrashreport WHERE ${window}),
  'crashSessions', (SELECT count(DISTINCT session_id) FROM app_telemetry_appcrashreport WHERE ${window}),
  'apiTotal', (SELECT count(*) FROM app_telemetry_apptelemetryevent WHERE ${window} AND name = 'web_api_error'),
  'crashes', COALESCE((SELECT json_agg(crashes) FROM crashes), '[]'::json),
  'api', COALESCE((SELECT json_agg(api) FROM api), '[]'::json)
);`
}

function webErrorsSection(errors) {
  const L = ['## Ошибки сайта (app_telemetry, platform=web)', '']
  if (!errors) return [...L, 'Не запрашивались.']
  if (errors.error) return [...L, `Недоступно: ${errors.error}`]
  L.push(`Только посетители с согласием на аналитику, без автотестов и своего трафика. Падений: ${errors.crashTotal} в ${errors.crashSessions} сессиях; сбоев API: ${errors.apiTotal}.`, '')
  if (errors.crashes.length) {
    L.push('| Тип | Класс | Первый кадр | Где | Отчётов | Сессий | Браузеры |', '|---|---|---|---|---:|---:|---|')
    for (const c of errors.crashes) L.push(`| ${c.kind} | ${c.message} | ${c.frame || '—'} | ${c.component || '—'} | ${c.reports} | ${c.sessions} | ${c.browsers} |`)
    L.push('')
  } else L.push('Падений JS нет.', '')
  if (errors.api.length) {
    L.push('| Статус | Метод | Путь API | Раз | Сессий | Страницы |', '|---:|---|---|---:|---:|---|')
    for (const a of errors.api) L.push(`| ${a.status === '0' ? 'сеть' : a.status} | ${a.method} | ${a.api_path} | ${a.events} | ${a.sessions} | ${a.pages} |`)
  } else L.push('Сбоев API нет.')
  return L
}

const GAPS = [
  'Ошибки сайта видны только у посетителей с согласием на аналитику; текст сообщения ошибки не собирается (приватность) — только класс и координаты кадров минифицированного бандла.',
  'Дошли до ответа: статья без блока «Коротко» показывает 0% — отчёт не отличает её от статьи, где до блока не дошёл никто. Показы считаются с выката #4223.',
  'registration_error не несёт причину от сервера (занятый email, лимит, 5xx) — только error_type=api.',
  'Яндекс.Метрику этот отчёт не читает: с токеном (YANDEX_METRIKA_TOKEN или .secrets/yandex-metrika-token) она есть в npm run stats:summary, записи Вебвизора — только в интерфейсе Метрики.',
  'Приложения (Android/iOS) в GA4 не видны: их события — в прод-базе (app_telemetry), воронка квестов по всем платформам — npm run quest:funnel.',
]

module.exports = {
  ANSWER_IMPRESSION_EVENT,
  WEB_ERRORS_HEREDOC,
  buildWebErrorsSql,
  webErrorsSection,
  THRESHOLDS,
  FUNNELS,
  GAPS,
  lastFullWeeks,
  gscPreliminary,
  pagePath,
  pagesByPath,
  gaRows,
  gscTotals,
  queriesByPage,
  answeredLandings,
  disappointingLandings,
  unclickedSnippets,
  clickDrops,
  browserOutliers,
  funnels,
  landingTable,
  formatReport,
}
