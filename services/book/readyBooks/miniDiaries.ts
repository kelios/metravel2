import discovery from '@/data/travelBooks/mini-diaries/discovery.json';
import type {MiniDiary} from '@/data/travelBooks/schema/miniDiaries';
import type {CatalogueCountry, CatalogueTheme} from './seriesCatalog';

// Discovery belongs to the website; changing a filter must not rewrite an immutable PDF edition.
export function selectMiniDiaries(diaries: MiniDiary[], theme: CatalogueTheme, country: CatalogueCountry) {
  return diaries.filter(diary => (country === 'all' || diary.country === country) &&
    (theme === 'all' || discovery.diaries.find(entry => entry.id === diary.id)?.theme === theme));
}

export function miniDiaryTrips(diary: MiniDiary) {
  const paths: Readonly<Record<string, string>> | undefined = discovery.diaries
    .find(entry => entry.id === diary.id)?.webArticlePathByPointId;
  return diary.stops.map((stop, index) => {
    const map = new URL(stop.mapUrl);
    const pointIds = map.searchParams.getAll('placeId');
    const preferredPath = map.origin === 'https://metravel.by' && map.pathname === '/map' &&
      pointIds.length === 1 && /^\d+$/.test(pointIds[0]) ? paths?.[pointIds[0]] : undefined;
    // The web trip can point to a dedicated guide without changing the PDF QR.
    const articleUrl = preferredPath && /^\/travels\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(preferredPath)
      ? new URL(preferredPath, map.origin).href : stop.articleUrl;
    return {
      ...stop,
      articleUrl,
      page: index + 3,
      pdfUrl: `${diary.pdf.uri}#page=${index + 3}`,
      sourceKind: new URL(articleUrl).pathname.startsWith('/quests/') ? 'quest' as const : 'article' as const,
    };
  });
}
