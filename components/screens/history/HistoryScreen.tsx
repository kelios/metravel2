import { useCallback, useMemo, useState, useEffect } from 'react';
import { View, StyleSheet, Platform, ScrollView, Text } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/context/AuthContext';
import { useFavorites } from '@/context/FavoritesContext';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import EmptyState from '@/components/ui/EmptyState';
import TabTravelCard from '@/components/listTravel/TabTravelCard';
import { confirmAction } from '@/utils/confirmAction';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useResponsive } from '@/hooks/useResponsive';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { buildLoginHref } from '@/utils/authNavigation';
import { webTouchScrollStyle } from '@/utils';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { buildCanonicalUrl } from '@/utils/seo';
import { useIsFocused } from 'expo-router';
import { cleanTravelTitle } from '@/utils/cleanTravelTitle';
import { formatRelativeTime } from '@/utils/relativeTime';
import ProfileCollectionHeader from '@/components/profile/ProfileCollectionHeader';
import { useIsScreenHeaderMobile, useScreenHeader } from '@/components/layout/ScreenHeaderContext';
import { goBackOrReplace } from '@/utils/backNavigation';
import ContributionBanner from '@/components/common/ContributionBanner';
import { normalizeServerHistory, refreshViewHistory, type ViewHistoryItem } from '@/hooks/useViewHistory';
import HistoryFilters, { EMPTY_HISTORY_FILTER } from './HistoryFilters';
import { useFilteredViewHistory } from '@/hooks/useFilteredViewHistory';
import { type HistoryFilter } from '@/api/viewHistoryPage';
import { getAuthSessionGeneration } from '@/stores/authStore';
import { getSessionWriteMark } from '@/utils/authTokenStore';
import { translatePlural, translate as i18nT } from '@/i18n'
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'


