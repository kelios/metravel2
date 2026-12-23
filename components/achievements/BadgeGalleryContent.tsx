import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Badge } from '@/api/achievements';
import BadgeGrid, { type BadgeGridItem } from '@/components/achievements/BadgeGrid';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n';
import { formatNumber } from '@/i18n/format';
import { normalizeSiteSearchText } from '@/utils/siteSearchQuestCity';

export interface CategoryGroup { slug: string; name: string; items: BadgeGridItem[] }
export type BadgeGalleryMode = 'all' | 'earned' | 'locked';
const MODES = ['all', 'earned', 'locked'] as const;

export function filterBadgeGallery(groups: readonly CategoryGroup[], mode: BadgeGalleryMode, query: string): CategoryGroup[] {
  const fold = (value: string) => normalizeSiteSearchText(value).replace(/ł/g, 'l');
  const needle = fold(query);
  return groups.flatMap(group => {
    const groupMatch = fold(group.name).includes(needle);
    const items = group.items.filter(item => (mode === 'all' || (mode === 'earned') === item.earned)
      && (!needle || groupMatch || ((!item.badge.isSecret || item.earned) && fold(item.badge.name).includes(needle))));
    return items.length ? [{ ...group, items }] : [];
  });
}

const label = (mode: BadgeGalleryMode) => {
  if (mode === 'earned') return i18nT('achievements:badgeGallery.earned');
  if (mode === 'locked') return i18nT('achievements:badgeGallery.locked');
  return i18nT('achievements:badgeGallery.all');
};

export default function BadgeGalleryContent({ groups, onBadgePress }: { groups: CategoryGroup[]; onBadgePress: (badge: Badge) => void }) {
  const colors = useThemedColors();
  const [mode, setMode] = useState<BadgeGalleryMode>('all');
  const [query, setQuery] = useState('');
  const matched = useMemo(() => filterBadgeGallery(groups, mode, query), [groups, mode, query]);
  const count = matched.reduce((sum, group) => sum + group.items.length, 0);
  return <View style={styles.wrap}>
    <View style={styles.options}>
      {MODES.map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: mode === value }}
        onPress={() => setMode(value)} testID={`badge-gallery-filter-${value}`}
        style={[styles.chip, { borderColor: mode === value ? colors.primaryDark : colors.border, backgroundColor: mode === value ? colors.primaryLight : colors.surface }]}>
        <Text style={{ color: colors.text }}>{label(value)}</Text>
      </Pressable>)}
    </View>
    <TextInput value={query} onChangeText={setQuery} maxLength={100} testID="badge-gallery-query"
      accessibilityLabel={i18nT('achievements:badgeGallery.search')} placeholder={i18nT('achievements:badgeGallery.search')}
      placeholderTextColor={colors.textMuted} style={[styles.search, { borderColor: colors.border, color: colors.text }]} />
    {mode !== 'all' || query ? <Pressable accessibilityRole="button" testID="badge-gallery-reset"
      onPress={() => { setMode('all'); setQuery(''); }} style={styles.reset}>
      <Text style={{ color: colors.primaryDark }}>{i18nT('achievements:badgeGallery.reset')}</Text>
    </Pressable> : null}
    <Text accessibilityLiveRegion="polite" testID="badge-gallery-count" style={{ color: colors.textMuted }}>
      {i18nT('achievements:badgeGallery.count', { total: formatNumber(count) })}
    </Text>
    {!matched.length ? <Text style={{ color: colors.textMuted }}>{i18nT('achievements:badgeGallery.empty')}</Text> : null}
    {matched.map(group => <View key={group.slug} style={styles.group}>
      <Text style={[styles.title, { color: colors.text }]}>{group.name}</Text>
      <BadgeGrid items={group.items} size={68} showDescriptions onBadgePress={onBadgePress} />
    </View>)}
  </View>;
}

const MIN = Platform.OS === 'android' ? 48 : 44;
const styles = StyleSheet.create({
  wrap: { gap: 12 }, options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, minHeight: MIN, justifyContent: 'center', borderWidth: 1, borderRadius: 8 },
  reset: { alignSelf: 'flex-start', minHeight: MIN, justifyContent: 'center' },
  search: { minHeight: MIN, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10 },
  group: { gap: 8, marginBottom: 8 }, title: { fontSize: 16, fontWeight: '700' },
});
