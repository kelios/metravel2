import type { CatalogSpatialFilters } from '@/api/placesSpatial'
import type { SupportedLocale } from '@/i18n'

export type CatalogSpatialMapProps = {filters: CatalogSpatialFilters | null; locale: SupportedLocale; height: number; active: boolean}
