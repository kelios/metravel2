import { useMemo, memo, useCallback, useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Platform } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useFavorites } from '@/context/FavoritesContext';
import { fetchTravelsOfMonth } from '@/api/map';
import { useQuery } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import TabTravelCard from '@/components/listTravel/TabTravelCard';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useVisibleCardCount } from '@/hooks/useVisibleCardCount';
import { queryConfigs } from '@/utils/reactQueryConfig';
import { queryKeys } from '@/api/queryKeys';
import { resolveTravelUrl } from '@/utils/subscriptionsHelpers';
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'


const COLLAPSED_KEY = 'weekly_highlights_collapsed';
const PREVIEW_CARD_WIDTH = 208;
const PREVIEW_CARD_GAP = 12;
const IS_WEB = Platform.OS === 'web';

interface WeeklyHighlightsProps {
    forceVisible?: boolean;
    onVisibilityChange?: (visible: boolean) => void;
    showHeader?: boolean;
    enabled?: boolean;
    showStatus?: boolean;
    countryId?: number;
}

function WeeklyHighlights({ forceVisible, onVisibilityChange, showHeader = true, enabled = true, showStatus = false, countryId }: WeeklyHighlightsProps) {
    const router = useRouter();
    const { t } = useTranslation();
    const { viewHistory } = useFavorites();
    const colors = useThemedColors();
    const { isMobile } = useResponsive();
    const isMobileWeb = Platform.OS === 'web' && isMobile;

    const [isCollapsed, setIsCollapsed] = useState(false);
    const [isInitialized, setIsInitialized] = useState(false);

    // Проверяем состояние сворачивания при монтировании
    useEffect(() => {
        let isMounted = true;

        const checkCollapsed = async () => {
            try {
                if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') {
                    const collapsed = sessionStorage.getItem(COLLAPSED_KEY) === 'true';
                    if (isMounted) {
                        setIsCollapsed(collapsed);
                    }
                } else if (typeof AsyncStorage?.getItem === 'function') {
                    const collapsed = (await AsyncStorage.getItem(COLLAPSED_KEY)) === 'true';
                    if (isMounted) {
                        setIsCollapsed(collapsed);
                    }
                }
            } catch (error) {
                // ✅ BUG-001: Логируем только в dev режиме
                if (__DEV__) {
                    console.warn('[WeeklyHighlights] Failed to read collapsed state', error);
                }
            }
        };

        checkCollapsed();
        setIsInitialized(true);

        return () => {
            isMounted = false;
        };
    }, []);

    const handleExpand = useCallback(() => {
        setIsCollapsed(false);
        if (Platform.OS === 'web') {
            sessionStorage.removeItem(COLLAPSED_KEY);
        } else {
            AsyncStorage.removeItem(COLLAPSED_KEY);
        }
        // Уведомляем родителя о разворачивании
        if (onVisibilityChange) {
            onVisibilityChange(true);
        }
    }, [onVisibilityChange]);

    // Получаем популярные путешествия месяца
    const { data: popularTravels, isPending, isError } = useQuery({
        queryKey: queryKeys.travelsOfMonth(countryId),
        queryFn: ({ signal }) => fetchTravelsOfMonth({
            signal,
            throwOnError: true,
            ...(countryId === undefined ? {} : { countryId }),
        }),
        ...queryConfigs.static,
        enabled,
    });

    const popularValues = useMemo<any[]>(() => {
        if (!popularTravels || typeof popularTravels !== 'object') return [];
        return Object.values(popularTravels) as any[];
    }, [popularTravels]);

    // Фильтруем те, которые пользователь еще не видел
    const highlights = useMemo(() => {
        if (popularValues.length === 0) return [];

        const viewedIds = new Set(viewHistory.map(h => `${h.type}-${h.id}`));

        return popularValues
            .filter((t: any) => {
                const key = `travel-${t.id}`;
                return !viewedIds.has(key);
            })
            .slice(0, 5)
            .map((t: any) => ({
                id: t.id,
                title: t.name,
                imageUrl: t.travel_image_thumb_url,
                url: resolveTravelUrl({ id: Number(t.id) || 0, slug: t.slug, url: t.url } as any),
                country: t.countryName,
                views: Number(t.countUnicIpView ?? t.count_unic_ip_view ?? 0) || 0,
            }));
    }, [popularValues, viewHistory]);
    const preview = useVisibleCardCount({
        itemCount: highlights.length,
        itemWidth: PREVIEW_CARD_WIDTH,
        gap: PREVIEW_CARD_GAP,
        max: 5,
    });

    // ВАЖНО: все хуки должны быть вызваны до условных возвратов
    const handleItemPress = useCallback((url: string) => {
        // #1185: у карточки без пригодного slug/id адреса нет — переход по
        // пустой строке уводил в никуда вместо статьи.
        if (!url) return;
        router.push(url as any);
    }, [router]);

    // Условный возврат после всех хуков
    if (highlights.length === 0) {
        if (!(showStatus || countryId !== undefined) || !enabled || forceVisible === false) return null;
        const statusKey = isPending
            ? 'travel:components.travel.WeeklyHighlights.collectionLoading'
            : isError
                ? 'travel:components.travel.WeeklyHighlights.collectionUnavailable'
                : 'travel:components.travel.WeeklyHighlights.collectionEmpty';
        return (
            <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.textMuted }]}>
                {t(statusKey)}
            </Text>
        );
    }
    
    // Если forceVisible установлен, используем его напрямую
    if (forceVisible !== undefined) {
        if (forceVisible === false) {
            return null;
        }
        // forceVisible === true - показываем компонент
    } else {
        // Если forceVisible не установлен, используем локальное состояние isCollapsed
        if (isInitialized && isCollapsed) {
            return (
                <View style={[styles.collapsedContainer, { backgroundColor: colors.backgroundSecondary, borderColor: colors.borderLight }]}>
                    <Pressable
                        onPress={handleExpand}
                        style={styles.expandButton}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('travel:components.travel.WeeklyHighlights.razvernut_podborku_mesyatsa_4d3336ca')}
                    >
                        <Feather name="chevron-down" size={20} color={colors.primaryDark} />
                        <Text style={[styles.expandButtonText, { color: colors.primaryText }]}>{i18nT('travel:components.travel.WeeklyHighlights.podborka_mesyatsa_4061496b')}</Text>
                    </Pressable>
                </View>
            );
        }
    }

    return (
        <View style={styles.container} testID="weekly-highlights-section">
            {showHeader && (
                <>
                    <View style={styles.header}>
                        <View style={[styles.iconContainer, { backgroundColor: colors.primaryLight }]}>
                            <Feather name="star" size={20} color={colors.primaryDark} />
                        </View>
                        <View style={styles.titleContainer}>
                            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                                {i18nT('travel:components.travel.WeeklyHighlights.podborka_mesyatsa_4061496b')}</Text>
                        </View>
                    </View>
                    <Text style={[styles.subtitle, { color: colors.textMuted }]}>{i18nT('travel:components.travel.WeeklyHighlights.samye_populyarnye_marshruty_etogo_mesyatsa_c2e48432')}</Text>
                </>
            )}
            {isMobileWeb ? (
                <View style={styles.mobileWebStack} testID="weekly-highlights-stack">
                    {highlights.slice(0, 2).map((item) => (
                        <View key={item.id} style={styles.mobileWebStackItem}>
                            <TabTravelCard
                                item={{
                                    id: item.id,
                                    title: item.title,
                                    imageUrl: item.imageUrl,
                                    city: null,
                                    country: item.country ?? null,
                                    views: item.views,
                                }}
                                onPress={() => handleItemPress(item.url)}
                                webHref={item.url || undefined}
                                layout="grid"
                            />
                        </View>
                    ))}
                </View>
            ) : isMobile ? (
                <View style={styles.mobileGrid} testID="weekly-highlights-grid">
                    {highlights.slice(0, 4).map((item) => (
                        <View key={item.id} style={styles.mobileGridItem}>
                            <TabTravelCard
                                item={{
                                    id: item.id,
                                    title: item.title,
                                    imageUrl: item.imageUrl,
                                    city: null,
                                    country: item.country ?? null,
                                    views: item.views,
                                }}
                                onPress={() => handleItemPress(item.url)}
                                webHref={item.url || undefined}
                                layout="grid"
                            />
                        </View>
                    ))}
                </View>
            ) : IS_WEB ? (
                <View
                    testID="weekly-highlights-rail"
                    style={styles.previewRow}
                    onLayout={preview.onLayout}
                >
                    {highlights.slice(0, preview.visibleCount).map((item) => (
                        <TabTravelCard
                            key={item.id}
                            item={{
                                id: item.id,
                                title: item.title,
                                imageUrl: item.imageUrl,
                                city: null,
                                country: item.country ?? null,
                                views: item.views,
                            }}
                            onPress={() => handleItemPress(item.url)}
                            webHref={item.url || undefined}
                        />
                    ))}
                </View>
            ) : (
                <ScrollView
                    testID="weekly-highlights-rail"
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.scrollContent}
                    removeClippedSubviews={Platform.OS !== "web"}
                    decelerationRate="fast"
                    scrollEnabled={true}
                    nestedScrollEnabled={true}
                >
                    {highlights.map((item) => (
                        <TabTravelCard
                            key={item.id}
                            item={{
                                id: item.id,
                                title: item.title,
                                imageUrl: item.imageUrl,
                                city: null,
                                country: item.country ?? null,
                                views: item.views,
                            }}
                            onPress={() => handleItemPress(item.url)}
                            webHref={item.url || undefined}
                        />
                    ))}
                </ScrollView>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        marginVertical: 8, // ✅ МИНИМАЛИСТИЧНЫЙ ДИЗАЙН: Меньше отступов
        paddingHorizontal: 0,
        paddingVertical: 8, // ✅ МИНИМАЛИСТИЧНЫЙ ДИЗАЙН: Меньше padding
        backgroundColor: 'transparent', // ✅ МИНИМАЛИСТИЧНЫЙ ДИЗАЙН: Прозрачный фон
        borderRadius: 12, // ✅ МИНИМАЛИСТИЧНЫЙ ДИЗАЙН: Меньше радиус
        borderWidth: 0, // ✅ МИНИМАЛИСТИЧНЫЙ ДИЗАЙН: Без границы
        borderColor: 'transparent',
        shadowColor: 'transparent',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0,
        shadowRadius: 0,
        elevation: 0,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        marginBottom: 2,
    },
    iconContainer: {
        width: 28,
        height: 28,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 2,
        elevation: 1,
    },
    titleContainer: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        marginLeft: 8,
        gap: 8,
    },
    title: {
        flexShrink: 1,
        minWidth: 0,
        fontSize: 15, // ✅ МИНИМАЛИСТИЧНЫЙ ДИЗАЙН: Меньше размер
        fontWeight: '600', // ✅ МИНИМАЛИСТИЧНЫЙ ДИЗАЙН: Меньше жирность
        letterSpacing: -0.1,
    },
    subtitle: {
        fontSize: 13,
        paddingHorizontal: 12,
        marginLeft: 0,
        marginBottom: 12,
    },
    subtitleCompact: {
        marginTop: 4,
        marginBottom: 8,
    },
    collapseButton: {
        padding: 4,
        marginLeft: 8,
        ...Platform.select({
            web: {
                cursor: 'pointer',
            },
        }),
    },
    collapsedContainer: {
        marginVertical: 8,
        marginHorizontal: 4,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
    },
    expandButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 4,
        ...Platform.select({
            web: {
                cursor: 'pointer',
            },
        }),
    },
    expandButtonText: {
        fontSize: 14,
        fontWeight: '600',
        marginLeft: 6,
    },
    scrollContent: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        gap: 12,
    },
    previewRow: {
        flexDirection: 'row',
        alignItems: 'stretch',
        paddingHorizontal: 12,
        paddingVertical: 6,
        gap: PREVIEW_CARD_GAP,
        overflow: 'hidden',
    },
    mobileGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'stretch',
        justifyContent: 'space-between',
        rowGap: 12,
        columnGap: 12,
        paddingHorizontal: 12,
        paddingVertical: 6,
    },
    mobileGridItem: {
        width: '48%',
        minWidth: 0,
    },
    mobileWebStack: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        gap: 12,
    },
    mobileWebStackItem: {
        width: '100%',
        minWidth: 0,
    },
});

export default memo(WeeklyHighlights);
