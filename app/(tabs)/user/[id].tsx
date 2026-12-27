import { readRetryTwice } from '@/utils/queryRetryPolicy';
import { useMemo, useCallback, useState, useEffect, useId } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Platform, ScrollView } from 'react-native';
import { useLocalSearchParams, useRoute, useRouter } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import Feather from '@expo/vector-icons/Feather';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '@/components/ui/Button';
import { useUserProfileCached } from '@/hooks/useUserProfileCached';
import { useThemedColors } from '@/hooks/useTheme';
import { useAuth } from '@/context/AuthContext';
import { useIsFocused } from 'expo-router';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { buildCanonicalUrl } from '@/utils/seo';
import { mapProfileRank } from '@/api/user';
import { isNotFoundError, isOfflineLikeError } from '@/api/clientErrors';

import { queryKeys } from '@/api/queryKeys';
import { webTouchScrollStyle } from '@/utils';
import { routes } from '@/utils/routes';
import { buildLoginHref } from '@/utils/authNavigation';
import { goBackOrReplace } from '@/utils/backNavigation';
import { fetchTravels, fetchTravelFacets } from '@/api/travelListQueries';
import { fetchAllFiltersOptimized } from '@/api/miscOptimized';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { countryDisplayName } from '@/utils/countryDisplayName';
import { resolveSupportedLocale } from '@/i18n/config';
import { useTranslation } from '@/i18n/LocaleProvider';
import { type PublicAuthorSort, type ProfileLoadMoreResult } from '@/components/screens/profile/PublicProfileTravelsTab';
import { resolveTravelUrl } from '@/utils/subscriptionsHelpers';
import { type ProfileTabKey } from '@/components/profile/ProfileTabs';
import { type ProfileStatPill } from '@/components/profile/ProfileStatPills';
import { PublicProfileHeader } from '@/components/screens/profile/PublicProfileHeader';
import { PublicProfileOverviewTab } from '@/components/screens/profile/PublicProfileOverviewTab';
import { PublicProfileTravelsTab } from '@/components/screens/profile/PublicProfileTravelsTab';
import { PublicSeriesSlot } from '@/components/travel/series/TravelSeriesSlots';
import { PublicProfileBlockedState } from '@/components/screens/profile/PublicProfileBlockedState';
import { useUserAchievements } from '@/hooks/useAchievementsApi';
import { useResponsive } from '@/hooks/useResponsive';
import { useHydrationReady } from '@/hooks/useHydrationReady';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { Travel } from '@/types/types';
import SubscriptionsTabContent from '@/components/subscriptions/SubscriptionsTabContent';
import { useProfileNavigationActions } from '@/hooks/useProfileNavigationActions';
import { useSubscriptionsData } from '@/hooks/useSubscriptionsData';
import { translate as i18nT } from '@/i18n'
import { shellRouteMetadata } from '@/utils/seoRoutes/routeMetadata'

const AUTHOR_TRAVELS_LIMIT = 12;
const SEARCH_DEBOUNCE_MS = 300;
const isEmptySearch = (search: string) => search === '';

function publicProfileFailureText(userId: string | null, error: unknown): string {
  if (!userId) return i18nT('auth:app.tabs.user.id.nekorrektnyy_id_polzovatelya_ebab8a55');
  if (isNotFoundError(error)) return i18nT('errors:utils.networkErrorHandler.zaprashivaemyy_resurs_ne_nayden_859798c3');
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 500) return i18nT('errors:utils.networkErrorHandler.oshibka_servera_pozhaluysta_poprobuyte_pozzh_bec5b04f');
  if (status === 0 || (status == null && isOfflineLikeError(error))) return i18nT('errors:utils.networkErrorHandler.net_podklyucheniya_k_internetu_proverte_vash_76b1a868');
  return i18nT('profile:app.tabs.user.id.loadError');
}

type SearchDraft = { authorId: string | null; routeKey: string; routeText: string; text: string };

const NO_COUNTRIES: number[] = [];
const normalizeSelectedCountries = (values: (string | number)[]) =>
  [...new Set(values.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))].sort((a, b) => a - b);

