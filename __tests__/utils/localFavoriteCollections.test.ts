import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_FAVORITE_COLLECTIONS, editFavoriteCollections, favoriteCollectionMember, favoriteCollectionsStorageKey, parseFavoriteCollections, readFavoriteCollections, updateFavoriteCollections } from '@/utils/localFavoriteCollections';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

beforeEach(async () => { await AsyncStorage.clear(); });

test('#4486 one favorite may belong to two named collections, deletion never deletes the favorite', () => {
  const item = { id: 12, type: 'travel' as const };
  const member = favoriteCollectionMember(item)!;
  expect(member).toBe('travel:12');
  expect(favoriteCollectionMember({ id: 12, type: 'article' })).not.toBe(member);
  let data = editFavoriteCollections(EMPTY_FAVORITE_COLLECTIONS, { kind: 'create', name: 'Spring' });
  data = editFavoriteCollections(data, { kind: 'create', name: 'Autumn' });
  data = editFavoriteCollections(data, { kind: 'membership', id: 1, member, include: true });
  data = editFavoriteCollections(data, { kind: 'membership', id: 2, member, include: true });
  expect(data.groups.map(group => group.members)).toEqual([[member], [member]]);
  data = editFavoriteCollections(data, { kind: 'remove', id: 1 });
  expect(data.groups).toEqual([{ id: 2, name: 'Autumn', members: [member] }]);
  expect(item).toEqual({ type: 'travel', id: 12 });
  expect(parseFavoriteCollections(JSON.stringify(data))).toEqual(data);
  expect(() => editFavoriteCollections(data, { kind: 'create', name: ' autumn ' })).toThrow();
  expect(() => parseFavoriteCollections('{broken')).toThrow();
});

test('#4486 owner-local storage never imports guest or another account; stale queued action cannot write', async () => {
  let current = true;
  const scope = (owner: string) => ({ owner, isCurrent: () => current, beforeFetch: () => { if (!current) throw new Error('stale'); } });
  await Promise.all([
    updateFavoriteCollections(scope('A'), { kind: 'create', name: 'Spring' }),
    updateFavoriteCollections(scope('A'), { kind: 'create', name: 'Autumn' }),
  ]);
  expect((await readFavoriteCollections('A')).groups.map(group => group.name)).toEqual(['Spring', 'Autumn']);
  expect(await readFavoriteCollections('B')).toEqual(EMPTY_FAVORITE_COLLECTIONS);
  const pending = updateFavoriteCollections(scope('A'), { kind: 'create', name: 'Stale' });
  current = false;
  await expect(pending).rejects.toThrow('stale');
  expect((await readFavoriteCollections('A')).groups).toHaveLength(2);
  expect(await AsyncStorage.getItem(favoriteCollectionsStorageKey('B'))).toBeNull();
  expect(await AsyncStorage.getItem(favoriteCollectionsStorageKey('guest'))).toBeNull();
});
