import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAuthStore, getAuthSessionGeneration } from '@/stores/authStore';
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore';
import { EMPTY_FAVORITE_COLLECTIONS, favoriteCollectionsStorageKey, readFavoriteCollections, updateFavoriteCollections, type FavoriteCollectionEdit, type FavoriteCollections } from '@/utils/localFavoriteCollections';

export function useFavoriteCollections(owner: string | null) {
  const actualOwner = useAuthStore(s => s.isAuthenticated ? s.userId : null);
  const mark = useSyncExternalStore(subscribeSessionWriteMark, getSessionWriteMark, getSessionWriteMark);
  const generation = getAuthSessionGeneration();
  const key = owner && owner === actualOwner ? JSON.stringify([owner, generation, mark]) : null;
  const activeKey = useRef<string | null>(null);
  const exactScope = useCallback(() => activeKey.current === key && getAuthSessionGeneration() === generation && getSessionWriteMark() === mark, [key, generation, mark]);
  useLayoutEffect(() => { activeKey.current = key; return () => { activeKey.current = null; }; }, [key]);
  const [state, setState] = useState<{ key: string; data: FavoriteCollections; error: boolean } | null>(null);
  const [selection, setSelection] = useState<{ key: string; id: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const busyKey = useRef<string | null>(null);
  const [reload, setReload] = useState(0);
  const readRevision = useRef(0);
  useEffect(() => {
    if (!key || !owner) return;
    const scope = captureSettingsOwnerScope(owner, exactScope);
    if (!scope) return;
    let live = true;
    const revision = ++readRevision.current;
    readFavoriteCollections(owner).then(data => {
      if (live && revision === readRevision.current && scope.isCurrent()) setState({ key, data, error: false });
    }).catch(() => { if (live && revision === readRevision.current && scope.isCurrent()) setState({ key, data: EMPTY_FAVORITE_COLLECTIONS, error: true }); });
    return () => { live = false; };
  }, [key, owner, reload, exactScope]);
  useEffect(() => {
    if (!key || !owner || typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === favoriteCollectionsStorageKey(owner) || event.key === null) setReload(value => value + 1);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, owner]);
  const ready = Boolean(key && state?.key === key && !state.error);
  const collections = ready ? state!.data.groups : [];
  const selected = selection?.key === key ? collections.find(group => group.id === selection?.id) ?? null : null;
  const edit = async (change: FavoriteCollectionEdit): Promise<boolean> => {
    if (!key || !owner || !ready || busyKey.current === key) return false;
    const scope = captureSettingsOwnerScope(owner, exactScope);
    if (!scope) return false;
    busyKey.current = key; setBusy(key);
    ++readRevision.current;
    try {
      const data = await updateFavoriteCollections(scope, change);
      if (!scope.isCurrent()) return false;
      ++readRevision.current;
      setState({ key, data, error: false });
      setReload(value => value + 1);
      return true;
    } catch { return false; }
    finally { if (busyKey.current === key) busyKey.current = null; if (scope.isCurrent()) setBusy(null); }
  };
  return { key, ready, error: Boolean(key && state?.key === key && state.error), busy: busy === key && key !== null, collections, selected,
    select: (id: number | null) => { if (key) setSelection({ key, id }); }, edit,
    retry: () => setReload(value => value + 1) };
}
