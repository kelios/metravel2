import { searchInputAccessibilityProps } from '@/utils/webProps'
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import type { AuthorWithTravels } from '@/api/user';
import AuthorCard from '@/components/subscriptions/AuthorCard';
import SubscriberCard from '@/components/subscriptions/SubscriberCard';
import Button from '@/components/ui/Button';
import Chip from '@/components/ui/Chip';
import { useTranslation } from '@/i18n/LocaleProvider';
import type { SubscriptionOrdering } from '@/api/scopedSubscriptions';
import EmptyState from '@/components/ui/EmptyState';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { isPhoneLayout } from '@/utils/phoneLayout';
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker';
import type { SubscriptionPageControls, SubscriptionTab } from '@/hooks/useSubscriptionsData';
import { globalFocusStyles } from '@/styles/globalFocus';
import { translatePlural, translate as i18nT } from '@/i18n'
import { getTabA11yProps, getTabListA11yProps } from '@/utils/a11yTabRoles';


type WebEnhancedViewStyle = ViewStyle & { boxShadow?: string; cursor?: 'pointer' };
type WebEnhancedTextStyle = TextStyle & { outlineStyle?: 'none' };

const WEB_CARD_SHADOW_STYLE: WebEnhancedViewStyle = { boxShadow: DESIGN_TOKENS.shadows.card };
const WEB_TEXT_OUTLINE_NONE_STYLE = { outlineStyle: 'none' } as WebEnhancedTextStyle;

const formatAuthorsCount = (count: number) =>
  `${count} ${translatePlural('shared:components.subscriptions.SubscriptionsTabContent.authorNoun', count)}`;

const formatSubscribersCount = (count: number) =>
  `${count} ${translatePlural('shared:components.subscriptions.SubscriptionsTabContent.subscriberNoun', count)}`;

interface SubscriptionsTabContentProps {
  activeTab: SubscriptionTab;
  onChangeTab?: (tab: SubscriptionTab) => void;
  showTabBar?: boolean;
  subscriptionFilters?: { ordering: SubscriptionOrdering; onlyUpdates: boolean; changeOrder: (ordering: SubscriptionOrdering) => void; toggleUpdates: () => void };
  subscriptionsCount?: number | null;
  subscribersCount?: number | null;
  subscriptionsPage: SubscriptionPageControls;
  subscribersPage: SubscriptionPageControls;
  subscribers: AuthorWithTravels[];
  authors: AuthorWithTravels[];
  subscriptionsLoading: boolean;
  subscribersLoading: boolean;
  handleUnsubscribe: (userId: number) => void;
  onMessage: (userId: number) => void;
  onOpenTravel: (url: string) => void;
  onOpenProfile: (userId: number) => void;
  onFindTravels: () => void;
}

