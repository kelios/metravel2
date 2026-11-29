import type { QuestPublicItem, QuestPublicProjection } from '@/utils/questPublicPage';
import { normalizeOgImageUrl } from '@/utils/seo';
import { buildQuestTouristTrip } from '@/utils/questTouristTrip';
import { translate } from '@/i18n';
import { questCatalogPathForLocale } from '@/utils/questLocaleHubs';

export function questPublicAlternates(data: QuestPublicProjection): Record<string, string> {
  if (data.versions.length < 2 || !data.ru_source_path) return {};
  return Object.fromEntries([...data.versions.map((version) => [version.locale, 'https://metravel.by' + version.path]),
    ['x-default', 'https://metravel.by' + data.ru_source_path]]);
}

/**
 * Квесты страницы-хаба для `ItemList`: один пункт на адрес квеста, в порядке первого
 * появления. Секции хаба вправе ссылаться на квест повторно (#3522: выбор по возрасту
 * над списком города), а список в разметке перечисляет каждый квест один раз.
 */
function questPublicListItems(sections: QuestPublicProjection['page']['sections']) {
  const seen = new Set<string>();
  return sections.flatMap((section) => section.items)
    .filter((item): item is QuestPublicItem & { path: string } => item.path !== null
      && /^\/quests\/[^/]+\/[^/]+$/.test(item.path) && !item.path.startsWith('/quests/country/'))
    .filter((item) => !seen.has(item.path) && Boolean(seen.add(item.path)))
    .map((item, index) => ({ '@type': 'ListItem', position: index + 1, url: 'https://metravel.by' + item.path, name: item.title }));
}

export type QuestPublicStructuredData = ReturnType<typeof buildQuestPublicStructuredData>;

export function buildQuestPublicStructuredData(data: QuestPublicProjection) {
  const { page } = data;
  const breadcrumb = { '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: translate('seoStatic:structuredData.home'), item: 'https://metravel.by/' },
    { '@type': 'ListItem', position: 2, name: translate('seoStatic:structuredData.quests'), item: 'https://metravel.by' + questCatalogPathForLocale(data.locale) },
    { '@type': 'ListItem', position: 3, name: page.heading, item: page.meta.canonical },
  ] };
  // #3238: the trip is named by the quest itself (the H1), not by the branded `<title>`.
  const entity = data.kind === 'detail' ? buildQuestTouristTrip({
    name: page.heading, description: page.meta.description, url: page.meta.canonical, inLanguage: data.locale,
    touristType: page.meta.tourist_type, image: normalizeOgImageUrl(page.meta.image),
    cityName: page.meta.city_name, tripFacts: data.trip_facts,
  }) : {
    '@type': 'ItemList', name: page.heading, url: page.meta.canonical,
    itemListElement: questPublicListItems(page.sections),
  };
  return { '@context': 'https://schema.org', '@graph': [entity, breadcrumb] };
}
