// scripts/instagram-insights.js
// Weekly Instagram statistics of @metravelby via the Meta Graph API — replaces reading
// the owner's browser session for the instagram-editor `review` mode.
//
// Usage:
//   node scripts/instagram-insights.js --auth-url
//   pbpaste | node scripts/instagram-insights.js --exchange-code
//       one-time: open the printed consent URL, approve, copy the address the browser
//       lands on (the site answers 400 there — expected, the code stays unused) and pipe
//       it in; the code becomes a non-expiring Page token in .secrets/instagram-token.json.
//   node scripts/instagram-insights.js --exchange
//       same, starting from a short-lived Graph API Explorer token already saved to
//       .secrets/instagram-token.json. App id/secret come from
//       .secrets/metravel-instagram.env. Nothing secret is printed.
//   node scripts/instagram-insights.js [--since YYYY-MM-DD --until YYYY-MM-DD]
//       statistics for the window (default: previous Monday–Sunday), Markdown summary
//       to stdout, raw data to .cache/instagram/insights-<since>_<until>.json.
//       The summary carries the growth metrics of the 30.11.2026–24.01.2027 experiment
//       (saves/shares per reach, follows and profile visits per post, Reels average watch
//       time, non-follower views, net follower change) against the EXPERIMENT targets.
//       Net change comes from follows_and_unfollows; when Meta refuses it, from the
//       followers_count of the saved snapshot closest to the window start («по снимкам»).
//
// Required token permissions: instagram_basic, instagram_manage_insights,
// pages_show_list, pages_read_engagement. A metric Meta refuses is recorded under
// `errors` and printed as «нет данных», never guessed.

const fs = require('fs')
const path = require('path')
const {
  GRAPH,
  GRAPH_VERSION,
  discoverIgAccount,
  gget,
  graphUrl,
  loadAppCredentials,
  loadToken,
  redact,
  saveToken,
} = require('./lib/instagramGraph')

const OUT_DIR = path.join(process.cwd(), '.cache', 'instagram')
const DAY_MS = 86400000
const ACCOUNT_METRICS = ['views', 'reach', 'accounts_engaged', 'total_interactions', 'profile_views', 'website_clicks']
const MEDIA_METRICS = ['views', 'reach', 'saved', 'shares', 'likes', 'comments', 'total_interactions']
// Asked one by one: Meta refuses a whole request when one metric does not fit the media type.
const MEDIA_EXTRA_METRICS = ['follows', 'profile_visits']
const REEL_EXTRA_METRICS = ['ig_reels_avg_watch_time']

// Growth experiment 30.11–27.12, owner decision 28.11.2026
// (.codex-temp/instagram/audit-2026-11/REPORT.md, section 4), extended to 24.01.2027 by the
// owner on 15.12.2026 (canon §10, levers were not executed). Weekly targets.
const EXPERIMENT = {
  title: 'Эксперимент 30.11–24.01',
  targets: [
    { key: 'nonFollowerViews', label: 'Просмотры неподписчиков в неделю', target: 3000, unit: 'count', weekly: true },
    { key: 'nonFollowerShare', label: 'Доля неподписчиков', target: 30, unit: 'pct' },
    { key: 'netFollowers', label: 'Чистый прирост за неделю', target: 30, unit: 'signed', weekly: true },
    { key: 'reelReachMedian', label: 'Медиана охвата Reel', target: 1500, unit: 'count' },
    { key: 'carouselSaveRateMedian', label: 'Медиана сохр/охват карусели', target: 1.5, unit: 'pct' },
    { key: 'bestShareRate', label: 'Пересылки/охват лучшего поста', target: 1, unit: 'pct' },
    { key: 'storyShare', label: 'Доля историй', target: 10, unit: 'pct' },
  ],
}

function isoDate(d) {
  return d.toISOString().slice(0, 10)
}

/** Previous Monday–Sunday relative to `now` (UTC calendar dates). */
function previousWeekWindow(now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const sinceMonday = (today.getUTCDay() + 6) % 7
  const thisMonday = new Date(today.getTime() - sinceMonday * DAY_MS)
  return {
    since: isoDate(new Date(thisMonday.getTime() - 7 * DAY_MS)),
    until: isoDate(new Date(thisMonday.getTime() - DAY_MS)),
  }
}

function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2)
}

