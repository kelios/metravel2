/* global module, require */
const { travelAuthorProfileUrl } = require('./travelAuthorProfile')
const { readTravelArticleDates } = require('./travelContentUpdatedAt')
const { buildTravelArticlePlaces } = require('./travelArticlePlaces')

const SITE_URL = 'https://metravel.by'

function buildTravelArticleStructuredData({ headline, description, canonical, image, travel, language, authorSameAs }) {
  const cleanHeadline = String(headline || '').trim()
  if (!cleanHeadline || !canonical) return null
  const authorName = String(
    travel?.user?.display_name || travel?.user?.name || travel?.userName || travel?.authorName || '',
  ).trim() || 'MeTravel'
  const payload = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: cleanHeadline,
    description: String(description || '').trim(),
    mainEntityOfPage: canonical,
    url: canonical,
    ...(language ? { inLanguage: language } : {}),
    publisher: {
      '@type': 'Organization',
      name: 'MeTravel',
      url: SITE_URL,
      // #1612: /assets/icons/ is closed by robots.txt; the site Organization logo
      // in app/+html.tsx is the same mark at the public root.
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/apple-touch-icon.png` },
    },
    author: { '@type': 'Person', name: authorName },
  }
  // #3237: профиль автора на сайте.
  const authorUrl = travelAuthorProfileUrl(travel)
  if (authorUrl) payload.author.url = authorUrl
  // `sameAs` — только соцсети из публичного профиля автора (#3240), пустые не пишем.
  if (authorUrl && Array.isArray(authorSameAs) && authorSameAs.length) payload.author.sameAs = authorSameAs.slice()
  if (image) payload.image = [image]
  // #3365: точный published_at и цепочка lastmod sitemap (#3344).
  // Оценочная дата, created_at похода и технический updated_at в datePublished не идут.
  const articleDates = readTravelArticleDates(travel)
  if (articleDates.datePublished) payload.datePublished = articleDates.datePublished
  if (articleDates.dateModified) payload.dateModified = articleDates.dateModified
  // #4366: места статьи с координатами.
  const places = buildTravelArticlePlaces(travel)
  if (places.length) payload.contentLocation = places
  return payload
}

function buildTravelBreadcrumbStructuredData({ headline, canonical }) {
  if (!headline || !canonical) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Главная', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Путешествия', item: `${SITE_URL}/travelsby` },
      { '@type': 'ListItem', position: 3, name: headline, item: canonical },
    ],
  }
}

module.exports = { buildTravelArticleStructuredData, buildTravelBreadcrumbStructuredData }
