import { useCallback, useEffect, useRef, useState } from 'react';
import { offlineCatalog } from '@/services/offline/offlineCatalog';
import { offlineOperations } from '@/services/offline/offlineOperations';
import type {
  OfflinePackageManifest,
  OfflinePackageOperation,
  OfflineStorageSummary,
} from '@/services/offline/types';
import { devWarn } from '@/utils/logger';

const EMPTY_SUMMARY: OfflineStorageSummary = {
  packageCount: 0,
  pinnedCount: 0,
  recentCount: 0,
  bytes: 0,
};

export function useOfflineCatalog(currentUserId?: string | number | null) {
  const [loadedOwner, setLoadedOwner] = useState(currentUserId);
  const [items, setItems] = useState<OfflinePackageManifest[]>([]);
  const [summary, setSummary] = useState<OfflineStorageSummary>(EMPTY_SUMMARY);
  const [operations, setOperations] = useState<OfflinePackageOperation[]>(() => offlineOperations.list());
  const [isLoading, setIsLoading] = useState(true);
  // Monotonic refresh counter: a slow read for the previous account must not land
  // after the current account's result (account switch), and a failed read must
  // not leave the screen in `isLoading` forever (OFF-3).
  const refreshVersionRef = useRef(0);
  const invalidateRefresh = useCallback(() => { refreshVersionRef.current++; }, []);

  const refresh = useCallback(async () => {
    const version = ++refreshVersionRef.current;
    try {
      const [nextItems, nextSummary] = await Promise.all([
        offlineCatalog.list(currentUserId),
        offlineCatalog.summary(currentUserId),
      ]);
      if (version !== refreshVersionRef.current) return;
      setItems(nextItems);
      setLoadedOwner(currentUserId);
      setSummary(nextSummary);
    } catch (error) {
      if (version !== refreshVersionRef.current) return;
      devWarn('[useOfflineCatalog] refresh failed', error);
    } finally {
      if (version === refreshVersionRef.current) setIsLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void refresh();
    const unsubscribeCatalog = offlineCatalog.subscribe(() => {
      void refresh();
    });
    const unsubscribeOperations = offlineOperations.subscribe(() => {
      setOperations(offlineOperations.list());
    });
    // Restoring the journal publishes interrupted cards, never starts a download.
    void offlineOperations.hydrate().catch(error => devWarn('[useOfflineCatalog] resume journal unavailable', error));
    return () => {
      invalidateRefresh();
      unsubscribeCatalog();
      unsubscribeOperations();
    };
  }, [refresh, invalidateRefresh]);

  return {
    items: loadedOwner === currentUserId ? items : [],
    summary: loadedOwner === currentUserId ? summary : EMPTY_SUMMARY,
    operations,
    isLoading: isLoading || loadedOwner !== currentUserId,
    refresh,
    remove: offlineCatalog.remove.bind(offlineCatalog),
    removeTemporary: offlineCatalog.removeTemporary.bind(offlineCatalog),
    setPinned: offlineCatalog.setPinned.bind(offlineCatalog),
    cancelOperation: offlineOperations.cancel.bind(offlineOperations),
    retryOperation: offlineOperations.retry.bind(offlineOperations),
    clearOperation: offlineOperations.clear.bind(offlineOperations),
  };
}