/** Median without rounding — for ratios. */
function medianRaw(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

/** part / reach in percent; null when either is missing or reach is 0. */
function ratePct(part, reach) {
  if (!Number.isFinite(part) || !Number.isFinite(reach) || reach <= 0) return null
  return (100 * part) / reach
}

function windowDays(window) {
  return Math.round((Date.parse(`${window.until}T00:00:00Z`) - Date.parse(`${window.since}T00:00:00Z`)) / DAY_MS) + 1
}

/** follows_and_unfollows by follow_type: FOLLOWER = followed, NON_FOLLOWER = unfollowed. */
function netFromFollowsAndUnfollows(values) {
  if (!values) return null
  const follows = values.FOLLOWER
  const unfollows = values.NON_FOLLOWER
  if (!Number.isFinite(follows) && !Number.isFinite(unfollows)) return null
  const f = Number.isFinite(follows) ? follows : 0
  const u = Number.isFinite(unfollows) ? unfollows : 0
  return { source: 'follows_and_unfollows', follows: f, unfollows: u, net: f - u }
}

/**
 * Net follower change from saved snapshots: the snapshot fetched closest to the window start
 * (and not after the window end) against the current followers_count.
 */
function snapshotGrowth(snapshots, window, current) {
  if (!Number.isFinite(current?.followers_count) || !current.fetched_at) return null
  const start = Date.parse(`${window.since}T00:00:00Z`)
  const end = Date.parse(`${window.until}T00:00:00Z`) + DAY_MS
  const fetchedNow = Date.parse(current.fetched_at)
  const candidates = (snapshots || []).filter((s) => {
    const t = Date.parse(s?.fetched_at)
    return Number.isFinite(t) && Number.isFinite(s?.profile?.followers_count) && t < end && t < fetchedNow
  })
  if (!candidates.length) return null
  const base = candidates.reduce((best, s) =>
    Math.abs(Date.parse(s.fetched_at) - start) < Math.abs(Date.parse(best.fetched_at) - start) ? s : best
  )
  const spanDays = Math.max(1, Math.round((fetchedNow - Date.parse(base.fetched_at)) / DAY_MS))
  return {
    source: 'snapshots',
    from: base.fetched_at.slice(0, 10),
    to: current.fetched_at.slice(0, 10),
    from_followers: base.profile.followers_count,
    to_followers: current.followers_count,
    net: current.followers_count - base.profile.followers_count,
    span_days: spanDays,
  }
}

function loadSnapshots(dir) {
  let files = []
  try {
    files = fs.readdirSync(dir).filter((f) => /^insights-.*\.json$/.test(f))
  } catch {
    return []
  }
  const out = []
  for (const f of files) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
      out.push({ fetched_at: j.fetched_at, profile: { followers_count: j.profile?.followers_count } })
    } catch {
      // a broken snapshot is skipped, not guessed
    }
  }
  return out
}

/** Values for the experiment block; null = Meta did not give the inputs. */
function experimentValues({ window, account, breakdowns, media, growth }) {
  const days = windowDays(window)
  const perWeek = (v) => (v == null ? null : (v * 7) / days)
  // An empty breakdown (Meta answered without results) is «нет данных», not 0 % of the views.
  const filled = (shares) => (shares && Object.keys(shares).length ? shares : null)
  const followType = filled(breakdowns?.follow_type)
  const productType = filled(breakdowns?.media_product_type)
  const nonShare = followType ? followType.NON_FOLLOWER ?? followType.NON_FOLLOWERS ?? 0 : null
  const nonViews = Number.isFinite(account?.views) && nonShare != null ? Math.round((account.views * nonShare) / 100) : null
  const reels = media.filter((m) => m.media_product_type === 'REELS')
  const carousels = media.filter((m) => m.media_type === 'CAROUSEL_ALBUM')
  const shareRates = media.map((m) => ratePct(m.shares, m.reach)).filter((x) => x != null)
  const growthWeekly = growth ? (growth.net * 7) / (growth.source === 'snapshots' ? growth.span_days : days) : null
  return {
    days,
    nonFollowerViews: { value: nonViews, weekly: perWeek(nonViews) },
    nonFollowerShare: { value: nonShare },
    netFollowers: { value: growth ? growth.net : null, weekly: growthWeekly },
    reelReachMedian: { value: medianRaw(reels.map((m) => m.reach)) },
    carouselSaveRateMedian: { value: medianRaw(carousels.map((m) => ratePct(m.saved, m.reach))) },
    bestShareRate: { value: shareRates.length ? Math.max(...shareRates) : null },
    storyShare: { value: productType ? productType.STORY ?? 0 : null },
  }
}

