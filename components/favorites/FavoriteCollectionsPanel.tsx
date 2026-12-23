import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n';
import type { useFavoriteCollections } from '@/hooks/useFavoriteCollections';
import type { FavoriteIdentity } from '@/hooks/useFavoritesData';
import { favoriteCollectionMember, MAX_COLLECTION_NAME } from '@/utils/localFavoriteCollections';

export type FavoriteCollectionsModel = ReturnType<typeof useFavoriteCollections>;
const MIN_TARGET = Platform.OS === 'android' ? 48 : 44;

export default function FavoriteCollectionsPanel({ model }: { model: FavoriteCollectionsModel }) {
  const colors = useThemedColors();
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  if (!model.key) return null;
  const selected = model.selected;
  const commit = async (change: Parameters<typeof model.edit>[0]) => {
    setError(false);
    const ok = await model.edit(change);
    setError(!ok);
    if (ok) { setName(''); setDeleting(null); }
  };
  return <View style={styles.panel} testID="favorite-collections">
    <Button size="sm" variant="outline" label={selected ? selected.name : i18nT('sharedStatic:favoriteCollections.title')}
      onPress={() => setExpanded(open => !open)} testID="favorite-collections-toggle" />
    {expanded ? <View style={styles.panel}>
      <Text style={{ color: colors.textMuted }}>{i18nT('sharedStatic:favoriteCollections.localOnly')}</Text>
      {model.error ? <Button label={i18nT('sharedStatic:favoriteCollections.retry')} onPress={model.retry} /> : null}
      {model.ready ? <>
        <View style={styles.options}>
          {[{ id: null, name: i18nT('sharedStatic:favoriteCollections.all') }, ...model.collections].map(group => (
            <Pressable key={group.id ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: (selected?.id ?? null) === group.id }}
              onPress={() => { model.select(group.id); setDeleting(null); setExpanded(false); }}
              style={[styles.choice, { borderColor: (selected?.id ?? null) === group.id ? colors.primaryDark : colors.border }]}
              testID={`favorite-collections-select-${group.id ?? 'all'}`}>
              <Text style={{ color: colors.text }}>{group.name}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput value={name} onChangeText={setName} maxLength={MAX_COLLECTION_NAME} editable={!model.busy}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          placeholder={i18nT('sharedStatic:favoriteCollections.name')} placeholderTextColor={colors.textMuted}
          accessibilityLabel={i18nT('sharedStatic:favoriteCollections.name')} testID="favorite-collections-name" />
        <ButtonGroup>
        <Button size="sm" label={i18nT('sharedStatic:favoriteCollections.create')} disabled={!name.trim() || model.busy}
          onPress={() => void commit({ kind: 'create', name })} testID="favorite-collections-create" />
          {selected && deleting !== selected.id ? <Button size="sm" variant="outline" label={i18nT('sharedStatic:favoriteCollections.remove')}
          onPress={() => setDeleting(selected.id)} testID="favorite-collections-delete" /> : null}
        </ButtonGroup>
        {selected && deleting === selected.id ? <>
          <Text style={{ color: colors.text }}>{i18nT('sharedStatic:favoriteCollections.deleteNotice')}</Text>
          <ButtonGroup>
            <Button label={i18nT('common:action.cancel')} variant="outline" onPress={() => setDeleting(null)} />
            <Button label={i18nT('sharedStatic:favoriteCollections.remove')} disabled={model.busy}
              onPress={() => void commit({ kind: 'remove', id: selected.id })} testID="favorite-collections-delete-confirm" />
          </ButtonGroup>
        </> : null}
      </> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{i18nT('sharedStatic:favoriteCollections.error')}</Text> : null}
    </View> : null}
  </View>;
}

export function FavoriteCollectionMembership({ model, item, title }: { model: FavoriteCollectionsModel; item: FavoriteIdentity; title: string }) {
  const colors = useThemedColors();
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState(false);
  const member = favoriteCollectionMember(item);
  if (!model.key || !model.ready || !member || !model.collections.length) return null;
  return <View style={styles.panel}>
    <Pressable style={styles.membership} accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={i18nT('sharedStatic:favoriteCollections.membershipFor', { title })}
      onPress={() => setExpanded(open => !open)} testID={`favorite-membership-${member}`}>
      <Feather name="folder" size={16} color={colors.textMuted} />
      <Text style={{ color: colors.textMuted }}>{i18nT('sharedStatic:favoriteCollections.membership')}</Text>
    </Pressable>
    {expanded ? model.collections.map(group => {
      const checked = group.members.includes(member);
      return <Pressable key={group.id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: model.busy }} disabled={model.busy}
        onPress={async () => { setError(false); setError(!await model.edit({ kind: 'membership', id: group.id, member, include: !checked })); }}
        style={[styles.choice, { borderColor: checked ? colors.primaryDark : colors.border }]}
        testID={`favorite-membership-${member}-${group.id}`}>
        <Text style={{ color: colors.text }}>{group.name}</Text>
      </Pressable>;
    }) : null}
    {expanded && error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{i18nT('sharedStatic:favoriteCollections.error')}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  panel: { gap: 6 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { minHeight: MIN_TARGET, paddingHorizontal: 10, justifyContent: 'center', borderWidth: 1, borderRadius: 8 },
  input: { minHeight: MIN_TARGET, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10 },
  membership: { minHeight: MIN_TARGET, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