export default function SubscriptionsTabContent({
  activeTab,
  onChangeTab,
  showTabBar = true,
  subscriptionFilters,
  subscriptionsCount,
  subscribersCount,
  subscriptionsPage,
  subscribersPage,
  subscribers,
  authors,
  subscriptionsLoading,
  subscribersLoading,
  handleUnsubscribe,
  onMessage,
  onOpenTravel,
  onOpenProfile,
  onFindTravels,
}: SubscriptionsTabContentProps) {
  const colors = useThemedColors();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width, isPhone, isLargePhone } = useResponsive({ clientOnly: true });
  const compactFilters = isPhoneLayout({ width, isPhone, isLargePhone });
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [searches, setSearches] = useState<Record<SubscriptionTab, string>>({ subscriptions: '', subscribers: '' });
  const search = searches[activeTab];
  const setSearch = (value: string) => setSearches(current => ({ ...current, [activeTab]: value }));

  const filteredAuthors = useMemo(() => {
    if (!search.trim()) return authors;
    const q = search.trim().toLowerCase();
    return authors.filter((author) => author.profile.display_name.toLowerCase().includes(q));
  }, [authors, search]);

  const filteredSubscribers = useMemo(() => {
    if (!search.trim()) return subscribers;
    const q = search.trim().toLowerCase();
    return subscribers.filter(({ profile }) => profile.display_name.toLowerCase().includes(q));
  }, [subscribers, search]);

  const isSubscriptions = activeTab === 'subscriptions';
  const isActiveLoading = isSubscriptions ? subscriptionsLoading : subscribersLoading;
  const activePage = isSubscriptions ? subscriptionsPage : subscribersPage;
  const hasRows = (isSubscriptions ? authors : subscribers).length > 0;
  const retryLabel = i18nT('sharedStatic:errors.retry');
  const compactFilterAction = compactFilters && isSubscriptions && Boolean(subscriptionFilters);
  const filtersActive = Boolean(subscriptionFilters && (subscriptionFilters.ordering !== 'default' || subscriptionFilters.onlyUpdates));

  const renderTabBar = () => {
    if (!showTabBar || !onChangeTab) return null;

    const tabs = (
      <View style={[styles.tabBar, compactFilterAction && styles.compactTabBar]} {...getTabListA11yProps()}>
        {(['subscriptions', 'subscribers'] as const).map((tab) => {
          const isActive = activeTab === tab;
          const count = tab === 'subscriptions' ? (subscriptionFilters?.onlyUpdates ? null : subscriptionsCount) : subscribersCount;
          const label = tab === 'subscriptions' ? i18nT('shared:components.subscriptions.SubscriptionsTabContent.podpiski_d6c645a6') : i18nT('shared:components.subscriptions.SubscriptionsTabContent.podpischiki_fc40a23e');
          return (
            <Pressable
              key={tab}
              style={[styles.tab, isActive && styles.tabActive, globalFocusStyles.focusable]}
              onPress={() => onChangeTab(tab)}
              {...getTabA11yProps(isActive)}
              accessibilityLabel={label}
              {...Platform.select({ web: { cursor: 'pointer' } })}
            >
              <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                {label}{(count ?? 0) > 0 ? ` (${count})` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
    if (!compactFilterAction) return tabs;
    return (
      <View style={styles.compactTabRow}>
        {tabs}
        <Pressable testID="subscriptions-filter-toggle" accessibilityRole="button"
          accessibilityLabel={filtersExpanded ? t('travel:components.listTravel.ModernFilters.zakryt_filtry_65ea723a') : t('travel:components.listTravel.ModernFilters.filtry_11f4ea40')}
          accessibilityState={{ expanded: filtersExpanded, selected: filtersActive }}
          aria-expanded={filtersExpanded}
          aria-pressed={filtersActive}
          onPress={() => setFiltersExpanded(open => !open)}
          style={[styles.compactFilterToggle, globalFocusStyles.focusable,
            { borderColor: filtersActive ? colors.primary : colors.borderLight, backgroundColor: filtersActive ? colors.primarySoft : colors.surface }]}>
          <Feather name="sliders" size={20} color={filtersActive ? colors.primary : colors.textMuted} accessible={false} />
        </Pressable>
      </View>
    );
  };

  const renderSearchBar = () => (
    <View style={[styles.searchContainer, { backgroundColor: colors.backgroundSecondary, borderColor: colors.borderLight }]}>
      <Feather name="search" size={16} color={colors.textMuted} />
      <TextInput
            {...searchInputAccessibilityProps()}
        style={[styles.searchInput, { color: colors.text }]}
        value={search}
        onChangeText={setSearch}
        placeholder={i18nT('shared:components.subscriptions.SubscriptionsTabContent.poisk_po_imeni_d9595c41')}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={i18nT('shared:components.subscriptions.SubscriptionsTabContent.poisk_po_podpiskam_c8a8ffba')}
      />
      {search.length > 0 ? (
        <Pressable
          onPress={() => setSearch('')}
          accessibilityRole="button"
          accessibilityLabel={i18nT('shared:components.subscriptions.SubscriptionsTabContent.ochistit_poisk_8fa83cac')}
          style={[styles.clearSearch, globalFocusStyles.focusable]}
        >
          <Feather name="x" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );

  const renderSubscriptionsTab = () => {
    if (authors.length === 0 && !activePage.canLoadMore && subscriptionFilters?.onlyUpdates) {
      return <EmptyState density="compact" icon="clock" title={t('sharedStatic:subscription.noUpdates')}
        action={{ label: t('sharedStatic:subscription.showAll'), onPress: subscriptionFilters.toggleUpdates }} />;
    }
    if (authors.length === 0 && !activePage.canLoadMore) {
      return (
        <View {...SCREEN_CONTENT_FIRST_PROPS}>
          <EmptyState
            density="compact"
            icon="users"
            title={i18nT('shared:components.subscriptions.SubscriptionsTabContent.vy_esche_ni_na_kogo_ne_podpisany_5e3d37ec')}
            description={i18nT('shared:components.subscriptions.SubscriptionsTabContent.podpishites_na_avtorov_chtoby_videt_ih_putes_17ba432e')}
            variant="empty"
            action={{ label: i18nT('shared:components.subscriptions.SubscriptionsTabContent.nayti_puteshestviya_1951ac15'), onPress: onFindTravels }}
          />
        </View>
      );
    }

    return (
      <>
        {renderSearchBar()}
        <View style={styles.header}>
          <Text style={styles.subtitle}>
            {formatAuthorsCount(subscriptionsCount ?? authors.length)}
          </Text>
        </View>
        <View {...SCREEN_CONTENT_FIRST_PROPS}>
          {filteredAuthors.map((author) => (
            <AuthorCard
              key={author.profile.user}
              author={author}
              onUnsubscribe={handleUnsubscribe}
              onMessage={onMessage}
              onOpenTravel={onOpenTravel}
              onOpenProfile={onOpenProfile}
            />
          ))}
        </View>
        {filteredAuthors.length === 0 && search.trim() && !activePage.canLoadMore && !activePage.hasError ? (
          <View style={styles.noResults}>
            <Text style={[styles.noResultsText, { color: colors.textMuted }]}>{i18nT('shared:components.subscriptions.SubscriptionsTabContent.nichego_ne_naydeno_bf51f155')}</Text>
          </View>
        ) : null}
      </>
    );
  };

  const renderSubscribersTab = () => {
    if (subscribers.length === 0 && !activePage.canLoadMore) {
      return (
        <EmptyState
          density="compact"
          icon="users"
          title={i18nT('shared:components.subscriptions.SubscriptionsTabContent.u_vas_poka_net_podpischikov_6c98b691')}
          description={i18nT('shared:components.subscriptions.SubscriptionsTabContent.publikuyte_puteshestviya_chtoby_privlech_pod_921c01f5')}
          variant="empty"
        />
      );
    }

    return (
      <>
        {renderSearchBar()}
        <View style={styles.header}>
          <Text style={styles.subtitle}>
            {formatSubscribersCount(subscribersCount ?? subscribers.length)}
          </Text>
        </View>
        {filteredSubscribers.map(({ profile }) => (
          <SubscriberCard
            key={profile.user}
            profile={profile}
            onMessage={onMessage}
            onOpenProfile={onOpenProfile}
          />
        ))}
        {filteredSubscribers.length === 0 && search.trim() && !activePage.canLoadMore && !activePage.hasError ? (
          <View style={styles.noResults}>
            <Text style={[styles.noResultsText, { color: colors.textMuted }]}>{i18nT('shared:components.subscriptions.SubscriptionsTabContent.nichego_ne_naydeno_bf51f155')}</Text>
          </View>
        ) : null}
      </>
    );
  };

  return (
    <View style={styles.wrapper}>
      {renderTabBar()}
      {isSubscriptions && subscriptionFilters && (!compactFilterAction || filtersExpanded) ? (
        <View style={styles.filterBar}>
          <Chip label={t('sharedStatic:subscription.orderDefault')} selected={subscriptionFilters.ordering === 'default'} onPress={() => subscriptionFilters.changeOrder('default')} />
          <Chip label={t('sharedStatic:subscription.orderPublication')} selected={subscriptionFilters.ordering === 'publication_desc'} onPress={() => subscriptionFilters.changeOrder('publication_desc')} />
          <Chip label={t('sharedStatic:subscription.orderName')} selected={subscriptionFilters.ordering === 'name_asc'} onPress={() => subscriptionFilters.changeOrder('name_asc')} />
          <Chip label={t('sharedStatic:subscription.onlyUpdates')} selected={subscriptionFilters.onlyUpdates} onPress={subscriptionFilters.toggleUpdates} />
        </View>
      ) : null}
      {isActiveLoading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
        </View>
      ) : activePage.hasError && !hasRows ? (
        <EmptyState
          density="compact"
          icon="alert-circle"
          title={i18nT('sharedStatic:subscription.listLoadFailed')}
          action={{ label: retryLabel, onPress: activePage.retry }}
        />
      ) : isSubscriptions ? renderSubscriptionsTab() : renderSubscribersTab()}
      {!isActiveLoading && search.trim() && activePage.canLoadMore ? (
        <View style={styles.noResults}>
          <Text style={[styles.noResultsText, { color: colors.textMuted }]} accessibilityLiveRegion="polite">
            {i18nT('shared:components.subscriptions.SubscriptionsTabContent.partialSearch')}
          </Text>
        </View>
      ) : null}
      {!isActiveLoading && hasRows && activePage.hasError ? (
        <Text style={[styles.noResultsText, { color: colors.textMuted }]} accessibilityRole="alert">
          {i18nT('shared:components.subscriptions.SubscriptionsTabContent.nextPageFailed')}
        </Text>
      ) : null}
      {((!activePage.hasError && activePage.canLoadMore) || (hasRows && activePage.hasError)) ? (
        <Button
          label={activePage.hasError ? retryLabel : i18nT('profile:components.profile.ProfileEngagementDetailList.loadMore')}
          onPress={activePage.hasError ? activePage.retry : activePage.loadMore}
          loading={activePage.isFetching}
          disabled={activePage.isFetching}
          variant="outline"
          style={styles.pageAction}
        />
      ) : null}
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
    },
    compactTabRow: { flexDirection: 'row', alignItems: 'center' },
    compactTabBar: { flex: 1, minWidth: 0, marginRight: 8 },
    compactFilterToggle: { width: 44, minWidth: 44, minHeight: 44, marginRight: 16, marginBottom: 10, borderWidth: 1, borderRadius: DESIGN_TOKENS.radii.md, alignItems: 'center', justifyContent: 'center' },
    filterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 16, paddingBottom: 8 },
    pageAction: { alignSelf: 'center', marginVertical: DESIGN_TOKENS.spacing.sm },
    header: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
    subtitle: { marginTop: 4, fontSize: 13, color: colors.textMuted },
    loadingWrap: { padding: 16, alignItems: 'center', justifyContent: 'center', minHeight: 180 },
    tabBar: {
      flexDirection: 'row',
      marginHorizontal: 16,
      marginBottom: 10,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: colors.mutedBackground,
      padding: 4,
    },
    tab: {
      flex: 1,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingVertical: 9,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: DESIGN_TOKENS.radii.sm,
    },
    tabActive: {
      backgroundColor: colors.surface,
      ...(Platform.OS === 'web' ? WEB_CARD_SHADOW_STYLE : Platform.OS === 'android' ? { elevation: 1 } : {}),
    },
    tabText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
    tabTextActive: { color: colors.primaryText },
    searchContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 16,
      marginBottom: 8,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: 6,
      borderWidth: 1,
      borderRadius: DESIGN_TOKENS.radii.lg,
      gap: DESIGN_TOKENS.spacing.xs,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      ...(Platform.OS === 'web' ? WEB_TEXT_OUTLINE_NONE_STYLE : {}),
    },
    clearSearch: {
      width: DESIGN_TOKENS.touchTarget.minWidth,
      height: DESIGN_TOKENS.touchTarget.minHeight,
      alignItems: 'center',
      justifyContent: 'center',
      ...Platform.select({ web: { cursor: 'pointer' } as object, default: {} }),
    },
    noResults: { paddingVertical: DESIGN_TOKENS.spacing.xl, alignItems: 'center' },
    noResultsText: { fontSize: 14, fontStyle: 'italic' },
  });
