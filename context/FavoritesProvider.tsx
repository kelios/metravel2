import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { observeGuestTravels, transferGuestTravels } from '@/hooks/guestTravelTransfer';
import { isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition';
import { useAuth } from '@/context/AuthContext';
import {
  FavoritesContext,
  type FavoriteItem,
  type FavoritesActionsContextType,
  type ViewHistoryItem,
} from '@/context/FavoritesContext';
import { queueAnalyticsEvent } from '@/utils/analytics';
import {
  addFavorite as addFavoriteToCache,
  removeFavorite as removeFavoriteFromCache,
  clearFavorites as clearFavoritesInCache,
  ensureFavoritesServerData,
  isFavoriteInCache,
} from '@/hooks/useFavoritesData';
import {
  addViewHistoryItem,
  clearViewHistory,
  ensureViewHistoryServerData,
} from '@/hooks/useViewHistory';
import { consumeGuestFavoriteIntent } from '@/utils/guestFavoriteIntent';
import { captureToastVisit, showToast } from '@/utils/toast';
import { translate as i18nT } from '@/i18n';
// Web: lazy (safeLazy) from the shared post-hydration root chunk; native: static.
import { GuestPlanIntentCompletion } from '@/components/layout/rootIdleRuntimes';

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, userId, authReady } = useAuth((auth) => ({
    authReady: auth.authReady,
    isAuthenticated: auth.isAuthenticated,
    userId: auth.userId,
  }));
  const auth = useMemo(() => ({ isAuthenticated, userId: isAuthenticated ? userId : null }), [isAuthenticated, userId]);
  const [completeGuestPlan, setCompleteGuestPlan] = useState(false);
  useEffect(() => {
    setCompleteGuestPlan(true);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || !authReady || !completeGuestPlan) return;
    const report = (retry?: () => void, signal?: AbortSignal) => {
      const visit = retry ? captureToastVisit() : undefined;
      if (visit?.pathname === '/favorites') return;
      void showToast({
        visit, signal, type: 'error', position: 'bottom',
        text1: retry ? i18nT('sharedStatic:favorites.transferIncomplete') : i18nT('common:feedback.favoriteError'),
        action: retry ? { label: i18nT('sharedStatic:favorites.retry'), onPress: retry } : undefined,
      });
    };
    if (!isAuthenticated) return observeGuestTravels(report);
    if (!userId) return;
    const start = () => {
      if (isAuthTransitionBlocked()) return;
      void transferGuestTravels(userId, report, (accept, signal) => {
        const visit = captureToastVisit();
        if (visit?.pathname === '/favorites') return;
        void showToast({
          visit, signal, type: 'info', position: 'bottom', visibilityTime: 10000,
          text1: i18nT('travel:components.travel.FavoriteButton.sohraneno_na_etom_ustroystve_cdc5e362'),
          action: {
            label: i18nT('travel:components.travel.OptimizedFavoriteButton.dobavit_v_hochu_poehat_c9b63a42'),
            onPress: accept,
          },
        });
      });
    };
    start();
    return subscribeAuthTransition(start);
  }, [authReady, isAuthenticated, userId, completeGuestPlan]);

  const addFavorite = useCallback(
    (item: Omit<FavoriteItem, 'addedAt'>) => {
      const record = () => queueAnalyticsEvent('favorite_add', {
        item_type: item.type,
        item_id: String(item.id),
        auth_state: auth.isAuthenticated ? 'authenticated' : 'guest',
      });
      if (Platform.OS === 'web' && !auth.isAuthenticated && item.type === 'travel') {
        return addFavoriteToCache(item, auth).then(() => { record(); });
      }
      record();
      return addFavoriteToCache(item, auth);
    },
    [auth]
  );

  // #2898: отложенное «Добавить в план» гостя. Магазин статусов не входит в
  // первый чанк: завершение намерения стартует после гидратации.

  // Deferred first value action: a guest tapped "save" before the auth wall
  // (utils/guestFavoriteIntent). Complete it once after login/registration so
  // the guest CTA is not a dead end. consumeGuestFavoriteIntent removes the
  // stored intent before returning it, so the favorite is added (and
  // `favorite_add` fires) at most once.
  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    let cancelled = false;

    void consumeGuestFavoriteIntent().then((intent) => {
      if (!intent || cancelled) return;
      if (isFavoriteInCache(userId, intent.id, intent.type)) return;
      // #2103: отложенное избранное после входа подтверждаем тем же тостом, что и
      // обычное добавление (иначе вход возвращает на страницу без единого сигнала).
      void addFavorite({
        id: intent.id,
        type: intent.type,
        title: intent.title,
        url: intent.url,
        imageUrl: intent.imageUrl,
      })
        .then(() => {
          void showToast({
            type: 'success',
            text1: i18nT('common:feedback.favoriteAdded'),
            position: 'bottom',
            visibilityTime: 2500,
          });
        })
        .catch(() => undefined);
    });

    return () => {
      cancelled = true;
    };
  }, [addFavorite, isAuthenticated, userId]);

  const removeFavorite = useCallback(
    (id: number | string, type?: FavoriteItem['type']) =>
      removeFavoriteFromCache(id, type, auth),
    [auth]
  );

  const addToHistory = useCallback(
    (item: Omit<ViewHistoryItem, 'viewedAt'>) => addViewHistoryItem(userId, item),
    [userId]
  );

  const clearHistory = useCallback(() => clearViewHistory(userId), [userId]);
  const clearFavorites = useCallback(() => clearFavoritesInCache(auth), [auth]);

  const ensureServerData = useCallback(
    async (kind: 'favorites' | 'history' | 'all') => {
      if (!isAuthenticated || !userId) return;
      const promises: Promise<void>[] = [];
      const needAll = kind === 'all';
      if (needAll || kind === 'favorites') promises.push(ensureFavoritesServerData(userId));
      if (needAll || kind === 'history') promises.push(ensureViewHistoryServerData(userId));
      await Promise.all(promises);
    },
    [isAuthenticated, userId]
  );

  const value = useMemo<FavoritesActionsContextType>(
    () => ({
      addFavorite,
      removeFavorite,
      addToHistory,
      clearHistory,
      clearFavorites,
      ensureServerData,
    }),
    [
      addFavorite,
      removeFavorite,
      addToHistory,
      clearHistory,
      clearFavorites,
      ensureServerData,
    ]
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
      {completeGuestPlan ? (
        <Suspense fallback={null}>
          <GuestPlanIntentCompletion isAuthenticated={isAuthenticated} userId={userId} />
        </Suspense>
      ) : null}
    </FavoritesContext.Provider>
  );
}
