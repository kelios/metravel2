import { useMemo } from 'react';
import { View, Text, Pressable, Platform, StyleSheet, ActivityIndicator } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors } from '@/hooks/useTheme';
import { globalFocusStyles } from '@/styles/globalFocus';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import EmptyState from '@/components/ui/EmptyState';
import { useSecurityJournal } from '@/hooks/useSecurityJournal';
import type { SecurityJournalEventType } from '@/api/privacy';
import { formatDate as formatLocalizedDate, translate as i18nT } from '@/i18n'


const createEventMeta = (): Record<SecurityJournalEventType, { label: string; icon: keyof typeof Feather.glyphMap }> => ({
    login: { label: i18nT('profile:components.settings.SecurityJournalList.events.login'), icon: 'log-in' },
    logout: { label: i18nT('profile:components.settings.SecurityJournalList.events.logout'), icon: 'log-out' },
    password_change: { label: i18nT('profile:components.settings.SecurityJournalList.events.passwordChange'), icon: 'key' },
    social_link: { label: i18nT('profile:components.settings.SecurityJournalList.events.socialLink'), icon: 'link' },
    badge_grant: { label: i18nT('profile:components.settings.SecurityJournalList.events.badgeGrant'), icon: 'award' },
    contact_reveal: { label: i18nT('profile:components.settings.SecurityJournalList.events.contactReveal'), icon: 'eye' },
    moderator_action: { label: i18nT('profile:components.settings.SecurityJournalList.events.moderatorAction'), icon: 'shield' },
    other: { label: i18nT('profile:components.settings.SecurityJournalList.events.other'), icon: 'activity' },
});

const formatDate = (raw: string): string => {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return raw;
    try {
        return formatLocalizedDate(date, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return date.toISOString();
    }
};

export default function SecurityJournalList() {
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const { entries, isLoading, isError, isFetching, isFetchNextPageError, hasNextPage, fetchNextPage, refetch } = useSecurityJournal();
    const retryLabel = i18nT('profile:components.settings.NotificationSettingsSection.retryAction');
    const eventMeta = createEventMeta();

    if (isLoading) {
        return (
            <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={colors.primaryDark} />
            </View>
        );
    }

    if (entries.length === 0 && isError) {
        return (
            <EmptyState
                density="compact"
                variant="error"
                icon="alert-circle"
                title={i18nT('profile:components.settings.SecurityJournalList.loadFailed')}
                action={{ label: retryLabel, onPress: () => void refetch(), loading: isFetching }}
            />
        );
    }

    if (entries.length === 0) {
        return (
            <EmptyState
                density="compact"
                icon="shield"
                title={i18nT('profile:components.settings.SecurityJournalList.zhurnal_pust_e5b72bba')}
                description={i18nT('profile:components.settings.SecurityJournalList.zdes_budut_otobrazhatsya_sobytiya_bezopasnos_a961da13')}
            />
        );
    }

    const actionLabel = isError ? retryLabel : i18nT('profile:components.settings.SecurityJournalList.pokazat_esche_fc5aefec');

    return (
        <View style={styles.wrap}>
            {entries.map((entry) => {
                const meta = eventMeta[entry.event_type] ?? eventMeta.other;
                const details = [entry.device, entry.ip_address].filter(Boolean).join(' · ');
                return (
                    <View key={String(entry.id)} style={styles.row}>
                        <View style={styles.rowIcon}>
                            <Feather name={meta.icon} size={16} color={colors.primaryDark} />
                        </View>
                        <View style={styles.rowText}>
                            <Text style={styles.rowTitle}>{meta.label}</Text>
                            <Text style={styles.rowMeta}>{formatDate(entry.created_at)}</Text>
                            {details ? <Text style={styles.rowMeta}>{details}</Text> : null}
                        </View>
                    </View>
                );
            })}

            {isError ? (
                <Text accessibilityRole="alert" style={styles.rowMeta}>
                    {i18nT('profile:components.settings.SecurityJournalList.partialLoadFailed')}
                </Text>
            ) : null}
            {hasNextPage || isError ? (
                <Pressable
                    style={[styles.loadMore, globalFocusStyles.focusable]}
                    onPress={() => {
                        if (isError && !isFetchNextPageError) void refetch();
                        else void fetchNextPage({ cancelRefetch: false });
                    }}
                    disabled={isFetching}
                    accessibilityState={{ disabled: isFetching }}
                    accessibilityRole="button"
                    accessibilityLabel={actionLabel}
                    {...Platform.select({ web: { cursor: 'pointer' } })}
                >
                    {isFetching ? (
                        <ActivityIndicator size="small" color={colors.primaryDark} />
                    ) : (
                        <Text style={styles.loadMoreText}>{actionLabel}</Text>
                    )}
                </Pressable>
            ) : null}
        </View>
    );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
    StyleSheet.create({
        wrap: { gap: 8 },
        loadingBox: { paddingVertical: 32, alignItems: 'center' },
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: colors.surface,
            borderRadius: DESIGN_TOKENS.radii.md,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 12,
        },
        rowIcon: {
            width: 36,
            height: 36,
            borderRadius: DESIGN_TOKENS.radii.pill,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
        },
        rowText: { flex: 1 },
        rowTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
        rowMeta: { marginTop: 2, fontSize: 12, color: colors.textMuted },
        loadMore: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 12,
            borderRadius: DESIGN_TOKENS.radii.sm,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            minHeight: 44,
        },
        loadMoreText: { fontSize: 14, fontWeight: '600', color: colors.primaryText },
    });