// Content lines of the canon §11 (Instagram analysis 15.12.2026). A post belongs to the line named
// in the first caption line: Kraków is checked first, because «из Кракова» is our Polish hub and the
// analysis compares exactly those posts with the rest of Poland and with Belarus.
const LINES = [
  { key: 'krakow', label: 'Краков в 1-й строке', pattern: /Краков|Krak[oó]w/i },
  { key: 'belarus', label: 'Беларусь', pattern: /Беларус|Белорус|Минск|Гродн|Брест|Гомел|Витеб|Могил|Вязынк|Жилич/i },
  {
    key: 'poland',
    label: 'Польша',
    pattern: /Польш|Польск|Polsk|Катовиц|Варшав|Вроцлав|Гданьск|Познан|Лодз|Торун|Татр|Бескид|Закопан|Щавниц|Бытом|Сосновец|Сонч/i,
  },
]
const OTHER_LINE = { key: 'other', label: 'Другие страны' }

/** Line of a post by the first line of its caption. */
function classifyLine(caption) {
  const first = String(caption || '').split('\n')[0]
  return LINES.find((l) => l.pattern.test(first)) || OTHER_LINE
}

/**
 * Per line and format: count, median views and reach, median (saves + shares) / reach, total saves
 * and follows. Views and follows are what canon §11 judges the Polish line by; Meta gives no
 * per-post follows for Reels, so `follows` is null when no post of the group has the value.
 */
function lineStats(media) {
  const groups = new Map()
  for (const m of media) {
    const line = classifyLine(m.caption)
    const format = m.media_product_type === 'REELS' ? 'Reel' : 'лента'
    const key = `${line.key}:${format}`
    if (!groups.has(key)) groups.set(key, { line: line.label, format, items: [] })
    groups.get(key).items.push(m)
  }
  const order = [...LINES, OTHER_LINE].map((l) => l.label)
  return [...groups.values()]
    .sort((a, b) => order.indexOf(a.line) - order.indexOf(b.line) || a.format.localeCompare(b.format))
    .map(({ line, format, items }) => ({
      line,
      format,
      count: items.length,
      viewsMedian: medianRaw(items.map((m) => m.views)),
      reachMedian: medianRaw(items.map((m) => m.reach)),
      keepRateMedian: medianRaw(
        items.map((m) => ratePct((Number.isFinite(m.saved) ? m.saved : 0) + (Number.isFinite(m.shares) ? m.shares : 0), m.reach))
      ),
      saved: items.reduce((sum, m) => sum + (Number.isFinite(m.saved) ? m.saved : 0), 0),
      follows: items.some((m) => Number.isFinite(m.follows))
        ? items.reduce((sum, m) => sum + (Number.isFinite(m.follows) ? m.follows : 0), 0)
        : null,
    }))
}

/** Leader = views at least 2× the median of the week's reels; outsider = fewest views. */
function pickLeaderAndOutsider(reels) {
  const withViews = reels.filter((r) => Number.isFinite(r.views))
  const med = median(withViews.map((r) => r.views))
  if (!withViews.length) return { median: med, leader: null, outsider: null }
  const sorted = [...withViews].sort((a, b) => b.views - a.views)
  const top = sorted[0]
  return {
    median: med,
    leader: med && top.views >= 2 * med ? top : null,
    outsider: sorted.length > 1 ? sorted[sorted.length - 1] : null,
  }
}

function parseArgs(argv) {
  const args = {
    exchange: argv.includes('--exchange'),
    exchangeCode: argv.includes('--exchange-code'),
    authUrl: argv.includes('--auth-url'),
  }
  for (const key of ['since', 'until']) {
    const i = argv.indexOf(`--${key}`)
    if (i >= 0) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(argv[i + 1] || '')) throw new Error(`--${key} expects YYYY-MM-DD`)
      args[key] = argv[i + 1]
    }
  }
  return args
}

const REQUIRED_PERMISSIONS = [
  'instagram_basic',
  'instagram_manage_insights',
  'pages_show_list',
  'pages_read_engagement',
  // the Page is owned through Business Manager: without it /me/accounts comes back empty
  'business_management',
]
// Consent is asked for the site's publish grant set too, so re-consent never narrows it.
const AUTH_SCOPES = [...REQUIRED_PERMISSIONS, 'instagram_content_publish']