type AuthorControls = { authorId: string | null; countries: number[]; sort: PublicAuthorSort; revision: number };

function flattenPublicAuthorRoutes(pages: readonly { data: Travel[] }[] | undefined): Travel[] {
  const seen = new Set<string>();
  return (pages ?? []).flatMap(page => page.data).filter(travel => {
    const key = travel.id != null ? `id:${travel.id}` : travel.slug ? `slug:${travel.slug}` : null;
    if (key === null) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function usePublicAuthorTravels(userId: string | null, search: string | null, enabled: boolean, countries: number[] = NO_COUNTRIES, sort: PublicAuthorSort = '', selectionRevision = '') {
  const viewer = useQueryOwner();
  return useInfiniteQuery({
    queryKey: [...queryKeys.userTravels(userId), search, countries, sort, selectionRevision, viewer],
    queryFn: ({ pageParam, signal }) =>
      fetchTravels(pageParam, AUTHOR_TRAVELS_LIMIT, search ?? '', {
        user_id: userId, publish: 1, moderation: 1,
        ...(countries.length ? { countries } : {}),
        ...(sort ? { sort } : {}),
      }, { signal }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, _pages, lastPageParam) => {
      const next = lastPageParam + 1;
      return lastPage.data.length > 0 && next * AUTHOR_TRAVELS_LIMIT < lastPage.total ? next : undefined;
    },
    enabled: enabled && search !== null,
    staleTime: 5 * 60 * 1000,
    // A revision is intentionally never reused; keeping its old pages in the
    // normal ten-minute cache would accumulate one large list per click.
    ...(selectionRevision ? { gcTime: 0 } : {}),
    retry: readRetryTwice,
  });
}

export default function PublicUserProfileScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{ id?: string }>();
  // Expo's local-params hook decodes URL escapes again. Read the navigation
  // value directly so a query containing a literal percent escape is preserved.
  const { key: routeKey, params: routeParams } = useRoute();
  const searchParam = routeParams && 'q' in routeParams ? routeParams.q : undefined;
  const routeText = typeof searchParam === 'string' ? searchParam : '';
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { isMobile } = useResponsive();
  const hydrationReady = useHydrationReady();

  const userId = useMemo(() => {
    if (!hydrationReady) return null;
    const raw = params?.id;
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    return Number.isSafeInteger(n) && n > 0 ? String(n) : null;
  }, [hydrationReady, params?.id]);

  const { i18n } = useTranslation();
  const locale = resolveSupportedLocale([i18n.resolvedLanguage ?? i18n.language]);
  const viewer = useQueryOwner();
  const selectionEpoch = useId();
  const [controls, setControls] = useState<AuthorControls>({ authorId: userId, countries: NO_COUNTRIES, sort: '', revision: 0 });
  const countryIds = controls.authorId === userId ? controls.countries : NO_COUNTRIES;
  const sort = controls.authorId === userId ? controls.sort : '';
  const selectionRevision = controls.authorId === userId && controls.revision ? `${selectionEpoch}:${controls.revision}` : '';
  if (controls.authorId !== userId) setControls({ authorId: userId, countries: NO_COUNTRIES, sort: '', revision: 0 });
  const handleCountries = (values: (number | string)[]) => {
    const next = normalizeSelectedCountries(values);
    setControls(previous => previous.authorId === userId && next.join(',') === previous.countries.join(',')
      ? previous : { authorId: userId, countries: next, sort: previous.authorId === userId ? previous.sort : '', revision: previous.revision + 1 });
  };
  const handleSort = (value: PublicAuthorSort) => setControls(previous => previous.authorId === userId && previous.sort === value
    ? previous : { authorId: userId, countries: previous.authorId === userId ? previous.countries : NO_COUNTRIES, sort: value, revision: previous.revision + 1 });

  const resetCountries = () => handleCountries([]);

  const [draft, setDraft] = useState<SearchDraft | null>(null);
  const activeDraft = draft?.authorId === userId && draft.routeKey === routeKey && draft.routeText === routeText
    ? draft
    : null;
  if (draft && !activeDraft) setDraft(null);
  const searchText = activeDraft?.text ?? routeText;
  const search = searchText.trim();
  const searchPending = search.length > 0 && search !== routeText.trim();
  const settledText = useDebouncedValue(searchText, SEARCH_DEBOUNCE_MS, isEmptySearch);

  useEffect(() => {
    // On web, Expo replaces the history entry. Commit after typing pauses to
    // avoid flooding browser history (Safari limits consecutive replacements).
    if (isFocused && activeDraft && settledText === searchText && searchText !== routeText) {
      router.setParams({ q: searchText || undefined });
    }
  }, [activeDraft, isFocused, routeText, router, searchText, settledText]);

  const { profile, isLoading, error, fullName } = useUserProfileCached(userId, {
    enabled: !!userId,
  });
  const displayName = fullName || i18nT('profile:app.tabs.profile.defaultUserName');

  const [avatarError, setAvatarError] = useState(false);
  // Expo Router переиспользует инстанс при смене param — сбрасываем флаг ошибки
  // аватара, иначе 404 предыдущего профиля скрывал бы валидный аватар нового.
  useEffect(() => {
    setAvatarError(false);
  }, [userId, profile?.avatar]);

  const [localTab, setActiveTab] = useState<ProfileTabKey>('travels');
  const tabIdPrefix = useId();

  useEffect(() => {
    setActiveTab('travels');
  }, [userId]);

  const socials = useMemo(
    () =>
      profile
        ? [
            { key: 'youtube', label: i18nT('auth:app.tabs.user.id.youtube_607e07f5'), value: profile.youtube },
            { key: 'instagram', label: i18nT('auth:app.tabs.user.id.instagram_2e202e54'), value: profile.instagram },
            { key: 'twitter', label: i18nT('auth:app.tabs.user.id.twitter_4a585f6e'), value: profile.twitter },
            { key: 'vk', label: i18nT('auth:app.tabs.user.id.vk_43635279'), value: profile.vk },
          ]
            .filter((s) => Boolean(String(s.value ?? '').trim()))
            .map((s) => ({ key: s.key, label: s.label, value: String(s.value) }))
        : [],
    [profile]
  );

  const { userId: currentUserId, isAuthenticated, authReady } = useAuth();
  // userId уже нормализован (Number→String); нормализуем currentUserId симметрично,
  // иначе разное форматирование (ведущие нули и т.п.) ломает own-profile UI.
  const isOwnProfile =
    currentUserId != null && userId != null && String(Number(currentUserId)) === userId;
  const publicWebTabs = Platform.OS === 'web' && !isOwnProfile;
  const routeTab = routeParams && 'tab' in routeParams ? routeParams.tab : undefined;
  const activeTab = publicWebTabs ? (routeTab === 'achievements' ? 'overview' : 'travels') : localTab;
  // #2134: заблокированный вами — путешествия не запрашиваются и не показываются.
  const isBlockedByMe = !isOwnProfile && profile?.is_blocked_by_me === true;

  const needsSocialCounts = Boolean(profile && !profile.tab_counters);
  const {
    subscribers,
    authors,
    subscriptionsLoading,
    subscribersLoading,
    subscriptionsCount: subscriptionsListCount,
    subscribersCount: subscribersListCount,
    subscriptionsPage,
    subscribersPage,
    handleUnsubscribe,
  } = useSubscriptionsData({
    enabled: isOwnProfile && isFocused,
    readSubscriptions: activeTab === 'subscriptions' || needsSocialCounts,
    readSubscribers: activeTab === 'subscribers' || needsSocialCounts,
  });

  const subscribersCount = subscribersListCount ?? profile?.tab_counters?.subscribers ??
    (subscribersPage?.hasError || subscribersListCount === null ? null : undefined);
  const subscriptionsCount = subscriptionsListCount ?? profile?.tab_counters?.subscriptions;

  const userAchievementsQuery = useUserAchievements(userId);
  const peerReceived = userAchievementsQuery.data?.peerReceived ?? [];
  const badgesCount = userAchievementsQuery.data?.rank?.badgesCount ??
    (userAchievementsQuery.isError || userAchievementsQuery.isPaused || userAchievementsQuery.isSuccess ? null : undefined);
  // Ранг для шапки (#847): profile.rank_summary даёт первый пейнт без ожидания
  // achievements-запроса, затем сверяемся с achievements (тот же ранг с бэка).
  const profileRank = useMemo(() => mapProfileRank(profile), [profile]);
  const headerRank = userAchievementsQuery.data?.rank ?? profileRank;

  const canReadTravels = !!userId && !isBlockedByMe;
  const browseQuery = usePublicAuthorTravels(userId, '', canReadTravels);
  const filtered = Boolean(search || countryIds.length || sort);
  const requestedSearch = filtered && !searchPending && activeTab === 'travels' ? search : null;
  const filteredQuery = usePublicAuthorTravels(userId, requestedSearch, canReadTravels && !!profile, countryIds, sort, selectionRevision);
  const routesQuery = filtered ? filteredQuery : browseQuery;
  const routesUnavailableOffline = !routesQuery.data && routesQuery.isPending && routesQuery.fetchStatus === 'paused';
  const displayedRoutes = useMemo(() => flattenPublicAuthorRoutes(routesQuery.data?.pages), [routesQuery.data]);
  const paginationScope = JSON.stringify([userId, viewer, filtered, requestedSearch, countryIds, sort, selectionRevision]);
  const loadMoreRoutes = async (): Promise<ProfileLoadMoreResult> => {
    try {
      const result = await routesQuery.fetchNextPage({ cancelRefetch: false });
      if (!result || result.isFetchNextPageError || result.isError || !result.data) return { status: 'error' };
      const loaded = flattenPublicAuthorRoutes(result.data.pages).length;
      return { status: 'success', loaded, added: Math.max(0, loaded - displayedRoutes.length) };
    } catch { return { status: 'error' }; }
  };
  const authorTravelsTotal = browseQuery.data?.pages.at(-1)?.total ?? (browseQuery.isError ? null : undefined);
  // Country options are facets of the author's entire published corpus, never
  // inferred from the current page. Text/sort affect the list, not this menu.
  const facetParams = { user_id: userId, publish: 1, moderation: 1 };
  const facets = useQuery({
    queryKey: [...queryKeys.travelFacets('', facetParams), viewer],
    queryFn: ({ signal }) => fetchTravelFacets('', facetParams, { signal }),
    enabled: canReadTravels && !!profile && activeTab === 'travels',
    staleTime: 5 * 60 * 1000,
    retry: readRetryTwice,
  });
  const dictionary = useQuery({
    queryKey: queryKeys.filterOptions(locale),
    queryFn: ({ signal }) => fetchAllFiltersOptimized({ signal, lang: locale }),
    enabled: canReadTravels && !!profile && activeTab === 'travels' && locale !== 'ru',
    staleTime: 5 * 60 * 1000,
    retry: readRetryTwice,
  });
  const countryOptions = useMemo(() => {
    const references = new Map((dictionary.data?.countries ?? []).map(row => [Number(row.country_id), row]));
    return (facets.data?.facets.countries ?? []).filter(row => row.count > 0 && Number.isSafeInteger(Number(row.id)) && Number(row.id) > 0)
      .map(row => ({
        id: Number(row.id),
        name: countryDisplayName(references.get(Number(row.id)) ?? { name: row.name }, locale) || row.name,
      }));
  }, [dictionary.data?.countries, facets.data?.facets.countries, locale]);

  const handleSearchChange = (text: string) => setDraft({ authorId: userId, routeKey, routeText, text });

  const handleOpenTravel = useCallback(
    (travel: Travel) => {
      const url = resolveTravelUrl(travel as any);
      if (url) router.push(url as any);
    },
    [router]
  );

  const handleWriteMessage = useCallback(() => {
    if (!userId || !authReady) return;
    router.push(isAuthenticated
      ? routes.messages(userId)
      : buildLoginHref({
          redirect: `/messages?userId=${encodeURIComponent(userId)}`,
          intent: 'message-author',
        }) as ReturnType<typeof routes.messages>);
  }, [authReady, isAuthenticated, router, userId]);

  const { handleMessageUser, handleOpenSubscribedTravel, handleOpenSubscribedProfile, handleFindTravels } =
    useProfileNavigationActions();

  const handleChangeTab = useCallback((tab: ProfileTabKey) => {
    if (publicWebTabs) router.setParams({ tab: tab === 'overview' ? 'achievements' : undefined });
    else setActiveTab(tab);
  }, [publicWebTabs, router]);

  // Таб «Уровень» без счётчика: badgesCount на нём читался как «Уровень 13»
  // и противоречил рангу в шапке («Ур.5»). Число достижений остаётся в пилюле.
  const tabCounts = useMemo<Partial<Record<ProfileTabKey, number | null>>>(
    () => ({
      travels: authorTravelsTotal,
      subscribers: subscribersCount,
      subscriptions: subscriptionsCount,
    }),
    [authorTravelsTotal, subscribersCount, subscriptionsCount]
  );

  const statPills = useMemo<ProfileStatPill[]>(() => {
    const pills: ProfileStatPill[] = [
      {
        key: 'travels',
        label: i18nT('auth:app.tabs.user.id.marshruty_30d765de'),
        value: authorTravelsTotal,
        icon: 'map',
        onPress: () => handleChangeTab('travels'),
        accessibilityHint: i18nT('auth:app.tabs.user.id.pokazat_opublikovannye_marshruty_avtora_863ec77c'),
      },
    ];

    if (isOwnProfile) {
      pills.push({
        key: 'subscribers',
        label: i18nT('auth:app.tabs.user.id.podpischiki_3e8b3c47'),
        value: subscribersCount,
        loading: subscribersCount === undefined,
        icon: 'users',
        onPress: () => handleChangeTab('subscribers'),
        accessibilityHint: i18nT('auth:app.tabs.user.id.pokazat_podpischikov_pod_shapkoy_profilya_399b3201'),
      });
    }

    pills.push({
      key: 'achievements',
      label: i18nT('auth:app.tabs.user.id.dostizheniya_6c995dc0'),
      value: badgesCount,
      loading: badgesCount === undefined,
      icon: 'award',
      onPress: () => handleChangeTab('overview'),
      accessibilityHint: i18nT('auth:app.tabs.user.id.otkryt_obzor_s_dostizheniyami_73cc4a8a'),
    });

    return pills;
  }, [authorTravelsTotal, isOwnProfile, subscribersCount, badgesCount, handleChangeTab]);

  if (!hydrationReady || isLoading) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
        </View>
      </SafeAreaView>
    );
  }

  if (!userId || error || !profile) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <View style={styles.errorWrap}>
          <Text style={styles.errorTitle}>{i18nT('auth:app.tabs.user.id.profil_nedostupen_59cc6751')}</Text>
          <Text style={styles.errorText}>
            {publicProfileFailureText(userId, error)}
          </Text>
          <Button
            label={i18nT('auth:app.tabs.user.id.nazad_84ede616')}
            onPress={() => goBackOrReplace(router, '/search')}
            variant="secondary"
            size="sm"
            icon={<Feather name="arrow-left" size={16} color={colors.primaryDark} />}
            style={styles.backButton}
          />
        </View>
      </SafeAreaView>
    );
  }

  const isOverview = activeTab === 'overview';
  const isSubscriptionsSection = activeTab === 'subscriptions' || activeTab === 'subscribers';

  const panelContent = isBlockedByMe ? (
      <PublicProfileBlockedState userId={userId} fullName={fullName || undefined} />
    ) : isOverview ? (
      <PublicProfileOverviewTab userId={userId} fullName={fullName || ''} isOwnProfile={isOwnProfile} />
    ) : isSubscriptionsSection && isOwnProfile ? (
      <SubscriptionsTabContent
        activeTab={activeTab}
        showTabBar={false}
        subscriptionsCount={subscriptionsCount}
        subscribersCount={subscribersCount}
        subscriptionsPage={subscriptionsPage}
        subscribersPage={subscribersPage}
        subscribers={subscribers}
        authors={authors}
        subscriptionsLoading={subscriptionsLoading}
        subscribersLoading={subscribersLoading}
        handleUnsubscribe={handleUnsubscribe}
        onMessage={handleMessageUser}
        onOpenTravel={handleOpenSubscribedTravel}
        onOpenProfile={handleOpenSubscribedProfile}
        onFindTravels={handleFindTravels}
      />
    ) : (
      <>
      <PublicSeriesSlot kind="author" id={Number(userId)} active={isFocused} />
      <PublicProfileTravelsTab
        key={userId}
        travels={displayedRoutes}
        total={routesQuery.data?.pages.at(-1)?.total ?? 0}
        searchText={searchText}
        countryOptions={countryOptions}
        countryIds={countryIds}
        onCountryChange={handleCountries}
        onResetCountries={resetCountries}
        countriesUnavailable={facets.isError || (!facets.data && facets.fetchStatus === 'paused')}
        onReloadCountries={() => { void facets.refetch(); }}
        sort={sort}
        onSortChange={handleSort}
        onSearchChange={handleSearchChange}
        isLoading={searchPending || routesQuery.isLoading}
        isError={routesQuery.isError && !routesQuery.isFetchNextPageError}
        isLoadMoreError={routesQuery.isFetchNextPageError}
        paginationScope={paginationScope}
        unavailableOffline={routesUnavailableOffline}
        hasNextPage={routesQuery.hasNextPage}
        isLoadingMore={routesQuery.isFetchingNextPage}
        isMobile={isMobile}
        isFocused={isFocused}
        onOpenTravel={handleOpenTravel}
        onLoadMore={loadMoreRoutes}
      />
      </>
    );

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {isFocused && (
        <InstantSEO
          headKey={`user-${userId}`}
          title={`${displayName} | MeTravel`}
          description={i18nT('auth:app.tabs.user.id.profil_avtora_value1_na_metravel_471497a1', { value1: fullName || '' })}
          canonical={buildCanonicalUrl(`/user/${userId}`)}
          ogType="website"
        />
      )}
      <ScrollView style={[styles.scrollView, webTouchScrollStyle]} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {Platform.OS === 'web' && (
          <h1
            style={
              {
                position: 'absolute' as const,
                width: 1,
                height: 1,
                padding: 0,
                margin: -1,
                overflow: 'hidden' as const,
                clip: 'rect(0,0,0,0)',
                whiteSpace: 'nowrap',
                borderWidth: 0,
              } as any
            }
          >{`${displayName} | MeTravel`}</h1>
        )}

        <PublicProfileHeader
          userId={userId}
          fullName={fullName || ''}
          profile={profile}
          avatarError={avatarError}
          onAvatarError={() => setAvatarError(true)}
          isOwnProfile={isOwnProfile}
          socials={socials}
          peerReceived={peerReceived}
          earnedBadges={userAchievementsQuery.data?.earned}
          rank={headerRank}
          statPills={statPills}
          activeTab={activeTab}
          onChangeTab={handleChangeTab}
          tabCounts={tabCounts}
          webTabIdPrefix={publicWebTabs ? tabIdPrefix : undefined}
          onWriteMessage={handleWriteMessage}
        />

        {publicWebTabs && !isBlockedByMe ? (
          (['travels', 'overview'] as const).map((tab) => (
            <View
              key={tab}
              role="tabpanel"
              nativeID={`${tabIdPrefix}-panel-${tab}`}
              aria-labelledby={`${tabIdPrefix}-tab-${tab}`}
              style={tab !== activeTab ? { display: 'none' } : undefined}
            >
              {tab === activeTab ? panelContent : null}
            </View>
          ))
        ) : panelContent}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollView: {
      flex: 1,
    },
    loader: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    content: {
      paddingBottom: 24,
    },
    errorWrap: {
      flex: 1,
      padding: 16,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
    },
    errorTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
    },
    errorText: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: 'center',
    },
    backButton: {
      marginTop: 6,
    },
  });

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  return shellRouteMetadata()
}
