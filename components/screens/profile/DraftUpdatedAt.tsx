import { Text } from 'react-native';
import type { Travel } from '@/types/types';
import { isTravelDraft } from '@/utils/travelDraftStatus';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n';
import { formatDateTime } from '@/i18n/format';
import { useLocaleRevision } from '@/i18n/useLocaleRevision';

// The API's last-edit timestamp is authoritative; never invent it from a
// publication date, list fetch time or the device clock.
export function draftUpdatedAtLabel(value: unknown): string {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.exec(value) : null;
  if (!match) return i18nT('profile:draftUpdatedAt.unknown');
  const [, yearRaw, monthRaw, dayRaw, hourRaw, minuteRaw, secondRaw] = match;
  const [year, month, day, hour, minute, second] = [yearRaw, monthRaw, dayRaw, hourRaw, minuteRaw, secondRaw].map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!maxDay || day < 1 || day > maxDay || hour > 23 || minute > 59 || second > 59 || !Number.isFinite(Date.parse(match[0]))) {
    return i18nT('profile:draftUpdatedAt.unknown');
  }
  return i18nT('profile:draftUpdatedAt.label', { date: formatDateTime(match[0]) });
}

export default function DraftUpdatedAt({ travel, ownTab }: { travel: Travel; ownTab: boolean }) {
  const colors = useThemedColors();
  useLocaleRevision();
  if (!ownTab || !isTravelDraft(travel)) return null;
  return <Text testID={`draft-updated-at-${travel.id}`} style={{ color: colors.textMuted, fontSize: 13, paddingTop: 4 }}>
    {draftUpdatedAtLabel(travel.updated_at)}
  </Text>;
}
