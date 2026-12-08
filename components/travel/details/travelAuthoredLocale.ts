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
export const AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1: readonly Declaration[] = [
  {
    id: 992,
    slug: 'kuda-poekhat-iz-krakova-s-sobakoi-16-mest-dlia-progulok-do-140-km-po-doroge',
    contentUpdatedAt: '2026-12-03T19:41:22.694491Z',
    locale: 'ru',
    provenance: 'MeTravel QA #3644, editorial declaration approved for this published revision; EN/PL/RU public detail verified 2026-12-08.',
  },
];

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
