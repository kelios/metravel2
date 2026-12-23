import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FavoriteIdentity } from '@/hooks/useFavoritesData';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';

export type FavoriteCollection = { id: number; name: string; members: string[] };
export type FavoriteCollections = { nextId: number; groups: FavoriteCollection[] };
export const EMPTY_FAVORITE_COLLECTIONS: FavoriteCollections = { nextId: 1, groups: [] };
const MAX_GROUPS = 30;
const MAX_MEMBERS = 500;
export const MAX_COLLECTION_NAME = 60;
const hasControl = (value: string): boolean => Array.from(value).some(character => {
  const code = character.charCodeAt(0);
  return code <= 31 || code === 127;
});
const validMember = (v: unknown): v is string => {
  if (typeof v !== 'string' || hasControl(v)) return false;
  const prefix = v.startsWith('travel:') ? 'travel:' : v.startsWith('article:') ? 'article:' : null;
  return prefix !== null && v.length > prefix.length && v.length <= prefix.length + 128;
};
export const favoriteCollectionMember = (item: FavoriteIdentity): string | null => {
  if ((item.type !== 'travel' && item.type !== 'article') || (typeof item.id !== 'string' && typeof item.id !== 'number') || String(item.id).trim() === '') return null;
  const key = `${item.type}:${String(item.id)}`;
  return validMember(key) ? key : null;
};
export const favoriteCollectionsStorageKey = (owner: string) => `@metravel/favorite-collections/v1/${encodeURIComponent(owner)}`;
const validName = (name: unknown): name is string => typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= MAX_COLLECTION_NAME && !hasControl(name);

export function parseFavoriteCollections(raw: string | null): FavoriteCollections {
  if (raw === null) return EMPTY_FAVORITE_COLLECTIONS;
  if (raw.length > 2_500_000) throw new Error('Collections too large');
  const data = JSON.parse(raw) as FavoriteCollections;
  if (!data || !Number.isSafeInteger(data.nextId) || data.nextId < 1 || !Array.isArray(data.groups) || data.groups.length > MAX_GROUPS) throw new Error('Invalid collections');
  const ids = new Set<number>(); const names = new Set<string>();
  const groups = data.groups.map(group => {
    if (!group || !Number.isSafeInteger(group.id) || group.id < 1 || group.id >= data.nextId || ids.has(group.id)
      || !validName(group.name) || names.has(group.name.toLowerCase()) || !Array.isArray(group.members)
      || group.members.length > MAX_MEMBERS || !group.members.every(validMember) || new Set(group.members).size !== group.members.length) throw new Error('Invalid collection');
    ids.add(group.id); names.add(group.name.toLowerCase());
    return { id: group.id, name: group.name, members: group.members };
  });
  return { nextId: data.nextId, groups };
}

export type FavoriteCollectionEdit = { kind: 'create'; name: string } | { kind: 'remove'; id: number } | { kind: 'membership'; id: number; member: string; include: boolean };
export function editFavoriteCollections(data: FavoriteCollections, edit: FavoriteCollectionEdit): FavoriteCollections {
  if (edit.kind === 'create') {
    const name = edit.name.trim();
    if (!validName(name) || data.groups.length >= MAX_GROUPS || data.nextId >= Number.MAX_SAFE_INTEGER || data.groups.some(group => group.name.toLowerCase() === name.toLowerCase())) throw new Error('Invalid collection name or limit');
    return { nextId: data.nextId + 1, groups: [...data.groups, { id: data.nextId, name, members: [] }] };
  }
  if (edit.kind === 'remove') return { ...data, groups: data.groups.filter(group => group.id !== edit.id) };
  if (!validMember(edit.member) || !data.groups.some(group => group.id === edit.id)) throw new Error('Unknown collection or member');
  return { ...data, groups: data.groups.map(group => {
    if (group.id !== edit.id) return group;
    if (!edit.include) return { ...group, members: group.members.filter(member => member !== edit.member) };
    if (group.members.includes(edit.member)) return group;
    if (group.members.length >= MAX_MEMBERS) throw new Error('Collection full');
    return { ...group, members: [...group.members, edit.member] };
  }) };
}

const tails = new Map<string, Promise<unknown>>();
export async function readFavoriteCollections(owner: string): Promise<FavoriteCollections> {
  return parseFavoriteCollections(await AsyncStorage.getItem(favoriteCollectionsStorageKey(owner)));
}

// Read/modify/write current record under a browser lock when supported; older
// environments serialize this runtime only. Never write another owner's key.
export function updateFavoriteCollections(scope: SettingsOwnerScope, edit: FavoriteCollectionEdit): Promise<FavoriteCollections> {
  const owner = scope.owner;
  const previous = tails.get(owner) ?? Promise.resolve();
  const update = async () => {
    scope.beforeFetch();
    const data = await readFavoriteCollections(owner);
    scope.beforeFetch();
    const next = editFavoriteCollections(data, edit);
    scope.beforeFetch();
    await AsyncStorage.setItem(favoriteCollectionsStorageKey(owner), JSON.stringify(next));
    scope.beforeFetch();
    return next;
  };
  const operation = previous.catch(() => undefined).then(() => {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    return locks ? locks.request(favoriteCollectionsStorageKey(owner), update) : update();
  });
  tails.set(owner, operation);
  void operation.finally(() => { if (tails.get(owner) === operation) tails.delete(owner); }).catch(() => undefined);
  return operation;
}
