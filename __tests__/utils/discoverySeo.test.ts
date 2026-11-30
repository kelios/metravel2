import {
  createMapStructuredData,
  createQuestCatalogStructuredData,
  createQuestDetailStructuredData,
} from '@/utils/discoverySeo';
import { expectQuestEntityInSchemaDomain } from '../fixtures/questEntitySchemaDomain';

const WEBSITE_ID = 'https://metravel.by/#website';

type GraphNode = Record<string, unknown>;

function expectPageScopedGraph(
  jsonLd: { '@graph': GraphNode[] },
  expectedTypes: Array<string | string[]>,
) {
  const graph = jsonLd['@graph'];

  // #1639: app/+html.tsx is the single owner of the global WebSite and
  // Organization nodes; hydrated discovery payloads retain only @id links.
  expect(graph.map((node) => node['@type'])).toEqual(expectedTypes);
  expect(
    graph.filter((node) => node['@type'] === 'Organization' || node['@type'] === 'WebSite'),
  ).toEqual([]);
  expect(graph[0]).toEqual(
    expect.objectContaining({
      isPartOf: { '@id': WEBSITE_ID },
    }),
  );
}

describe('discoverySeo', () => {
  it('creates structured data for the map page', () => {
    const jsonLd = createMapStructuredData({
      canonical: 'https://metravel.by/map',
      title: 'Карта маршрутов и достопримечательностей Беларуси | MeTravel',
      description: 'Интерактивная карта путешествий.',
      entries: [
        {
          name: 'Мирский замок',
          url: '/travels/mirskii-zamok',
          lat: 53.4529,
          lng: 26.4722,
          categoryName: 'Замок',
        },
      ],
    });

    expect(jsonLd['@graph']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          '@type': 'CollectionPage',
          '@id': 'https://metravel.by/map#webpage',
        }),
        expect.objectContaining({
          '@type': 'ItemList',
          '@id': 'https://metravel.by/map#items',
        }),
        expect.objectContaining({
          '@type': 'BreadcrumbList',
          '@id': 'https://metravel.by/map#breadcrumb',
        }),
      ])
    );
    expectPageScopedGraph(jsonLd, ['CollectionPage', 'ItemList', 'BreadcrumbList']);
  });

  it('creates page-scoped structured data for the quest map', () => {
    const jsonLd = createMapStructuredData({
      canonical: 'https://metravel.by/quests/map',
      title: 'Карта квестов | MeTravel',
      description: 'Городские квесты на карте.',
      entries: [
        {
          name: 'Минский цмок',
          url: '/quests/minsk/minsk-cmok',
          lat: 53.9,
          lng: 27.56,
          categoryName: 'Квест',
        },
      ],
    });

    expect(jsonLd['@graph']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          '@type': 'CollectionPage',
          '@id': 'https://metravel.by/quests/map#webpage',
        }),
        expect.objectContaining({
          '@type': 'ItemList',
          '@id': 'https://metravel.by/quests/map#items',
        }),
        expect.objectContaining({
          '@type': 'BreadcrumbList',
          '@id': 'https://metravel.by/quests/map#breadcrumb',
        }),
      ]),
    );
    expectPageScopedGraph(jsonLd, ['CollectionPage', 'ItemList', 'BreadcrumbList']);
  });

  it('creates structured data for quests catalog', () => {
    const jsonLd = createQuestCatalogStructuredData({
      canonical: 'https://metravel.by/quests',
      title: 'Квесты | MeTravel',
      description: 'Каталог квестов.',
      quests: [
        {
          id: 'minsk-cmok',
          cityId: 'minsk',
          title: 'Минский цмок',
          cityName: 'Минск',
          countryName: 'Беларусь',
          lat: 53.9,
          lng: 27.56,
          durationMin: 90,
          cover: 'https://cdn.metravel.by/quests/minsk.jpg',
        },
      ],
    });

    expect(jsonLd['@graph']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          '@type': 'CollectionPage',
          '@id': 'https://metravel.by/quests#webpage',
        }),
        expect.objectContaining({
          '@type': 'ItemList',
          '@id': 'https://metravel.by/quests#items',
        }),
      ])
    );
    expectPageScopedGraph(jsonLd, ['CollectionPage', 'ItemList', 'BreadcrumbList']);
  });

  // #3360: JSON-LD языкового хаба уходит в серверный HTML — элементы ведут
  // на страницы языка хаба, а не на русские адреса.
  it('points the items of a language hub to the pages in its language', () => {
    const jsonLd = createQuestCatalogStructuredData({
      canonical: 'https://metravel.by/en/quests',
      title: 'Quests | MeTravel',
      description: 'Quest catalogue.',
      quests: [{ id: 'krakow-dragon', cityId: '1', title: 'Kraków Quest: The Wawel Dragon' }],
      localeHub: 'en',
    });
    expect(JSON.stringify(jsonLd)).toContain('https://metravel.by/en/quests/1/krakow-dragon');
    expect(JSON.stringify(jsonLd)).not.toContain('https://metravel.by/quests/1/krakow-dragon');
  });

  it.each([null, 'en'] as const)('omits missing route segments from quest catalogue URLs (%s)', (localeHub) => {
    const jsonLd = createQuestCatalogStructuredData({
      canonical: `https://metravel.by${localeHub ? `/${localeHub}` : ''}/quests`,
      title: 'Quests | MeTravel',
      description: 'Quest catalogue.',
      quests: [
        { id: 'null', cityId: '32', title: 'Missing slug' },
        { id: 'kaunas-capital', cityId: 'null', title: 'Missing city' },
        { id: 'kaunas-capital', cityId: '32', title: 'Kaunas' },
      ],
      localeHub,
    });
    const serialized = JSON.stringify(jsonLd);
    expect(serialized).not.toContain('/quests/32/null');
    expect(serialized).not.toContain('/quests/null/kaunas-capital');
    expect(serialized).toContain('/quests/32/kaunas-capital');
  });

  it('creates the quest detail graph around the shared TouristTrip entity, without route facts it cannot know', () => {
    const jsonLd = createQuestDetailStructuredData({
      canonical: 'https://metravel.by/quests/minsk/minsk-cmok',
      title: 'Минский цмок | MeTravel',
      crumbName: 'Минский цмок',
      description: 'Маршрут и задания городского квеста.',
      cityName: 'Минск',
      coverUrl: 'https://cdn.metravel.by/quests/minsk.jpg',
      inLanguage: 'ru',
    });

    expect(jsonLd['@graph']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          '@type': 'WebPage',
          '@id': 'https://metravel.by/quests/minsk/minsk-cmok#webpage',
          mainEntity: { '@id': 'https://metravel.by/quests/minsk/minsk-cmok#quest' },
        }),
        expect.objectContaining({
          '@type': 'BreadcrumbList',
          '@id': 'https://metravel.by/quests/minsk/minsk-cmok#breadcrumb',
        }),
      ])
    );
    expect(jsonLd['@graph'][1]).toEqual({
      '@type': ['TouristTrip', 'CreativeWork'],
      '@id': 'https://metravel.by/quests/minsk/minsk-cmok#quest',
      name: 'Минский цмок',
      description: 'Маршрут и задания городского квеста.',
      url: 'https://metravel.by/quests/minsk/minsk-cmok',
      mainEntityOfPage: 'https://metravel.by/quests/minsk/minsk-cmok',
      inLanguage: 'ru',
      provider: { '@type': 'Organization', name: 'MeTravel', url: 'https://metravel.by' },
      image: ['https://cdn.metravel.by/quests/minsk.jpg'],
      contentLocation: { '@type': 'City', name: 'Минск' },
    });
    expectQuestEntityInSchemaDomain(jsonLd['@graph'][1] as Record<string, unknown>);
    expectPageScopedGraph(jsonLd, ['WebPage', ['TouristTrip', 'CreativeWork'], 'BreadcrumbList']);
  });
});
