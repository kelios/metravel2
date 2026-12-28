import { useCallback, useMemo, useState } from 'react';
import { Caption } from '@/components/ui/Typography';
import LinkPressable from '@/components/ui/LinkPressable';
import GuestTransferNotice from '@/components/favorites/GuestTransferNotice';
import { armGuestTravelSync } from '@/utils/guestTravelFavorites'
import { buildExplicitLoginHref } from '@/utils/authNavigation';
import GuestAccountPrompt from '@/components/auth/GuestAccountPrompt';
import { View, StyleSheet, Pressable, Platform, ScrollView, TextInput } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/context/AuthContext';
import { useFavoriteToggle } from '@/hooks/useFavoriteToggle';
import { useFavorites } from '@/context/FavoritesContext';
import EmptyState from '@/components/ui/EmptyState';
import TabTravelCard from '@/components/listTravel/TabTravelCard';
import { globalFocusStyles } from '@/styles/globalFocus';
import { confirmAction } from '@/utils/confirmAction';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useResponsive } from '@/hooks/useResponsive';
import { calculateColumns } from '@/components/listTravel/utils/listTravelHelpers';
import { BREAKPOINTS } from '@/components/listTravel/utils/listTravelConstants';
import { useThemedColors } from '@/hooks/useTheme';
import { webTouchScrollStyle } from '@/utils';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { buildCanonicalUrl } from '@/utils/seo';
import { cleanTravelTitle } from '@/utils/cleanTravelTitle';
import ProfileCollectionHeader from '@/components/profile/ProfileCollectionHeader'
import { goBackOrReplace } from '@/utils/backNavigation'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import ContributionBanner from '@/components/common/ContributionBanner';
import { translate as i18nT } from '@/i18n'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { useFavoritesCollection } from '@/hooks/useFavoritesData';
import { isPhoneLayout } from '@/utils/phoneLayout';
import { staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata';
import { filterSavedCollection } from '@/utils/collectionSearch';
import { searchInputAccessibilityProps } from '@/utils/webProps';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useFavoriteCollections } from '@/hooks/useFavoriteCollections';
import FavoriteCollectionsPanel, { FavoriteCollectionMembership } from '@/components/favorites/FavoriteCollectionsPanel';
import { favoriteCollectionMember } from '@/utils/localFavoriteCollections';


