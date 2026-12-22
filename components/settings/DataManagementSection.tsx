import { View, Text, Pressable, Platform } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { globalFocusStyles } from '@/styles/globalFocus';
import type { useThemedColors } from '@/hooks/useTheme';
import type { createSettingsStyles } from '@/components/screens/settings/settings.styles';
import { translate as i18nT } from '@/i18n'
import { useIsFocused } from 'expo-router'
import { useEffect } from 'react'
import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFavoritesData } from '@/hooks/useFavoritesData'
import { useViewHistory } from '@/hooks/useViewHistory'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { fetchUserDataSummary } from '@/api/user'
import { queryKeys } from '@/api/queryKeys'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'

function useSettingsDataSummary(owner: string | null, active: boolean, kind: 'favorite-travels' | 'history') {
    const client = useQueryClient();
    const query = useQuery({
        queryKey: queryKeys.settingsDataSummary(owner, kind),
        queryFn: ({ signal }) => {
            const scope = captureSettingsOwnerScope(owner);
            if (!scope) throw new Error('Settings owner changed');
            return fetchUserDataSummary(scope.owner, kind, scope.beforeFetch, signal);
        },
        enabled: Boolean(owner) && active,
        staleTime: 0,
    });
    const { refetch } = query;
    useEffect(() => {
        if (!owner || !active) return;
        let mounted = true;
        const key = queryKeys.settingsDataSummary(owner, kind);
        const cache = client.getQueryCache();
        const recover = () => {
            if (mounted && captureSettingsOwnerScope(owner) && !cache.find({ queryKey: key, exact: true })) void refetch();
        };
        const keyHash = hashKey(key);
        const unsubscribe = cache.subscribe(event => {
            if (event.type === 'removed' && event.query.queryHash === keyHash) void Promise.resolve().then(recover);
        });
        recover();
        return () => { mounted = false; unsubscribe(); };
    }, [owner, active, kind, client, refetch]);
    return query;
}


type Colors = ReturnType<typeof useThemedColors>;
type Styles = ReturnType<typeof createSettingsStyles>;

interface DataManagementSectionProps {
    styles: Styles;
    colors: Colors;
    handleClearFavorites: () => void | Promise<void>;
    handleClearHistory: () => void | Promise<void>;
}

export default function DataManagementSection({
    styles,
    colors,
    handleClearFavorites,
    handleClearHistory,
}: DataManagementSectionProps) {
    const active = useIsFocused();
    const owner = useQueryOwner();
    const favorites = useSettingsDataSummary(owner, active, 'favorite-travels');
    const history = useSettingsDataSummary(owner, active, 'history');
    const localFavorites = useFavoritesData();
    const localHistory = useViewHistory();
    const countLabel = (query: typeof favorites, local: { type: string; id: string | number }[]) => {
        if (!owner || query.isError || query.isPaused) return i18nT('sharedStatic:profileTabs.countUnavailable');
        if (query.isFetching || !query.data) return i18nT('profile:components.settings.ProfileSection.zagruzka_fd7c25e7');
        const ids = new Set(query.data.ids.map(id => `travel:${id}`));
        // A local row absent on a complete server page may be a local-only
        // entry OR a server entry now hidden by an author block. Without
        // author/source metadata we cannot claim an exact combined count.
        if (!query.data.complete || local.some(item => !ids.has(`${item.type}:${String(item.id)}`))) {
            return i18nT('profile:components.settings.DataManagementSection.serverCount', { value1: query.data.count });
        }
        return i18nT('profile:components.settings.DataManagementSection.sht_345a19d5', { value1: query.data.count });
    };
    const clearAndRefresh = (clear: () => void | Promise<void>, query: typeof favorites) => async () => {
        const scope = captureSettingsOwnerScope(owner);
        if (!scope) return;
        await clear();
        if (scope.isCurrent()) void query.refetch();
    };
    return (
        <>
            <View style={styles.card}>
                <View style={styles.cardRow}>
                    <View style={styles.cardIcon}>
                        <Feather name="heart" size={18} color={colors.primaryDark} />
                    </View>
                    <View style={styles.cardText}>
                        <Text style={styles.cardTitle}>{i18nT('profile:components.settings.DataManagementSection.hochu_poehat_5f921b1c')}</Text>
                        <Text style={styles.cardMeta}>{countLabel(favorites, localFavorites.filter(item => item.type === 'article'))}</Text>
                    </View>
                </View>

                <Pressable
                    style={[styles.dangerButton, globalFocusStyles.focusable]}
                    onPress={clearAndRefresh(handleClearFavorites, favorites)}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('profile:components.settings.DataManagementSection.ochistit_hochu_poehat_cdf8d757')}
                    {...Platform.select({ web: { cursor: 'pointer' } })}
                >
                    <Feather name="trash-2" size={18} color={colors.danger} />
                    <Text style={styles.dangerButtonText}>{i18nT('profile:components.settings.DataManagementSection.ochistit_hochu_poehat_cdf8d757')}</Text>
                </Pressable>
            </View>

            <View style={styles.card}>
                <View style={styles.cardRow}>
                    <View style={styles.cardIcon}>
                        <Feather name="clock" size={18} color={colors.primaryDark} />
                    </View>
                    <View style={styles.cardText}>
                        <Text style={styles.cardTitle}>{i18nT('profile:components.settings.DataManagementSection.istoriya_prosmotrov_f059f6d6')}</Text>
                        <Text style={styles.cardMeta}>{countLabel(history, localHistory)}</Text>
                    </View>
                </View>

                <Pressable
                    style={[styles.dangerButton, globalFocusStyles.focusable]}
                    onPress={clearAndRefresh(handleClearHistory, history)}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('profile:components.settings.DataManagementSection.ochistit_istoriyu_prosmotrov_6649b434')}
                    {...Platform.select({ web: { cursor: 'pointer' } })}
                >
                    <Feather name="trash-2" size={18} color={colors.danger} />
                    <Text style={styles.dangerButtonText}>{i18nT('profile:components.settings.DataManagementSection.ochistit_istoriyu_45d708bd')}</Text>
                </Pressable>
            </View>
        </>
    );
}
