/* global module */

const LEGACY_ARTICLE_JSON_LD_MARKER = 'legacy-article';

function buildLegacyArticleJsonLd({ headline, description, canonical, image }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline,
    description,
    ...(canonical ? { url: canonical } : {}),
    ...(image ? { image } : {}),
    publisher: {
      '@type': 'Organization',
      name: 'MeTravel',
      url: 'https://metravel.by',
    },
  };
}

module.exports = { LEGACY_ARTICLE_JSON_LD_MARKER, buildLegacyArticleJsonLd };
