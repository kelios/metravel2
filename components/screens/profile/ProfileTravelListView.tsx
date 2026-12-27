import { type ReactElement } from 'react';
import {
  View,
  ActivityIndicator,
  Platform,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import type { Travel } from '@/types/types';
import EmptyState from '@/components/ui/EmptyState';
import { ProfileTravelGrid, ProfileTravelGridSkeleton } from '@/components/screens/profile/ProfileTravelGrid';
import { keyExtractor } from '@/components/screens/profile/profileScreen.helpers';
import { webTouchScrollStyle } from '@/utils';
import type { ProfileTabKey } from '@/components/profile/ProfileTabs';
import type { createProfileScreenStyles } from '@/components/screens/profile/profileScreen.styles';
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker';
import { translate as i18nT } from '@/i18n';
import { isProfileTravelTab } from '@/components/screens/profile/profileTabGroups';
import { useTranslation } from '@/i18n/LocaleProvider';
import { OWN_PROFILE_TABS } from './useOwnProfileTab';

type ProfileStyles = ReturnType<typeof createProfileScreenStyles>;



type Props = {
  styles: ProfileStyles;
  colors: ReturnType<typeof import('@/hooks/useTheme').useThemedColors>;
  contentPaddingBottom: number;
  listHeader: ReactElement;
  tabContent?: ReactElement;
  webTabIdPrefix?: string;
  /** Заглушка вкладки профиля: всегда `compact` (#2104), вид задаёт этот файл. */
  emptyStateProps: Omit<React.ComponentProps<typeof EmptyState>, 'density'>;
  currentData: Travel[];
  isSectionTab: boolean;
  isTravelsTabLoading: boolean;
  activeTab: ProfileTabKey;
  travelsLoadingMore: boolean;
  nextPageError: string | null;
  retryNextPage: () => Promise<void>;
  // grid + card props
  isCardsSingleColumn: boolean;
  gridColumns: number;
  gapSize: number;
  isMobileDevice: boolean;
  userId: string | null;
  isSuperuser: boolean;
  handleDeleteMyTravel: (id: number) => Promise<void>;
  width: number;
  removingTravelId: number | null;
  // web scroll wiring
  handleWebScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  handleWebLayout: (event: LayoutChangeEvent) => void;
  handleWebContentSizeChange: (contentWidth: number, contentHeight: number) => void;
  // native list wiring
  renderItem: (info: { item: Travel; index: number }) => React.ReactElement;
  refreshing: boolean;
  onRefresh: () => void;
  worldMapGestureActive: boolean;
  handleListEndReached: () => void;
};

export function ProfileTravelListView({
  styles,
  colors,
  contentPaddingBottom,
  listHeader,
  tabContent,
  webTabIdPrefix,
  emptyStateProps,
  currentData,
  isSectionTab,
  isTravelsTabLoading,
  activeTab,
  travelsLoadingMore,
  nextPageError,
  retryNextPage,
  isCardsSingleColumn,
  gridColumns,
  gapSize,
  isMobileDevice,
  userId,
  isSuperuser,
  handleDeleteMyTravel,
  width,
  removingTravelId,
  handleWebScroll,
  handleWebLayout,
  handleWebContentSizeChange,
  renderItem,
  refreshing,
  onRefresh,
  worldMapGestureActive,
  handleListEndReached,
}: Props) {
  useTranslation();
  const footer =
    isProfileTravelTab(activeTab) && travelsLoadingMore ? (
      <View style={styles.footerLoader}>
        <ActivityIndicator color={colors.primaryDark} />
      </View>
    ) : null;

  // Каркас — та же сетка и та же ячейка, что у карточек (#2176): своего отступа
  // у него нет, поэтому карточки встают ровно на его место.
  const listSkeleton = (
    <ProfileTravelGridSkeleton
      styles={styles}
      isCardsSingleColumn={isCardsSingleColumn}
      gridColumns={gridColumns}
      gapSize={gapSize}
    />
  );

  const emptyBody = isSectionTab ? null : isTravelsTabLoading ? (
    listSkeleton
  ) : (
    <View style={styles.fullRow}>
      <EmptyState {...emptyStateProps} density="compact" />
    </View>
  );

  if (Platform.OS === 'web') {
    const panelContent = (
      <>
        {tabContent}
        {isSectionTab ? null : isTravelsTabLoading ? (
          <View testID="profile-travel-list">{listSkeleton}</View>
        ) : currentData.length === 0 ? (
          <View style={styles.fullRow} {...SCREEN_CONTENT_FIRST_PROPS}>
            <EmptyState {...emptyStateProps} density="compact" />
          </View>
        ) : (
          <View testID="profile-travel-list" {...SCREEN_CONTENT_FIRST_PROPS}>
            <ProfileTravelGrid
              currentData={currentData}
              styles={styles}
              isCardsSingleColumn={isCardsSingleColumn}
              gridColumns={gridColumns}
              gapSize={gapSize}
              isMobileDevice={isMobileDevice}
              userId={userId}
              isSuperuser={isSuperuser}
              activeTab={activeTab}
              handleDeleteMyTravel={handleDeleteMyTravel}
              width={width}
              removingTravelId={removingTravelId}
            />
          </View>
        )}
        {isProfileTravelTab(activeTab) && !isSectionTab && !isTravelsTabLoading &&
        currentData.length > 0 && nextPageError && !travelsLoadingMore ? (
          <View style={styles.fullRow} testID="profile-next-page-error">
            <EmptyState
              icon="alert-triangle"
              title={i18nT('sharedStatic:myTravels.nextPageFailedTitle')}
              description={nextPageError}
              variant="error"
              density="compact"
              action={{
                label: i18nT('sharedStatic:myTravels.retryNextPage'),
                onPress: () => { void retryNextPage(); },
                testID: 'profile-next-page-retry',
              }}
            />
          </View>
        ) : footer}
      </>
    );
    return (
      <ScrollView
        style={[{ flex: 1 } as const, webTouchScrollStyle]}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: contentPaddingBottom },
          // 320x640 actual: compact empty CTA bottom 588, dock top 584.
          // Recover the existing outer inset, not the CTA/tabs or safe area.
          // Apply identically before/after list response to prevent a shift.
          width >= 320 && width < 360 ? { paddingTop: 4 } : null,
        ]}
        onScroll={handleWebScroll}
        scrollEventThrottle={32}
        onLayout={handleWebLayout}
        onContentSizeChange={handleWebContentSizeChange}
      >
        {listHeader}
        {webTabIdPrefix ? OWN_PROFILE_TABS.map((key) => (
          <View
            key={key}
            role="tabpanel"
            nativeID={`${webTabIdPrefix}-panel-${key}`}
            aria-labelledby={`${webTabIdPrefix}-tab-${key}`}
            tabIndex={activeTab === key ? 0 : -1}
            style={activeTab === key ? { width: '100%', rowGap: gapSize } : { display: 'none' }}
          >
            {activeTab === key ? panelContent : null}
          </View>
        )) : panelContent}
      </ScrollView>
    );
  }

  return (
    <FlashList
      key={`profile-list-${gridColumns}`}
      data={isTravelsTabLoading ? [] : currentData}
      // @ts-expect-error estimatedItemSize required by FlashList but types mismatch
      estimatedItemSize={280}
      ListHeaderComponent={<>{listHeader}{tabContent}</>}
      contentContainerStyle={[styles.listContent, { paddingBottom: contentPaddingBottom }]}
      keyExtractor={keyExtractor}
      numColumns={Math.max(1, (isCardsSingleColumn ? 1 : gridColumns) || 1)}
      renderItem={renderItem}
      refreshing={refreshing}
      onRefresh={onRefresh}
      scrollEnabled={!worldMapGestureActive}
      ListEmptyComponent={emptyBody}
      ListFooterComponent={footer}
      onEndReached={isProfileTravelTab(activeTab) ? handleListEndReached : undefined}
      onEndReachedThreshold={0.5}
    />
  );
}
