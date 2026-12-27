import { useCallback, useEffect, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, LayoutChangeEvent } from 'react-native';

import type { ProfileTabKey } from '@/components/profile/ProfileTabs';
import { isProfileTravelTab } from './profileTabGroups';
import type { ProfileTravelListSource } from './useProfileTravelTabList';

export function useProfileTravelScroll(activeTab: ProfileTabKey, travelList: ProfileTravelListSource) {
  const listTravelsCount = travelList.travels.length;
  const listLoading = travelList.isLoading;
  const listLoadingMore = travelList.isLoadingMore;
  const listHasMore = travelList.hasMore;
  const loadMoreTravels = travelList.loadMore;
  const handleListEndReached = useCallback(() => {
    if (!isProfileTravelTab(activeTab)) return;
    if (listLoading || listLoadingMore || !listHasMore) return;
    if (listTravelsCount === 0) return;

    void loadMoreTravels();
  }, [activeTab, listHasMore, listLoading, listLoadingMore, listTravelsCount, loadMoreTravels]);

  const handleWebScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!isProfileTravelTab(activeTab)) return;

    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const distanceFromEnd = contentSize.height - layoutMeasurement.height - contentOffset.y;
    const threshold = layoutMeasurement.height * 0.5;

    if (distanceFromEnd < threshold) {
      handleListEndReached();
    }
  }, [activeTab, handleListEndReached]);

  // Web: scroll-событие не возникает, если контент не заполняет вьюпорт. На широком
  // экране с малым числом путешествий (но hasMore) пользователь застрял бы на странице 1.
  // Авто-догружаем по onContentSizeChange, пока контент короче вьюпорта и есть hasMore.
  const webViewportHeightRef = useRef(0);
  const webContentHeightRef = useRef<number | null>(null);
  const fillViewport = useCallback(() => {
    const viewport = webViewportHeightRef.current;
    const content = webContentHeightRef.current;
    if (viewport > 0 && content !== null && content <= viewport + 4) handleListEndReached();
  }, [handleListEndReached]);
  // Layout can fire during a request or remain unchanged after a short page.
  // Recheck on completion. The source admits only one next-page operation.
  useEffect(fillViewport, [fillViewport]);
  const handleWebLayout = useCallback((event: LayoutChangeEvent) => {
    webViewportHeightRef.current = event.nativeEvent.layout.height;
    fillViewport();
  }, [fillViewport]);
  const handleWebContentSizeChange = useCallback((_contentWidth: number, contentHeight: number) => {
    webContentHeightRef.current = contentHeight;
    fillViewport();
  }, [fillViewport]);

  return { handleListEndReached, handleWebLayout, handleWebScroll, handleWebContentSizeChange };
}