function buildAuthUrl({ appId, redirectUri }) {
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: AUTH_SCOPES.join(','),
  })}`
}

/** Accepts the redirect address (…/callback/?code=…#_=_), any text containing it, or the bare code. */
function extractCode(input) {
  const text = String(input || '').trim()
  if (!text) throw new Error('Nothing on stdin — copy the redirect address first.')
  const m = text.match(/[?&]code=([^&#\s"'<>]+)/)
  if (m) return decodeURIComponent(m[1])
  if (/\s|^https?:\/\//.test(text)) throw new Error('The text has no ?code= parameter — approve the consent dialog first.')
  return text
}

async function persistPageToken(userToken) {
  const { appId, appSecret } = loadAppCredentials()
  const longLived = await gget(
    `${GRAPH}/oauth/access_token?${new URLSearchParams({
      grant_type: 'fb_exchange_token',
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: userToken,
    })}`
  )
  const perms = await gget(graphUrl('me/permissions', {}, longLived.access_token))
  const granted = (perms.data || []).filter((p) => p.status === 'granted').map((p) => p.permission)
  console.log(`Granted: ${granted.join(', ') || 'none'}`)
  // Keep the user token first: a failed Page lookup stays diagnosable without a new consent.
  saveToken({ access_token: longLived.access_token, token_kind: 'user', obtained_at: new Date().toISOString() })
  const account = await discoverIgAccount(longLived.access_token)
  if (!account.pageToken) throw new Error('Page access token missing — the token needs pages_show_list.')
  saveToken({
    access_token: account.pageToken,
    ig_user_id: account.id,
    token_kind: 'page',
    obtained_at: new Date().toISOString(),
    granted_permissions: granted,
  })
  const missing = REQUIRED_PERMISSIONS.filter((p) => !granted.includes(p))
  console.log(`Saved non-expiring Page token for @${account.username} (ig id ${account.id}).`)
  console.log(missing.length ? `MISSING permissions: ${missing.join(', ')}` : 'All required permissions granted.')
}

async function exchangeCode() {
  const { appId, appSecret, redirectUri } = loadAppCredentials()
  const code = extractCode(fs.readFileSync(0, 'utf8'))
  const j = await gget(
    `${GRAPH}/oauth/access_token?${new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    })}`
  )
  await persistPageToken(j.access_token)
}

async function tryGet(errors, label, url) {
  try {
    return await gget(url)
  } catch (e) {
    if (e.code === 190) throw e
    errors[label] = redact(e.message).slice(0, 200)
    return null
  }
}

function totalValue(entry) {
  return entry && entry.total_value ? entry.total_value.value : null
}

function breakdownShares(entry) {
  const results = entry?.total_value?.breakdowns?.[0]?.results || []
  const total = results.reduce((s, r) => s + (r.value || 0), 0)
  const out = {}
  for (const r of results) out[(r.dimension_values || []).join('/')] = total ? Math.round((1000 * r.value) / total) / 10 : 0
  return out
}

function breakdownValues(entry) {
  const results = entry?.total_value?.breakdowns?.[0]?.results
  if (!results) return null
  const out = {}
  for (const r of results) out[(r.dimension_values || []).join('/')] = r.value
  return out
}

function toWarsawHours(day) {
  if (!day) return null
  const dayStart = Date.parse(day.end_time) - DAY_MS
  const hourOf = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Warsaw' })
  const out = {}
  for (const [h, value] of Object.entries(day.value)) out[Number(hourOf.format(dayStart + Number(h) * 3600000))] = value
  return out
}

async function collect(window) {
  const { token, igUserId: savedId } = loadToken()
  const igId = savedId || (await discoverIgAccount(token)).id
  const errors = {}
  const since = Math.floor(Date.parse(`${window.since}T00:00:00Z`) / 1000)
  const until = Math.floor(Date.parse(`${window.until}T00:00:00Z`) / 1000) + 86400

  const profile = await gget(graphUrl(igId, { fields: 'username,followers_count,media_count' }, token))

  const account = {}
  for (const metric of ACCOUNT_METRICS) {
    const j = await tryGet(
      errors,
      `account.${metric}`,
      graphUrl(`${igId}/insights`, { metric, metric_type: 'total_value', period: 'day', since, until }, token)
    )
    account[metric] = totalValue(j?.data?.[0])
  }
  const breakdowns = {}
  for (const breakdown of ['follow_type', 'media_product_type']) {
    const j = await tryGet(
      errors,
      `views.${breakdown}`,
      graphUrl(
        `${igId}/insights`,
        { metric: 'views', metric_type: 'total_value', period: 'day', breakdown, since, until },
        token
      )
    )
    breakdowns[breakdown] = j ? breakdownShares(j.data?.[0]) : null
  }
  const fu = await tryGet(
    errors,
    'account.follows_and_unfollows',
    graphUrl(
      `${igId}/insights`,
      { metric: 'follows_and_unfollows', metric_type: 'total_value', period: 'day', breakdown: 'follow_type', since, until },
      token
    )
  )
  account.follows_and_unfollows = fu ? breakdownValues(fu.data?.[0]) : null
  if (fu && !account.follows_and_unfollows) errors['account.follows_and_unfollows'] = 'ответ без разбивки follow_type'
  const audience = {}
  for (const breakdown of ['country', 'city']) {
    const j = await tryGet(
      errors,
      `audience.${breakdown}`,
      graphUrl(
        `${igId}/insights`,
        { metric: 'follower_demographics', metric_type: 'total_value', period: 'lifetime', timeframe: 'this_month', breakdown },
        token
      )
    )
    const results = j?.data?.[0]?.total_value?.breakdowns?.[0]?.results || []
    audience[breakdown] = results
      .map((r) => ({ name: (r.dimension_values || []).join('/'), value: r.value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10)
  }
  // The newest days come back empty, and hour keys count from the Pacific midnight the day
  // starts at — take the latest filled day and re-key it to Europe/Warsaw hours.
  const now = Math.floor(Date.now() / 1000)
  const online = await tryGet(
    errors,
    'audience.online_followers',
    graphUrl(`${igId}/insights`, { metric: 'online_followers', period: 'lifetime', since: now - 6 * 86400, until: now - 86400 }, token)
  )
  audience.online_followers_by_hour = toWarsawHours(
    (online?.data?.[0]?.values || []).filter((v) => Object.keys(v.value || {}).length).at(-1)
  )

  const media = []
  let url = graphUrl(
    `${igId}/media`,
    { fields: 'id,caption,permalink,timestamp,media_type,media_product_type,like_count,comments_count', limit: 50 },
    token
  )
  while (url) {
    const page = await gget(url)
    const items = page.data || []
    for (const m of items) {
      const ts = Date.parse(m.timestamp) / 1000
      if (ts >= since && ts < until) media.push(m)
    }
    const oldest = items.length ? Date.parse(items[items.length - 1].timestamp) / 1000 : 0
    url = oldest >= since && page.paging?.next ? page.paging.next : ''
  }
  for (const m of media) {
    const j = await tryGet(
      errors,
      `media.${m.id}`,
      graphUrl(`${m.id}/insights`, { metric: MEDIA_METRICS.join(',') }, token)
    )
    for (const entry of j?.data || []) m[entry.name] = entry.values?.[0]?.value ?? totalValue(entry)
    if (m.likes == null) m.likes = m.like_count
    if (m.comments == null) m.comments = m.comments_count
    const extras = [...MEDIA_EXTRA_METRICS, ...(m.media_product_type === 'REELS' ? REEL_EXTRA_METRICS : [])]
    for (const metric of extras) {
      const e = await tryGet(
        errors,
        `media.${metric} (${m.media_product_type})`,
        graphUrl(`${m.id}/insights`, { metric }, token)
      )
      const entry = e?.data?.find((d) => d.name === metric)
      m[metric] = entry ? entry.values?.[0]?.value ?? totalValue(entry) ?? null : null
    }
  }
  const fetchedAt = new Date().toISOString()
  const growth =
    netFromFollowsAndUnfollows(account.follows_and_unfollows) ||
    snapshotGrowth(loadSnapshots(OUT_DIR), window, { followers_count: profile.followers_count, fetched_at: fetchedAt })
  return { window, fetched_at: fetchedAt, profile, account, breakdowns, growth, audience, media, errors }
}

const fmt = (v) => (v == null ? 'нет данных' : typeof v === 'number' ? v.toLocaleString('ru-RU') : String(v))
const fmtNum = (v, digits = 0) =>
  v == null ? 'нет данных' : v.toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
const fmtPct = (v) => (v == null ? 'нет данных' : `${fmtNum(v, v < 1 ? 2 : 1)} %`)
const fmtSigned = (v) => (v == null ? 'нет данных' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtNum(Math.abs(v), 1)}`)
/** Reels average watch time comes in milliseconds. */
const fmtWatch = (m) =>
  m.media_product_type !== 'REELS' ? '—' : Number.isFinite(m.ig_reels_avg_watch_time) ? fmtNum(m.ig_reels_avg_watch_time / 1000, 1) : 'нет данных'