export default function HistoryScreen() {
    const router = useRouter();
    const isFocused = useIsFocused();
    const { width, height } = useResponsive();
    const compactSummary = width > 0 && width < 768 && height > 0 && height <= 720;
    const { isAuthenticated, authReady, userId } = useAuth();
    const { viewHistory, clearHistory, ensureServerData } = useFavorites();
    const colors = useThemedColors();
    const [isInitialSyncing, setIsInitialSyncing] = useState(false);

    const [refreshing, setRefreshing] = useState(false);
    const filterOwner = authReady && isAuthenticated && userId ? `${userId}:${getAuthSessionGeneration()}:${getSessionWriteMark()}` : '';
    const [filters, setFilters] = useState<{ owner: string; draft: HistoryFilter; applied: HistoryFilter | null; page: number; revision: number }>(
        { owner: '', draft: EMPTY_HISTORY_FILTER, applied: null, page: 1, revision: 0 });
    // Disclosure belongs to the owner/session rather than the filter subtree:
    // native switching between FlashList and filtered ScrollView remounts it.
    const [filterExpansion, setFilterExpansion] = useState({ owner: '', expanded: false });
    const [summaryOwner, setSummaryOwner] = useState<string | null>(null);
    const summaryExpanded = summaryOwner === filterOwner;
    const filtersExpanded = filterExpansion.owner === filterOwner && filterExpansion.expanded;
    const scopedFilters = filters.owner === filterOwner ? filters : { owner: filterOwner, draft: EMPTY_HISTORY_FILTER, applied: null, page: 1, revision: 0 };
    const filterResult = useFilteredViewHistory(filterOwner && isFocused ? String(userId) : null, scopedFilters.applied, scopedFilters.page, scopedFilters.revision);
    const filteredRows = useMemo(() => normalizeServerHistory(filterResult.data?.rows), [filterResult.data]);
    const resetFilters = () => setFilters({ owner: filterOwner, draft: EMPTY_HISTORY_FILTER, applied: null, page: 1, revision: scopedFilters.revision + 1 });
    const renderFilters = () => <HistoryFilters key={filterOwner} draft={scopedFilters.draft} applied={scopedFilters.applied} compact={width > 0 && width < 768}
        expanded={filtersExpanded} onToggle={() => setFilterExpansion({ owner: filterOwner, expanded: !filtersExpanded })}
        onDraft={draft => setFilters({ ...scopedFilters, draft })}
        onApply={applied => setFilters({ ...scopedFilters, applied, page: 1, revision: scopedFilters.revision + 1 })}
        onReset={resetFilters} />;
    const data = useMemo<ViewHistoryItem[]>(() => (Array.isArray(viewHistory) ? viewHistory : []), [viewHistory]);
    const latestHistoryItem = data[0] ?? null;
    const latestHistoryTitle = latestHistoryItem
        ? cleanTravelTitle(latestHistoryItem.title, latestHistoryItem.country ?? latestHistoryItem.city)
        : null;

    const onRefresh = useCallback(async () => {
        if (refreshing) return;

        setRefreshing(true);
        try {
            // Гостю обновлять нечего: список живёт в RQ-кэше + persist (#994).
            if (isAuthenticated && userId) {
                await refreshViewHistory(userId);
            }
        } catch {
            // React Query сохраняет предыдущий кэш; экран остаётся рабочим офлайн.
        } finally {
            setRefreshing(false);
        }
    }, [isAuthenticated, refreshing, userId]);

    const handleBackToProfile = useCallback(() => {
        goBackOrReplace(router, '/profile');
    }, [router]);

    const styles = useMemo(() => StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: colors.background,
        },
        gridContent: {
            paddingHorizontal: 16,
            paddingBottom: 24,
            paddingTop: 12,
        },
        webGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'stretch',
        },
        gridItem: {
            flexGrow: 0,
            flexShrink: 0,
            width: '100%',
            paddingTop: 14,
        },
        card: {
            marginRight: 0,
            width: '100%',
        },
        cardCaptionRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingTop: 8,
            paddingHorizontal: 2,
        },
        cardCaptionText: {
            color: colors.textMuted,
            fontSize: DESIGN_TOKENS.typography.scale.bodySmall.fontSize,
            lineHeight: DESIGN_TOKENS.typography.scale.bodySmall.lineHeight,
            fontWeight: DESIGN_TOKENS.typography.scale.bodySmall.fontWeight as any,
        },
        summaryWrap: {
            width: '100%',
            paddingBottom: 18,
        },
        summaryCard: {
            borderRadius: DESIGN_TOKENS.radii.lg,
            borderWidth: 1,
            borderColor: colors.borderLight,
            backgroundColor: colors.surface,
            padding: DESIGN_TOKENS.spacing.lg,
            gap: DESIGN_TOKENS.spacing.md,
            ...(Platform.OS === 'web'
                ? ({ boxShadow: colors.boxShadows.card } as any)
                : Platform.OS === 'ios'
                  ? colors.shadows.light
                  : { elevation: 2 }),
        },
        compactSummaryCard: {
            padding: DESIGN_TOKENS.spacing.xs,
            gap: DESIGN_TOKENS.spacing.xs,
        },
        summaryHeader: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: DESIGN_TOKENS.spacing.md,
        },
        summaryIcon: {
            width: 44,
            height: 44,
            borderRadius: DESIGN_TOKENS.radii.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primarySoft,
        },
        summaryCopy: {
            flex: 1,
            gap: 4,
        },
        summaryEyebrow: {
            color: colors.textMuted,
            fontSize: DESIGN_TOKENS.typography.scale.label.fontSize,
            lineHeight: DESIGN_TOKENS.typography.scale.label.lineHeight,
            fontWeight: DESIGN_TOKENS.typography.scale.label.fontWeight as any,
            letterSpacing: DESIGN_TOKENS.typography.scale.label.letterSpacing,
            textTransform: 'uppercase',
        },
        summaryTitle: {
            color: colors.text,
            fontSize: DESIGN_TOKENS.typography.scale.h2.fontSize,
            lineHeight: DESIGN_TOKENS.typography.scale.h2.lineHeight,
            fontWeight: DESIGN_TOKENS.typography.scale.h2.fontWeight as any,
        },
        summaryDescription: {
            color: colors.textMuted,
            fontSize: DESIGN_TOKENS.typography.scale.body.fontSize,
            lineHeight: DESIGN_TOKENS.typography.scale.body.lineHeight,
            fontWeight: DESIGN_TOKENS.typography.scale.body.fontWeight as any,
        },
        summaryMetaRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: DESIGN_TOKENS.spacing.sm,
        },
        summaryMetaPill: {
            maxWidth: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            minHeight: DESIGN_TOKENS.touchTarget.minHeight,
            paddingHorizontal: DESIGN_TOKENS.spacing.md,
            paddingVertical: DESIGN_TOKENS.spacing.xs,
            borderRadius: DESIGN_TOKENS.radii.pill,
            borderWidth: 1,
            borderColor: colors.borderLight,
            backgroundColor: colors.backgroundSecondary,
        },
        summaryMetaText: {
            flexShrink: 1,
            color: colors.text,
            fontSize: DESIGN_TOKENS.typography.scale.bodySmall.fontSize,
            lineHeight: DESIGN_TOKENS.typography.scale.bodySmall.lineHeight,
            fontWeight: DESIGN_TOKENS.typography.scale.bodyStrong.fontWeight as any,
        },
    }), [colors]);

    useEffect(() => {
        if (!authReady || !isAuthenticated || data.length > 0 || typeof ensureServerData !== 'function') {
            setIsInitialSyncing(false);
            return undefined;
        }

        let isActive = true;
        setIsInitialSyncing(true);

        ensureServerData('history')
            .catch(() => {
                // no-op: empty state is still a valid fallback for this page
            })
            .finally(() => {
                if (isActive) {
                    setIsInitialSyncing(false);
                }
            });

        return () => {
            isActive = false;
        };
    }, [authReady, data.length, ensureServerData, isAuthenticated]);

    const horizontalPadding = 16;
    const columnGap = 14;
    const minCardWidth = 320;
    const availableWidth = Math.max(0, (width || 0) - horizontalPadding * 2);
    const computedColumns = Math.max(1, Math.floor((availableWidth + columnGap) / (minCardWidth + columnGap)));
    const numColumns = Math.min(computedColumns, 3);

    // #1438: нормализатор отдаёт пустую строку, когда пригодного адреса нет
    // («ссылки нет»). Без гарда `router.push('')` уводил бы на индекс-роут.
    const handleOpen = useCallback(
        (url: string) => {
            if (!url) return;
            router.push(url as any);
        },
        [router]
    );

    const renderCard = useCallback(
        (item: ViewHistoryItem, index: number) => {
            const isWeb = Platform.OS === 'web';
            const columnIndex = numColumns > 0 ? index % numColumns : 0;
            const isFirstColumn = numColumns <= 1 || columnIndex === 0;
            const isLastColumn = numColumns <= 1 || columnIndex === numColumns - 1;
            const paddingLeft = numColumns > 1 ? (isFirstColumn ? 0 : columnGap / 2) : 0;
            const paddingRight = numColumns > 1 ? (isLastColumn ? 0 : columnGap / 2) : 0;
            const viewedLabel = !isAuthenticated || item.type === 'article' || item.viewedAtSource
                ? formatRelativeTime(item.viewedAt) : '';

            // Web: explicit per-column width inside a flex-wrap container.
            // Native: FlashList already lays out columns, so fill the cell.
            const columnStyle =
                numColumns > 1
                    ? isWeb
                        ? { width: `${100 / numColumns}%` as const, paddingLeft, paddingRight }
                        : { paddingLeft, paddingRight }
                    : null;

            return (
                <View
                    key={`history-${item.type || 'travel'}-${item.id}-${item.viewedAt || ''}`}
                    style={[styles.gridItem, columnStyle]}
                >
                    <TabTravelCard
                        item={{
                            id: item.id,
                            title: cleanTravelTitle(item.title, item.country),
                            imageUrl: item.imageUrl,
                            city: item.city ?? null,
                            country: item.country ?? null,
                        }}
                        badge={{
                            icon: 'clock',
                            backgroundColor: colors.overlay,
                            iconColor: colors.textOnDark,
                        }}
                        onPress={() => handleOpen(item.url)}
                        webHref={item.url || undefined}
                        layout="grid"
                        style={styles.card}
                    />
                    {viewedLabel ? (
                        <View style={styles.cardCaptionRow}>
                            <Feather name="eye" size={14} color={colors.textMuted} />
                            <Text style={styles.cardCaptionText} numberOfLines={1}>
                                {i18nT('shared:app.tabs.history.prosmotreno_708c9fc4', { value1: viewedLabel })}</Text>
                        </View>
                    ) : null}
                </View>
            );
        },
        [colors.overlay, colors.textMuted, colors.textOnDark, columnGap, handleOpen, isAuthenticated, numColumns, styles]
    );

    const handleClear = useCallback(async () => {
        if (!clearHistory) return;

        const confirmed = await confirmAction({
            title: i18nT('shared:app.tabs.history.ochistit_istoriyu_b56d803a'),
            message: i18nT('shared:app.tabs.history.ochistit_istoriyu_prosmotrov_f8fc9029'),
            confirmText: i18nT('shared:app.tabs.history.ochistit_60c1f61d'),
            cancelText: i18nT('common:action.cancel'),
        });
        if (!confirmed) return;

        await clearHistory();
        setFilters(previous => previous.owner === filterOwner ? ({ ...previous, applied: null, draft: EMPTY_HISTORY_FILTER, page: 1, revision: previous.revision + 1 }) : previous);
    }, [clearHistory, filterOwner]);

    const isHeaderMobile = useIsScreenHeaderMobile();
    const canClear = typeof clearHistory === 'function' && data.length > 0;
    const clearLabel = i18nT('shared:app.tabs.history.ochistit_istoriyu_prosmotrov_9a61aea8');

    // #2099: на телефоне заголовок, «←» и «Очистить» живут в строке HeaderContextBar
    // («⋯»); ProfileCollectionHeader там молчит, на desktop рисует прежнюю шапку.
    useScreenHeader({
        title: i18nT('shared:app.tabs.history.vy_smotreli_e2be38ed'),
        overflow: canClear
            ? [{ key: 'clear', label: clearLabel, icon: 'trash-2', onPress: handleClear, accessibilityLabel: clearLabel, destructive: true }]
            : undefined,
    });

    const renderHeader = useCallback(
        (showClear: boolean) => (
            <ProfileCollectionHeader
                title={i18nT('shared:app.tabs.history.vy_smotreli_e2be38ed')}
                dense
                onBackPress={handleBackToProfile}
                showClearButton={showClear}
                onClearPress={handleClear}
                clearAccessibilityLabel={clearLabel}
                compactClear
            />
        ),
        [handleBackToProfile, handleClear, clearLabel]
    );

    const renderHistorySummary = () => {
        const title = i18nT('shared:app.tabs.history.bystryy_vozvrat_k_tomu_chto_uzhe_smotrel_8d05fc78');
        const description = i18nT('shared:app.tabs.history.posle_svorachivaniya_ili_perezapuska_prilozh_d129bc74');
        const metrics = !compactSummary || summaryExpanded ? (
            <View style={styles.summaryMetaRow}>
                <View style={styles.summaryMetaPill}>
                    <Feather name="layers" size={16} color={colors.primaryDark} />
                    <Text style={styles.summaryMetaText}>
                        {translatePlural('shared:app.tabs.history.v_istorii_6c948436', data.length)}</Text>
                </View>

                {latestHistoryTitle ? (
                    <View style={styles.summaryMetaPill}>
                        <Feather name="arrow-up-right" size={16} color={colors.primaryDark} />
                        <Text style={styles.summaryMetaText} numberOfLines={1}>
                            {i18nT('shared:app.tabs.history.poslednee_bc246b4e', { value1: latestHistoryTitle })}</Text>
                    </View>
                ) : null}
            </View>
        ) : null;
        return (
            <View style={styles.summaryWrap}>
                <View style={[styles.summaryCard, compactSummary && styles.compactSummaryCard]}>
                    {compactSummary ? (
                        <Button label={title} size="sm" variant="ghost" expanded={summaryExpanded}
                            trailingIcon={<Feather name={summaryExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />}
                            onPress={() => setSummaryOwner(summaryExpanded ? null : filterOwner)}
                        />
                    ) : (
                        <View style={styles.summaryHeader}>
                            <View style={styles.summaryIcon}>
                                <Feather name="clock" size={20} color={colors.primaryDark} />
                            </View>

                            <View style={styles.summaryCopy}>
                                {isHeaderMobile ? null : (
                                    <Text style={styles.summaryEyebrow} {...SCREEN_HEADER_DESKTOP_PROPS}>{i18nT('shared:app.tabs.history.vy_smotreli_e2be38ed')}</Text>
                                )}
                                <Text style={styles.summaryTitle}>{title}</Text>
                                <Text style={styles.summaryDescription}>
                                    {description}</Text>
                            </View>
                        </View>
                    )}
                    {!compactSummary && metrics}
                    <ButtonGroup>
                        <Button
                            label={i18nT('shared:app.tabs.history.sluchaynyy_marshrut_5309a92b')}
                            onPress={() => router.push('/roulette')}
                            variant="outline"
                        />
                        <Button
                            label={latestHistoryItem ? i18nT('shared:app.tabs.history.prodolzhit_s_poslednego_22c6c480') : i18nT('shared:app.tabs.history.prodolzhit_poisk_9044fea2')}
                            onPress={() =>
                                latestHistoryItem?.url
                                    ? router.push(latestHistoryItem.url as any)
                                    : router.push('/search')
                            }
                            variant={compactSummary ? 'primary' : 'secondary'}
                        />
                    </ButtonGroup>
                    {compactSummary && summaryExpanded && (
                        <>
                            <Text style={styles.summaryDescription}>{description}</Text>
                            {metrics}
                        </>
                    )}
                </View>
            </View>
        );
    };

    const isLoading = !authReady || (isInitialSyncing && data.length === 0);

    if (!authReady) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {renderHeader(false)}
                <View style={styles.gridContent}>
                    {authReady && isAuthenticated ? renderFilters() : null}
                    {Array.from({ length: numColumns > 1 ? numColumns * 2 : 3 }).map((_, index) => (
                        <View key={index} style={styles.gridItem}>
                            <SkeletonLoader width="100%" height={280} borderRadius={12} style={styles.card} />
                        </View>
                    ))}
                </View>
            </SafeAreaView>
        );
    }

    if (!isAuthenticated) {
        const syncPrompt = (
            <EmptyState
                density={data.length ? 'compact' : 'full'}
                icon="clock"
                title={i18nT('sharedStatic:history.syncTitle')}
                description={i18nT('sharedStatic:history.syncDescription')}
                action={{
                    label: i18nT('shared:app.tabs.history.voyti_a42df773'),
                    onPress: () => router.push(buildLoginHref({ redirect: '/history', intent: 'history' }) as any),
                }}
            />
        );
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {renderHeader(canClear)}
                {data.length > 0 ? (
                    <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.gridContent}>
                        <Text style={styles.summaryTitle}>
                            {i18nT('sharedStatic:history.recentOnThisDevice')}
                        </Text>
                        <View style={Platform.OS === 'web' ? styles.webGrid : undefined}>
                            {data.map(renderCard)}
                        </View>
                        {syncPrompt}
                    </ScrollView>
                ) : syncPrompt}
            </SafeAreaView>
        );
    }

    if (scopedFilters.applied) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {isFocused && <InstantSEO headKey="history" title={i18nT('shared:app.tabs.history.vy_smotreli_metravel_b6568942')}
                    description={i18nT('shared:app.tabs.history.istoriya_prosmotrennyh_puteshestviy_af016f88')}
                    canonical={buildCanonicalUrl('/history')} robots="noindex, nofollow" />}
                {renderHeader(canClear)}
                <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.gridContent}>
                    {renderFilters()}
                    {filterResult.loading ? <Text style={styles.summaryDescription} accessibilityLiveRegion="polite">{i18nT('sharedStatic:history.filter.loading')}</Text>
                        : filterResult.error ? <EmptyState density="compact" icon="clock" title={i18nT('sharedStatic:history.filter.error')}
                            action={{ label: i18nT('sharedStatic:history.filter.retry'), onPress: () => setFilters({ ...scopedFilters, revision: scopedFilters.revision + 1 }) }}
                            secondaryAction={scopedFilters.page > 1 ? { label: i18nT('sharedStatic:history.filter.previous'),
                                onPress: () => setFilters({ ...scopedFilters, page: scopedFilters.page - 1 }) } : undefined} />
                        : filterResult.data ? <>
                            <Text style={styles.summaryDescription} accessibilityLiveRegion="polite">{i18nT('sharedStatic:history.filter.count', { count: filterResult.data.count })}</Text>
                            {filteredRows.length ? <View style={styles.webGrid} {...SCREEN_CONTENT_FIRST_PROPS}>{filteredRows.map(renderCard)}</View>
                                : <EmptyState density="compact" icon="search" title={i18nT('sharedStatic:history.filter.empty')} />}
                            {(scopedFilters.page > 1 || filterResult.data.hasNext) && <ButtonGroup>
                                <Button label={i18nT('sharedStatic:history.filter.previous')} variant="outline" disabled={scopedFilters.page <= 1}
                                    onPress={() => setFilters({ ...scopedFilters, page: scopedFilters.page - 1 })} />
                                <Button label={i18nT('sharedStatic:history.filter.next')} disabled={!filterResult.data.hasNext}
                                    onPress={() => setFilters({ ...scopedFilters, page: scopedFilters.page + 1 })} />
                            </ButtonGroup>}
                        </> : null}
                </ScrollView>
            </SafeAreaView>
        );
    }

    if (isLoading) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {renderHeader(false)}
                <View style={styles.gridContent}>
                    {authReady && isAuthenticated ? renderFilters() : null}
                    {Array.from({ length: numColumns > 1 ? numColumns * 2 : 3 }).map((_, index) => (
                        <View key={index} style={styles.gridItem}>
                            <SkeletonLoader width="100%" height={280} borderRadius={12} style={styles.card} />
                        </View>
                    ))}
                </View>
            </SafeAreaView>
        );
    }

    if (data.length === 0) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                {renderHeader(false)}
                <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.gridContent}>
                    {renderFilters()}
                    <View {...SCREEN_CONTENT_FIRST_PROPS}>
                    <EmptyState
                        density="compact"
                        icon="clock"
                        title={i18nT('shared:app.tabs.history.ty_esche_ne_otkryval_marshruty_e7f97c1c')}
                        description={i18nT('shared:app.tabs.history.otkroy_lyuboy_marshrut_on_avtomaticheski_soh_b6b47c2a')}
                        variant="empty"
                        action={{
                            label: i18nT('shared:app.tabs.history.nachat_issledovat_e4fa48dc'),
                            onPress: () => router.push('/search'),
                        }}
                        secondaryAction={{
                            label: i18nT('shared:app.tabs.history.sluchaynyy_marshrut_5309a92b'),
                            onPress: () => router.push('/roulette'),
                        }}
                    />
                    </View>
                </ScrollView>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
            {isFocused && (
                <InstantSEO
                    headKey="history"
                    title={i18nT('shared:app.tabs.history.vy_smotreli_metravel_b6568942')}
                    description={i18nT('shared:app.tabs.history.istoriya_prosmotrennyh_puteshestviy_af016f88')}
                    canonical={buildCanonicalUrl('/history')}
                    robots="noindex, nofollow"
                />
            )}
            {renderHeader(typeof clearHistory === 'function' && data.length > 0)}

            {Platform.OS === 'web' ? (
                <ScrollView
                    style={webTouchScrollStyle}
                    contentContainerStyle={styles.gridContent}
                >
                    {renderFilters()}
                    {renderHistorySummary()}
                    <View style={styles.webGrid} {...SCREEN_CONTENT_FIRST_PROPS}>
                        {data.map((item, index) => renderCard(item, index))}
                    </View>
                    <ContributionBanner variant="history" />
                </ScrollView>
            ) : (
                <FlashList<ViewHistoryItem>
                    data={data}
                    keyExtractor={(item: ViewHistoryItem) => `history-${item.type || 'travel'}-${item.id}-${item.viewedAt || ''}`}
                    numColumns={numColumns}
                    key={numColumns}
                    {...({ estimatedItemSize: 280 } as any)}
                    contentContainerStyle={styles.gridContent}
                    drawDistance={500}
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    ListHeaderComponent={<>{renderFilters()}{renderHistorySummary()}</>}
                    renderItem={({ item, index }: { item: ViewHistoryItem; index: number }) =>
                        renderCard(item, index)
                    }
                    ListFooterComponent={<ContributionBanner variant="history" />}
                />
            )}
        </SafeAreaView>
    );
}
