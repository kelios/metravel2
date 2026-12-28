import { buildNewTravelMetadata } from '@/components/travel/upsert/newTravelMetadata';

export { default } from '@/components/travel/upsert/LazyUpsertTravelRoute';

// Expo strips direct generateMetadata declarations from the client bundle.
export const generateMetadata = buildNewTravelMetadata;