function fmtTarget(t) {
  if (t.unit === 'pct') return `≥ ${fmtNum(t.target, 1)} %`
  if (t.unit === 'signed') return `≥ +${fmtNum(t.target)}`
  return `≥ ${fmtNum(t.target)}`
}

function renderExperiment(values) {
  const lines = [
    '',
    `### ${EXPERIMENT.title}`,
    '',
    '| Метрика | Сейчас | Цель | Достигнута |',
    '| --- | --- | --- | --- |',
  ]
  const show = (unit, v) => (unit === 'pct' ? fmtPct(v) : unit === 'signed' ? fmtSigned(v) : fmtNum(v))
  for (const t of EXPERIMENT.targets) {
    const v = values[t.key]
    const compared = t.weekly ? v.weekly : v.value
    let now = show(t.unit, v.value)
    if (t.weekly && v.value != null && v.weekly != null && Math.abs(v.weekly - v.value) > 0.05) {
      now += ` (≈ ${show(t.unit, v.weekly)} в неделю)`
    }
    if (t.key === 'netFollowers' && v.note) now += `, ${v.note}`
    const done = compared == null ? '—' : compared >= t.target ? 'да' : 'нет'
    lines.push(`| ${t.label} | ${now} | ${fmtTarget(t)} | ${done} |`)
  }
  return lines
}

