// Exclude both sides of redirects until the corresponding measurement closes.
// Keep comparison groups intact, even when a page cannot be edited this month.
const windows = {
  4333: ['galshtat-zimoi-solianaia-shakhta-panoramy-i-sneg-po-koleno'],
  4335: ['ekotropa-elnia-i-usadby-za-den-belarus'],
  5481: ['chto-posmotret-vokrug-krakova-18-marshrutov', 'chto-posmotret-riadom-s-krakovom-za-odin-den'],
  5482: ['kuda-poekhat-zimoi-iz-krakova-turbach-krynitsa-zakopane-drezden'],
  5490: ['morskoe-oko-v-mae-ozero-v-tatrakh-polsha'],
  5491: ['zakshuvek-biriuzovyi-karer-dlia-kupaniia-v-krakove'],
  5496: ['reka-isloch-gde-guliat-i-otdykhat-s-sobakoi'],
  5497: ['kuda-poekhat-v-belarusi-na-vykhodnye-4-marshruta', 'marshruty-vykhodnogo-dnia-iz-minska-13-poezdok'],
  5498: ['kuda-poekhat-zimoi-iz-minska-3-marshruta-iz-nashikh-poezdok'],
  3503: ['rozhdestvenskie-iarmarki-polshi-2026-krakov-vrotslav-katovitse-gdansk-poznan-varshava-daty-adresa-i-sovety'],
  3521: [
    'krasnyy-bereg', 'usadba-gatovskikh-v-krasnom-berege-sudby-voiny-i-pamiat',
    'glubokie-i-chistye-ozera-belarusi-bolduk-vechele-glublia-glubokoe',
    'ozero-khotomle-i-ozera-ovsishcheskoe-srednee-belarus', 'sandomir-chto-posmotret-za-den-zamok-i-podzemelia',
  ],
  4226: ['ozero-glubokoe-samoe-prozrachnoe-ozero-v-belarusi', 'ozero-glubokoe-odno-iz-samykh-prozrachnykh-ozer-v-belarusi'],
  4325: ['gory-polshi-19-peshikh-marshrutov'],
  4326: ['nesvizh-i-mir-rasstoianie-i-marshrut-na-dva-dnia'],
  4330: ['energylandia-polskiy-disneylend', 'energylandia-polskii-disneilend'],
}
const protectedSlugs = new Set(Object.values(windows).flat())
for (const { from, to } of require('../seo-redirects.json').redirects) {
  if (protectedSlugs.has(to)) protectedSlugs.add(from)
}
const DAY = 86400000
const iso = date => new Date(date).toISOString().slice(0, 10)

function finalPeriod(rows) {
  const dates = (rows || []).map(row => row.keys[0]).sort().slice(-28)
  if (dates.length !== 28 || dates.some((date, i) => date !== iso(Date.parse(dates[0]) + i * DAY))) {
    throw new Error('Для отбора нужны 28 последовательных дат GSC с окончательными данными')
  }
  return { startDate: dates[0], endDate: dates[27] }
}

async function monthlyPeriod(gsc, now = new Date()) {
  const endDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' }).format(now)
  const startDate = iso(Date.parse(endDate) - 34 * DAY)
  const result = await gsc({ startDate, endDate, dataState: 'final', dimensions: ['date'] })
  return { ...finalPeriod(result.rows), dataState: 'final' }
}

function selectMonthly(rows) {
  const totals = new Map()
  const pages = []
  for (const { keys, position, clicks, impressions } of rows) {
    const page = keys[0]
    const match = /^https:\/\/metravel\.by\/travels\/([^/?#]+)\/?$/.exec(page)
    if (!match || !Number.isFinite(position) || !Number.isFinite(clicks) || !(impressions > 0)) continue
    const bucket = Math.round(position)
    const group = totals.get(bucket) || { clicks: 0, impressions: 0 }
    group.clicks += clicks
    group.impressions += impressions
    totals.set(bucket, group)
    if (position < 4 || position > 10 || impressions < 150) continue
    const slug = decodeURIComponent(match[1])
    if (!protectedSlugs.has(slug)) pages.push({ page, slug, position, impressions, clicks, ctr: clicks / impressions })
  }
  const candidates = []
  for (const page of pages) {
    const group = totals.get(Math.round(page.position))
    const peerImpressions = group.impressions - page.impressions
    if (!peerImpressions) continue
    const expectedCtr = (group.clicks - page.clicks) / peerImpressions
    if (page.ctr < expectedCtr) candidates.push({ ...page, expectedCtr, peerImpressions })
  }
  return candidates.sort((a, b) => b.impressions - a.impressions)
}

module.exports = { finalPeriod, monthlyPeriod, selectMonthly }
