/* global module */
// #4366: места статьи в JSON-LD (`contentLocation`). AI-ответам и картам нужна
// разметка того, о чём статья и где это. Источник — точки маршрута
// `travelAddress` (`coord` = "lat,lng"); точка без координат или без названия в
// разметку не идёт, выдуманных мест нет. Один модуль на серверную
// (`utils/travelArticleJsonLd.js`) и клиентскую (`utils/travelSeo.ts`) разметку.
const MAX_ARTICLE_PLACES = 10

function parseTravelPointCoord(value) {
  const parts = String(value || '').split(',')
  if (parts.length !== 2) return null
  const [latitude, longitude] = parts.map((part) => Number(part.trim()))
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) return null
  return { latitude, longitude }
}

// Адрес точки бывает двуязычным: «Усадьба … в Красном Береге / Сядзіба …». В
// разметку идёт первая часть — язык статьи.
function travelPointPlaceName(address) {
  return String(address || '').split(' / ')[0].replace(/\s+/g, ' ').trim().slice(0, 200)
}

/** Place с GeoCoordinates на каждую точку статьи с координатами, без повторов, не больше 10. */
function buildTravelArticlePlaces(travel) {
  const points = travel && Array.isArray(travel.travelAddress) ? travel.travelAddress : []
  const seen = new Set()
  const places = []
  for (const point of points) {
    if (places.length >= MAX_ARTICLE_PLACES) break
    const geo = parseTravelPointCoord(point && point.coord)
    const name = travelPointPlaceName(point && point.address)
    if (!geo || !name) continue
    const key = `${geo.latitude},${geo.longitude}`
    if (seen.has(key)) continue
    seen.add(key)
    places.push({ '@type': 'Place', name, geo: { '@type': 'GeoCoordinates', ...geo } })
  }
  return places
}

module.exports = { MAX_ARTICLE_PLACES, buildTravelArticlePlaces }
