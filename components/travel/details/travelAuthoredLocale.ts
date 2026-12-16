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
    slug: 'kuda-poekhat-iz-krakova-s-sobakoi-17-mest-dlia-progulok-do-140-km-po-doroge',
    contentUpdatedAt: '2026-12-16T07:49:59.728316Z',
    locale: 'ru',
    provenance: 'MeTravel #4257 (renews QA #3644 after the owner-approved 17th-place edit), editorial declaration for this published revision; API revision verified 2026-12-16.',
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