const roundOrNull = (v) => (v == null ? null : Math.round(v))

function renderLines(stats) {
  if (!stats.length) return []
  return [
    '',
    '### По линиям (канон §11)',
    '',
    '| Линия | Формат | Шт. | Медиана просмотров (все) | Медиана охвата | Сохр.+пересл./охват, медиана | Сохранений | Подписок с поста |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...stats.map(
      (r) =>
        `| ${r.line} | ${r.format} | ${r.count} | ${fmt(roundOrNull(r.viewsMedian))} | ${fmt(roundOrNull(r.reachMedian))} | ${fmtPct(r.keepRateMedian)} | ${fmt(r.saved)} | ${fmt(r.follows)} |`
    ),
    '',
    'Подписки с Reel Meta не отдаёт («нет данных»); рост линии Польша смотри по просмотрам и по чистому приросту недели.',
  ]
}

function growthLine(growth) {
  if (!growth) return 'нет данных'
  if (growth.source === 'follows_and_unfollows') {
    return `${fmtSigned(growth.net)} (подписались ${fmtNum(growth.follows)}, отписались ${fmtNum(growth.unfollows)})`
  }
  return `${fmtSigned(growth.net)} — по снимкам ${growth.from} → ${growth.to}, ${growth.span_days} дн. (${fmtNum(growth.from_followers)} → ${fmtNum(growth.to_followers)})`
}

