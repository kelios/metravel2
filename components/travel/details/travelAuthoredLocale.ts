import {isSupportedLocale,type SupportedLocale} from '@/i18n/config';
import type {Travel} from '@/types/types';

type Declaration = Readonly<{
  id: number;
  slug: string;
  contentUpdatedAt: string;
  locale: SupportedLocale;
  provenance: string;
}>;

/**
 * v1: editorial declarations of reviewed, published revisions, not detection.
 * A backend locale is authoritative when present; never fill an unreviewed
 * revision (including a later edit, a missing timestamp, or another slug).
 */
/** Travel 992 moved to API `content_locale` (#4260). Keep the list for a future reviewed revision. */
export const AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1: readonly Declaration[] = [];

export function resolveTravelAuthoredLocale(
  travel: Pick<Travel,'id'|'slug'|'publish'|'content_updated_at'|'content_locale'>,
): SupportedLocale | undefined {
  if (travel.content_locale != null) {
    return isSupportedLocale(travel.content_locale) ? travel.content_locale : undefined;
  }
  if (travel.publish !== true) return undefined;
  return AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1.find(row=>
    row.id===travel.id && row.slug===travel.slug && row.contentUpdatedAt===travel.content_updated_at
  )?.locale;
}