export default function FavoritesScreen() {
    const router = useRouter();
    const canonical = buildCanonicalUrl('/favorites');
    const { width } = useResponsive();
    const { isAuthenticated, authReady, userId } = useAuth();
    const { clearFavorites } = useFavorites();
    const collection = useFavoritesCollection(authReady && isAuthenticated, true);
    const { data: favorites, refetch } = collection;
    const webGuest = Platform.OS === 'web' && !isAuthenticated;
    const complete = webGuest || collection.isComplete;
    const localCollections = useFavoriteCollections(authReady && isAuthenticated ? userId : null);
    const { toggle: toggleFavorite } = useFavoriteToggle();
    const colors = useThemedColors();
    const [searchState, setSearchState] = useState({ owner: userId, text: '' });
    const search = searchState.owner === userId ? searchState.text : '';
    if (searchState.owner !== userId) setSearchState({ owner: userId, text: '' });
    const setSearch = (text: string) => setSearchState({ owner: userId, text });

    // AND-14: Pull-to-Refresh
    const [refreshing, setRefreshing] = useState(false);
    const onRefresh = useCallback(async () => {
        if (refreshing) return;
        setRefreshing(true);
        try {
            if (isAuthenticated && userId) {
                await refetch();
            }
        } catch {
            // React Query сохраняет предыдущий кэш; экран остаётся рабочим офлайн.
        } finally {
            setRefreshing(false);
        }
    }, [isAuthenticated, refreshing, userId, refetch]);

    const handleBackToProfile = useCallback(() => {
        goBackOrReplace(router, '/profile');
    }, [router]);

    const styles = useMemo(() => StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: colors.background,
        },
        listContent: {
            paddingHorizontal: 16,
            paddingBottom: 24,
            paddingTop: 12,
        },
        collectionPanel: { marginHorizontal: 16, marginTop: 8 },
        guestSync: { marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
        guestNote: { flex: 1, minWidth: 0 },
        signIn: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
        searchBar: {
            marginHorizontal: 16,
            marginTop: 8,
            minHeight: 44,
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: 12,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: DESIGN_TOKENS.radii.md,
            backgroundColor: colors.surface,
            gap: 8,
        },
        searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.text, paddingVertical: 8 },
        clearSearch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
        cardsGrid: {
            width: '100%',
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'flex-start',
            alignItems: 'flex-start',
        },
        gridItem: {
            position: 'relative',
        },
        card: {
            width: '100%',
            marginRight: 0,
        },
        cardWrap: {
            marginBottom: 14,
        },
        // Прозрачная рамка тач-таргета 44dp: кнопка абсолютная, поэтому рамка
        // ничего не двигает, а видимый кружок остаётся на прежнем месте
        // (центр 26/26 = top/left 4 + половина рамки).
        removeButton: {
            position: 'absolute',
            top: 4,
            left: 4,
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
        },
        removeButtonShape: {
            width: 32,
            height: 32,
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.danger,
            borderWidth: 1,
            borderColor: colors.borderLight,
        },
    }), [colors]);

    const handleClearAll = useCallback(async () => {
        try {
            if (!clearFavorites) return;

            const confirmed = await confirmAction({
                title: i18nT('shared:app.tabs.favorites.ochistit_hochu_poehat_250e6c33'),
                message: i18nT('shared:app.tabs.favorites.ochistit_hochu_poehat_8e2219f3'),
                confirmText: i18nT('shared:app.tabs.favorites.ochistit_97020d69'),
                cancelText: i18nT('common:action.cancel'),
            });
            if (!confirmed) return;

            await clearFavorites();
        } catch (error) {
            console.error('Error clearing favorites:', error);
        }
    }, [clearFavorites]);

    const canClear = isAuthenticated && typeof clearFavorites === 'function' && Array.isArray(favorites) && favorites.length > 0;
    const clearLabel = i18nT('shared:app.tabs.favorites.ochistit_hochu_poehat_250e6c33');

    // #2099: на телефоне заголовок, «←» и «Очистить» живут в строке HeaderContextBar
    // («⋯»); ProfileCollectionHeader там молчит, на desktop рисует прежнюю шапку.
    useScreenHeader({
        title: i18nT('shared:app.tabs.favorites.hochu_poehat_d89b6117'),
        overflow: canClear
            ? [{ key: 'clear', label: clearLabel, icon: 'trash-2', onPress: handleClearAll, accessibilityLabel: clearLabel, destructive: true }]
            : undefined,
    });

    // #1438: нормализатор отдаёт пустую строку, когда пригодного адреса нет
    // («ссылки нет»). Без гарда `router.push('')` уводил бы на индекс-роут.
    const handleOpen = useCallback(
        (url: string) => {
            if (!url) return;
            router.push(url as any);
        },
        [router]
    );

    const { isPhone, isLargePhone, isTablet: isTabletSize, isDesktop: isDesktopSize, isPortrait } = useResponsive();
    const isMobileDevice = isPhoneLayout({ width, isPhone, isLargePhone }) || (isTabletSize && isPortrait);
    const isCardsSingleColumn = (width || 0) < BREAKPOINTS.MOBILE;

    const gapSize = (width || 0) < BREAKPOINTS.XS ? 6
        : (width || 0) < BREAKPOINTS.SM ? 8
        : (width || 0) < BREAKPOINTS.MOBILE ? 10
        : (width || 0) < BREAKPOINTS.TABLET ? 12
        : (width || 0) < BREAKPOINTS.DESKTOP ? 14
        : 16;

    const numColumns = (() => {
        if (isCardsSingleColumn) return 1;
        const effectiveWidth = isDesktopSize ? (width || 0) - 0 : (width || 0);
        if (isMobileDevice) return calculateColumns(width || 0, isPortrait ? 'portrait' : 'landscape');
        if (!isTabletSize || !isPortrait) return calculateColumns(effectiveWidth, 'landscape');
        return calculateColumns(effectiveWidth, 'portrait');
    })();

    const data = useMemo(() => (Array.isArray(favorites) ? favorites : []), [favorites]);
    const filteredData = useMemo(() => {
        const members = localCollections.selected ? new Set(localCollections.selected.members) : null;
        return filterSavedCollection(members ? data.filter(item => {
            const key = favoriteCollectionMember(item);
            return key !== null && members.has(key);
        }) : data, search);
    }, [data, search, localCollections.selected]);
    const collectionsPanel = localCollections.key ? <View style={styles.collectionPanel}>
        <FavoriteCollectionsPanel key={localCollections.key} model={localCollections} />
    </View> : null;

    const seoBlock = (
        <InstantSEO
            headKey="favorites"
            title={i18nT('shared:app.tabs.favorites.hochu_poehat_metravel_ece49980')}
            description={i18nT('shared:app.tabs.favorites.marshruty_kuda_vy_hotite_poehat_c9209d67')}
            canonical={canonical}
            robots="noindex, nofollow"
        />
    );

    if (!authReady || (webGuest && favorites === undefined)) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {seoBlock}
                <ProfileCollectionHeader titleLevel={1} title={i18nT('shared:app.tabs.favorites.hochu_poehat_d89b6117')} onBackPress={handleBackToProfile} />
                <View style={styles.listContent}>
                    {Array.from({ length: 3 }).map((_, index) => (
                        <View key={index} style={styles.cardWrap}>
                            <SkeletonLoader width="100%" height={280} borderRadius={12} style={styles.card} />
                        </View>
                    ))}
                </View>
            </SafeAreaView>
        );
    }

    if (!isAuthenticated && !webGuest) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {seoBlock}
                <ProfileCollectionHeader titleLevel={1} title={i18nT('shared:app.tabs.favorites.hochu_poehat_d89b6117')} onBackPress={handleBackToProfile} />
                {/* #2898: выгоды аккаунта и две кнопки вместо «Войдите» + «Войти». */}
                <GuestAccountPrompt
                    redirect="/favorites"
                    intent="favorites"
                    titleLevel={2}
                    title={i18nT('authStatic:authScreen.guest.favorites.title')}
                />
            </SafeAreaView>
        );
    }

    const transferNotice = Platform.OS === 'web' && isAuthenticated && userId ? (
        <GuestTransferNotice owner={userId} style={styles.guestSync} />
    ) : null;

    if (data.length === 0 && !complete && collection.isFetching) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {seoBlock}
                <ProfileCollectionHeader titleLevel={1} title={i18nT('shared:app.tabs.favorites.hochu_poehat_d89b6117')} onBackPress={handleBackToProfile} />
                {transferNotice}
                <View style={styles.listContent}>
                    {Array.from({ length: 3 }).map((_, index) => (
                        <View key={index} style={styles.cardWrap}>
                            <SkeletonLoader width="100%" height={280} borderRadius={12} style={styles.card} />
                        </View>
                    ))}
                </View>
            </SafeAreaView>
        );
    }

    const collectionStatus = !complete ? (
        <EmptyState density="compact" icon={collection.isFetching ? 'refresh-cw' : 'alert-circle'}
            title={i18nT(collection.isFetching ? 'sharedStatic:favorites.loadingAll' : 'sharedStatic:favorites.loadIncomplete')}
            description={data.length ? i18nT('sharedStatic:favorites.cachedOnly') : undefined}
            variant={collection.isFetching ? 'default' : 'error'}
            action={collection.isFetching ? undefined : {
                label: i18nT('sharedStatic:favorites.retry'), onPress: () => void refetch(),
            }} />
    ) : null;

    if (data.length === 0 && !complete) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {seoBlock}
                <ProfileCollectionHeader titleLevel={1} title={i18nT('shared:app.tabs.favorites.hochu_poehat_d89b6117')} onBackPress={handleBackToProfile} />
                {transferNotice}
                <View {...SCREEN_CONTENT_FIRST_PROPS}>{collectionStatus}</View>
            </SafeAreaView>
        );
    }

    if (data.length === 0) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {seoBlock}
                <ProfileCollectionHeader titleLevel={1} title={i18nT('shared:app.tabs.favorites.hochu_poehat_d89b6117')} onBackPress={handleBackToProfile} />
                {transferNotice}
                {collectionsPanel}
                <View {...SCREEN_CONTENT_FIRST_PROPS}>
                    <EmptyState
                        density="full"
                        titleHeadingLevel={webGuest ? 2 : undefined}
                        icon="heart"
                        title={i18nT('shared:app.tabs.favorites.v_hochu_poehat_poka_pusto_e39c47ea')}
                        description={i18nT('shared:app.tabs.favorites.nazhmite_na_kartochke_marshruta_chtoby_dobav_80112c03')}
                        variant="empty"
                        action={{
                            label: i18nT('shared:app.tabs.favorites.nayti_marshruty_ab318302'),
                            onPress: () => router.push('/search'),
                        }}
                        secondaryAction={webGuest ? {
                            label: i18nT('authStatic:authScreen.guest.signIn'),
                            onPress: () => router.push(buildExplicitLoginHref({ intent: 'favorites', fallbackRedirect: '/favorites' }) as never),
                        } : {
                            label: i18nT('shared:app.tabs.favorites.populyarnye_marshruty_fcb7673e'),
                            onPress: () => router.push('/travelsby'),
                        }}
                    />
                </View>
            </SafeAreaView>
        );
    }

    const searchLabel = i18nT('sharedStatic:favorites.searchPlaceholder');
    const clearSearchLabel = i18nT('shared:components.forms.SimpleMultiSelect.clearSearch');
    const noMatches = complete && localCollections.selected && !search ? (
        <EmptyState density="compact" icon="folder" title={i18nT('sharedStatic:favoriteCollections.empty')}
            action={{ label: i18nT('sharedStatic:favoriteCollections.all'), onPress: () => localCollections.select(null) }} />
    ) : complete ? (
        <EmptyState density="compact" icon="search" title={i18nT('shared:components.forms.SimpleMultiSelect.nichego_ne_naydeno_488dcd8f')}
            action={{ label: i18nT('sharedStatic:publicProfileTravels.resetSearch'), onPress: () => setSearch('') }} />
    ) : null;
    const removeFavoriteLabel = i18nT('shared:app.tabs.favorites.udalit_iz_hochu_poehat_4f301763');

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
            {seoBlock}
            <ProfileCollectionHeader
                titleLevel={1}
                title={i18nT('shared:app.tabs.favorites.hochu_poehat_d89b6117')}
                onBackPress={handleBackToProfile}
                showClearButton={canClear}
                onClearPress={handleClearAll}
                clearAccessibilityLabel={clearLabel}
            />

            {transferNotice}
            {collectionStatus}
            {webGuest && (
                <View style={styles.guestSync}>
                    <Caption style={styles.guestNote}>
                        {i18nT('travel:components.travel.FavoriteButton.sohraneno_na_etom_ustroystve_cdc5e362')}{' · '}
                        {i18nT('travel:components.travel.FavoriteButton.voydite_chtoby_sinhronizirovat_hochu_poehat_f0f4f24d')}
                    </Caption>
                    <LinkPressable onPress={armGuestTravelSync} style={styles.signIn} href={buildExplicitLoginHref({ intent: 'favorites', fallbackRedirect: '/favorites' }) as never}>
                        <Caption color={colors.primaryText}>{i18nT('authStatic:authScreen.guest.signIn')}</Caption>
                    </LinkPressable>
                </View>
            )}
            {collectionsPanel}
            <View style={styles.searchBar}>
                <Feather name="search" size={18} color={colors.textMuted} />
                <TextInput {...searchInputAccessibilityProps()} accessibilityLabel={searchLabel} placeholder={searchLabel}
                    placeholderTextColor={colors.textMuted} style={styles.searchInput} value={search} onChangeText={setSearch} />
                {search ? <Pressable accessibilityRole="button" accessibilityLabel={clearSearchLabel}
                    style={[styles.clearSearch, globalFocusStyles.focusable]} onPress={() => setSearch('')}>
                    <Feather name="x" size={18} color={colors.textMuted} />
                </Pressable> : null}
            </View>
            {Platform.OS === 'web' ? (
                <ScrollView
                    style={webTouchScrollStyle}
                    contentContainerStyle={styles.listContent}
                >
                    <View
                        style={[styles.cardsGrid, { gap: gapSize, rowGap: gapSize, columnGap: gapSize }]}
                        {...SCREEN_CONTENT_FIRST_PROPS}
                    >
                        {filteredData.map((item: any) => {
                            const title = cleanTravelTitle(item.title, item.country ?? item.countryName);
                            const cols = Math.max(1, numColumns);
                            const calcWidth = cols > 1
                                ? `calc((100% - ${(cols - 1) * gapSize}px) / ${cols})`
                                : '100%';

                            return (
                            <View
                                key={`${item.type || 'travel'}-${item.id}`}
                                style={[
                                    styles.gridItem,
                                    isCardsSingleColumn
                                        ? { flex: 1, width: '100%', maxWidth: '100%', minWidth: 0, flexBasis: '100%' as any }
                                        : { flexGrow: 0, flexShrink: 0, flexBasis: calcWidth as any, width: calcWidth as any, maxWidth: calcWidth as any, minWidth: 0 },
                                ]}
                            >
                                <TabTravelCard
                                    item={{
                                        id: item.id,
                                        title,
                                        imageUrl: item.imageUrl,
                                        city: item.city ?? null,
                                        country: item.country ?? item.countryName ?? null,
                                    }}
                                    badge={{
                                        icon: 'heart',
                                        backgroundColor: colors.danger,
                                        iconColor: colors.textOnDark,
                                    }}
                                    onPress={() => handleOpen(item.url)}
                                    webHref={item.url || undefined}
                                    layout="grid"
                                    style={styles.card}
                                />

                                {!webGuest && <FavoriteCollectionMembership key={`${localCollections.key ?? 'guest'}:${item.type}:${item.id}`} model={localCollections} item={item} title={title} />}
                                <Pressable
                                    style={[styles.removeButton, globalFocusStyles.focusable]}
                                    onPress={() => void toggleFavorite({ id: item.id, type: item.type, title: item.title, url: item.url, imageUrl: item.imageUrl, country: item.country, city: item.city, source: 'favorites_screen' })}
                                    accessibilityRole="button"
                                    accessibilityLabel={title ? `${removeFavoriteLabel}: ${title}` : removeFavoriteLabel}
                                    {...Platform.select({ web: { cursor: 'pointer' } })}
                                >
                                    <View style={styles.removeButtonShape}>
                                        <Feather name="trash-2" size={16} color={colors.textOnPrimary} />
                                    </View>
                                </Pressable>
                            </View>
                            );
                        })}
                    </View>
                    {filteredData.length === 0 ? noMatches : null}
                    <ContributionBanner variant="favorites" />
                </ScrollView>
            ) : (
                <FlashList
                    data={filteredData}
                    ListEmptyComponent={noMatches}
                    keyExtractor={(item: any) => `${item.type || 'travel'}-${item.id}`}
                    numColumns={numColumns}
                    key={numColumns}
                    {...({ estimatedItemSize: 280 } as any)}
                    contentContainerStyle={styles.listContent}
                    drawDistance={500}
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    renderItem={({ item, index }: { item: any; index: number }) => {
                        const title = cleanTravelTitle(item.title, item.country ?? item.countryName);
                        const columnIndex = numColumns > 0 ? index % numColumns : 0;
                        const isFirstColumn = numColumns <= 1 || columnIndex === 0;
                        const isLastColumn = numColumns <= 1 || columnIndex === numColumns - 1;
                        const paddingLeft = numColumns > 1 ? (isFirstColumn ? 0 : gapSize / 2) : 0;
                        const paddingRight = numColumns > 1 ? (isLastColumn ? 0 : gapSize / 2) : 0;

                        return (
                        <View style={[styles.gridItem, { flex: 1, paddingLeft, paddingRight, paddingBottom: gapSize }]}>
                            <TabTravelCard
                                item={{
                                    id: item.id,
                                    title,
                                    imageUrl: item.imageUrl,
                                    city: item.city ?? null,
                                    country: item.country ?? item.countryName ?? null,
                                }}
                                badge={{
                                    icon: 'heart',
                                    backgroundColor: colors.danger,
                                    iconColor: colors.textOnDark,
                                }}
                                onPress={() => handleOpen(item.url)}
                                webHref={item.url || undefined}
                                layout="grid"
                                style={styles.card}
                            />

                            <FavoriteCollectionMembership key={`${localCollections.key ?? 'guest'}:${item.type}:${item.id}`} model={localCollections} item={item} title={title} />
                            <Pressable
                                style={[styles.removeButton, globalFocusStyles.focusable]}
                                onPress={() => void toggleFavorite({ id: item.id, type: item.type, title: item.title, url: item.url, imageUrl: item.imageUrl, country: item.country, city: item.city, source: 'favorites_screen' })}
                                accessibilityRole="button"
                                accessibilityLabel={title ? `${removeFavoriteLabel}: ${title}` : removeFavoriteLabel}
                                {...Platform.select({ web: { cursor: 'pointer' } })}
                            >
                                <View style={styles.removeButtonShape}>
                                    <Feather name="trash-2" size={16} color={colors.textOnPrimary} />
                                </View>
                            </Pressable>
                        </View>
                        );
                    }}
                    ListFooterComponent={<ContributionBanner variant="favorites" />}
                />
            )}
        </SafeAreaView>
    );
}

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); значения — общая таблица
// utils/seoRoutes/staticRoutes.js, та же, что у SSG-генератора.
export function generateMetadata() {
  return staticRouteMetadata('/favorites');
}
