import { routeMetadata } from '@/utils/seoRoutes/routeMetadata';
import { UPSERT_TRAVEL_NEW_PATH, buildUpsertTravelSeoText } from './upsertTravelSeo';

// Keep both named documents private and point them at the same canonical URL.
export function buildNewTravelMetadata() {
  return routeMetadata({
    ...buildUpsertTravelSeoText(true),
    canonical: UPSERT_TRAVEL_NEW_PATH,
    robots: 'noindex, nofollow',
  });
}
