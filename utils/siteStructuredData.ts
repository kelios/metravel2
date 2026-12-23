import { METRAVEL_SOCIAL_LINKS } from '@/constants/socialLinks';
import { translate as i18nT } from '@/i18n'

/** Schema.org-граф сайта, общий для всех страниц; печатает его `app/+html.tsx`. */
export function buildSiteStructuredData(htmlLang: string) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://metravel.by/#organization',
        name: 'MeTravel',
        url: 'https://metravel.by',
        logo: {
          '@type': 'ImageObject',
          // #1612: /assets/icons/ is closed by robots.txt `Disallow`, so a
          // crawler-inaccessible logo URL failed schema validation even
          // though the file itself answered 200. apple-touch-icon.png is
          // the same MeTravel mark at the public root (not under any
          // Disallow rule) and is already deployed for the home-screen icon.
          url: 'https://metravel.by/apple-touch-icon.png',
        },
        sameAs: [
          METRAVEL_SOCIAL_LINKS.facebook,
          METRAVEL_SOCIAL_LINKS.instagram,
          METRAVEL_SOCIAL_LINKS.tiktok,
          METRAVEL_SOCIAL_LINKS.youtube,
        ],
      },
      {
        '@type': 'WebSite',
        '@id': 'https://metravel.by/#website',
        url: 'https://metravel.by',
        name: 'MeTravel',
        description: i18nT('seo:app.html.marshruty_zametki_i_foto_puteshestviy_po_bel_d49ad49f'),
        publisher: { '@id': 'https://metravel.by/#organization' },
        inLanguage: htmlLang,
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: 'https://metravel.by/search?search={search_term_string}',
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Service',
        '@id': 'https://metravel.by/#service',
        name: 'MeTravel',
        serviceType: i18nT('seo:app.html.platforma_dlya_poiska_i_publikatsii_marshrut_17ed22d3'),
        url: 'https://metravel.by',
        provider: { '@id': 'https://metravel.by/#organization' },
        areaServed: 'Worldwide',
        inLanguage: htmlLang,
      },
    ],
  };
}
