import type { DepartureOrigin } from '@/utils/departureOrigin';
import type { VerifiedTrackSelection } from '@/utils/catalogVerifiedTrack';
/**
 * Типы для компонента ListTravel
 * Централизация всех типов для улучшения типизации
 */

import type { QuickFilterPreset } from './quickFilters';
import type { DurationRange } from '@/utils/catalogDurationRange';
import type { SupportedLocale } from '@/i18n/config';

export interface FilterState {
  year?: string;
  sort?: string;
  moderation?: number; // 0 - на модерации, 1 - прошедшие модерацию, undefined - по умолчанию (1)
  draftsOnly?: boolean;
  publishedOnly?: boolean;
  allAuthorsUnpublishedOnly?: boolean;
  countries?: number[];
  categories?: Array<string | number>;
  categoryTravelAddress?: number[];
  transports?: number[];
  companions?: number[];
  complexity?: number[];
  month?: number[];
  over_nights_stay?: number[];
  /** #3571/#3576: `half_day` / `day` из `quick_filters` справочника. */
  duration?: string[];
  content_locale?: SupportedLocale[];
  duration_range?: DurationRange[];
  has_verified_track?: VerifiedTrackSelection;
  max_distance_km?: string;
  /** Explicit city snapshot; not a separate user filter or analytics field. */
  radius_origin?: DepartureOrigin;
  /** #3571/#3576: исключить путешествия с транспортом «Машина». */
  without_car?: boolean;
}

export interface FilterOptions {
  countries?: Array<{ country_id?: number; id?: string | number; title_ru?: string; name?: string; country_code?: string }>;
  categories?: Array<{ id: string; name: string }>;
  categoryTravelAddress?: Array<{ id: string; name: string }>;
  transports?: Array<{ id: string; name: string }>;
  companions?: Array<{ id: string; name: string }>;
  complexity?: Array<{ id: string; name: string }>;
  month?: Array<{ id: string; name: string }>;
  over_nights_stay?: Array<{ id: string; name: string }>;
  quick_filters?: QuickFilterPreset[];
  sortings?: Array<{
    id: string;
    name: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }>;
}