function renderMarkdown(data) {
  const { window, profile, account, breakdowns, audience, media, errors } = data
  const growth = data.growth ?? null
  const reels = media.filter((m) => m.media_product_type === 'REELS')
  const { median: med, leader, outsider } = pickLeaderAndOutsider(reels)
  const followerShare = breakdowns.follow_type?.FOLLOWER ?? breakdowns.follow_type?.FOLLOWERS
  const storyShare = breakdowns.media_product_type ? breakdowns.media_product_type.STORY ?? 0 : null
  const exp = experimentValues({ window, account, breakdowns, media, growth })
  if (growth?.source === 'snapshots') exp.netFollowers.note = `по снимкам ${growth.from} → ${growth.to}`
  const title = (m) => (m.caption || '').split('\n')[0].slice(0, 60)
  const lines = [
    `## Instagram @${profile.username}: ${window.since} … ${window.until}`,
    '',
    '| Метрика | Значение |',
    '| --- | --- |',
    `| Просмотры | ${fmt(account.views)} |`,
    `| Охват (зрители) | ${fmt(account.reach)} |`,
    `| Доля подписчиков в просмотрах | ${followerShare == null ? 'нет данных' : `${followerShare}%`} |`,
    `| Просмотры от неподписчиков | ${fmtNum(exp.nonFollowerViews.value)}${exp.nonFollowerShare.value == null ? '' : ` (${fmtNum(exp.nonFollowerShare.value, 1)}% от просмотров)`} |`,
    `| Чистый прирост подписчиков | ${growthLine(growth)} |`,
    `| Взаимодействия | ${fmt(account.total_interactions)} |`,
    `| Вовлечённые аккаунты | ${fmt(account.accounts_engaged)} |`,
    `| Визиты профиля | ${fmt(account.profile_views)} |`,
    `| Клики на внешнюю ссылку | ${fmt(account.website_clicks)} |`,
    `| Доля историй в просмотрах | ${storyShare == null ? 'нет данных' : `${storyShare}%`} |`,
    `| Подписчики | ${fmt(profile.followers_count)} |`,
    `| Медиана ролика | ${fmt(med)} (${reels.length} шт.) |`,
    '',
    '| Дата | Тип | Публикация | Просмотры | Охват | Лайки | Комм. | Сохр. | Репосты | Сохр./охват | Пересл./охват | Подписки | Визиты профиля | Ср. просмотр, с |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...[...media]
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .map(
        (m) =>
          `| ${m.timestamp.slice(0, 10)} | ${m.media_product_type} | [${title(m) || m.id}](${m.permalink}) | ${fmt(m.views)} | ${fmt(m.reach)} | ${fmt(m.likes)} | ${fmt(m.comments)} | ${fmt(m.saved)} | ${fmt(m.shares)} | ${fmtPct(ratePct(m.saved, m.reach))} | ${fmtPct(ratePct(m.shares, m.reach))} | ${fmt(m.follows)} | ${fmt(m.profile_visits)} | ${fmtWatch(m)} |`
      ),
    ...renderExperiment(exp),
    ...renderLines(lineStats(media)),
    '',
    `Лидер (≥2× медианы): ${leader ? `${title(leader)} — ${fmt(leader.views)}` : 'нет'}`,
    `Аутсайдер: ${outsider ? `${title(outsider)} — ${fmt(outsider.views)}` : 'нет'}`,
    '',
    `Топ стран: ${audience.country.map((r) => `${r.name} ${r.value}`).join(', ') || 'нет данных'}`,
    `Топ городов: ${audience.city.map((r) => `${r.name} ${r.value}`).join(', ') || 'нет данных'}`,
  ]
  if (audience.online_followers_by_hour) {
    const hours = Object.entries(audience.online_followers_by_hour).sort((a, b) => b[1] - a[1])
    const list = (items) => items.map(([h, v]) => `${h}:00 — ${v}`).join(', ')
    lines.push(`Пик онлайна подписчиков (час по Варшаве): ${list(hours.slice(0, 4))}`)
    lines.push(`Провал онлайна (час по Варшаве): ${list(hours.slice(-4).reverse())}`)
  }
  if (Object.keys(errors).length) {
    lines.push('', 'Meta не отдала:', ...Object.entries(errors).map(([k, v]) => `- ${k}: ${v}`))
  }
  return lines.join('\n')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.authUrl) return console.log(buildAuthUrl(loadAppCredentials()))
  if (args.exchangeCode) return exchangeCode()
  if (args.exchange) return persistPageToken(loadToken().token)
  const window = args.since && args.until ? { since: args.since, until: args.until } : previousWeekWindow()
  const data = await collect(window)
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const outPath = path.join(OUT_DIR, `insights-${window.since}_${window.until}.json`)
  fs.writeFileSync(outPath, JSON.stringify(data, null, 2))
  console.log(renderMarkdown(data))
  console.log(`\nRaw data → ${path.relative(process.cwd(), outPath)}`)
}

if (require.main === module) {
  main().catch((e) => {
    console.error('\nERROR:', redact(e.message))
    process.exitCode = 1
  })
}

module.exports = {
  EXPERIMENT,
  buildAuthUrl,
  classifyLine,
  experimentValues,
  extractCode,
  lineStats,
  median,
  medianRaw,
  netFromFollowsAndUnfollows,
  parseArgs,
  pickLeaderAndOutsider,
  previousWeekWindow,
  ratePct,
  renderMarkdown,
  snapshotGrowth,
  toWarsawHours,
  windowDays,
}
