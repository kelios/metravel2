import { useMemo, useState } from 'react';
import { View, Text, Pressable, Platform, StyleSheet, ActivityIndicator, TextInput } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors } from '@/hooks/useTheme';
import { globalFocusStyles } from '@/styles/globalFocus';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import EmptyState from '@/components/ui/EmptyState';
import { useSecurityJournal } from '@/hooks/useSecurityJournal';
import type { SecurityJournalEntryDto, SecurityJournalEventType } from '@/api/privacy';
import { useRouter } from 'expo-router';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import Button from '@/components/ui/Button';
import { SelectionGroup } from '@/components/ui/SelectionGroup';
import { loginScreenHref } from '@/utils/loginRecoveryRoute';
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

// User agents are hints supplied by the client, not verified device identities.
function agentSummary(raw: string): string {
    const os = /Android/i.test(raw) ? 'Android'
        : /iPhone|iPad|iPod/i.test(raw) ? 'iOS'
        : /Windows/i.test(raw) ? 'Windows'
        : /Macintosh|Mac OS X/i.test(raw) ? 'macOS'
        : /Linux/i.test(raw) ? 'Linux' : '';
    const browser = /Edg(?:A|iOS)?\//i.test(raw) ? 'Edge'
        : /OPR\/|Opera/i.test(raw) ? 'Opera'
        : /SamsungBrowser/i.test(raw) ? 'Samsung Internet'
        : /Chrome|CriOS|Chromium/i.test(raw) ? 'Chrome'
        : /Firefox|FxiOS/i.test(raw) ? 'Firefox'
        : /Safari/i.test(raw) ? 'Safari' : '';
    const device = /iPad|Tablet/i.test(raw) ? i18nT('profile:components.settings.SecurityJournalList.deviceTablet')
        : /iPhone|Android.*Mobile|Mobile/i.test(raw) ? i18nT('profile:components.settings.SecurityJournalList.deviceMobile')
        : /okhttp|CFNetwork/i.test(raw) ? i18nT('profile:components.settings.SecurityJournalList.deviceApp')
        : /Android/i.test(raw) ? i18nT('profile:components.settings.SecurityJournalList.deviceMobile')
        : os ? i18nT('profile:components.settings.SecurityJournalList.deviceComputer') : '';
    return [device, os, browser].filter(Boolean).join(' · ')
        || i18nT('profile:components.settings.SecurityJournalList.deviceUnknown');
}

function JournalRow({ entry, meta, colors, styles }: {
    entry: SecurityJournalEntryDto;
    meta: ReturnType<typeof createEventMeta>[SecurityJournalEventType];
    colors: ReturnType<typeof useThemedColors>;
    styles: ReturnType<typeof createStyles>;
}) {
    const [expanded, setExpanded] = useState(false);
    const raw = entry.user_agent?.trim() || entry.device?.trim() || '';
    const details = [raw ? agentSummary(raw) : '', entry.ip_address].filter(Boolean).join(' · ');
    const detailsLabel = i18nT(expanded ? 'profile:components.settings.SecurityJournalList.hideTechnical' : 'profile:components.settings.SecurityJournalList.showTechnical');
    return (
        <View style={styles.row}>
            <View style={styles.rowIcon}>
                <Feather name={meta.icon} size={16} color={colors.primaryDark} />
            </View>
            <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{meta.label}</Text>
                <Text style={styles.rowMeta}>{formatDate(entry.created_at)}</Text>
                {details ? <Text style={styles.rowMeta}>{details}</Text> : null}
                {raw ? (
                    <>
                        <Pressable
                            style={[styles.technicalButton, globalFocusStyles.focusable]}
                            onPress={() => setExpanded(value => !value)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded }}
                            aria-expanded={expanded}
                        >
                            <Text style={styles.loadMoreText}>{detailsLabel}</Text>
                        </Pressable>
                        {expanded ? <Text style={styles.rowMeta} selectable>{raw}</Text> : null}
                    </>
                ) : null}
            </View>
        </View>
    );
}

export default function SecurityJournalList() {
    const owner = useQueryOwner();
    return <ScopedSecurityJournalList key={owner ?? 'guest'} />;
}

function ScopedSecurityJournalList() {
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const { entries, total, isLoading, isError, isFetching, isFetchNextPageError, hasNextPage, fetchNextPage, refetch } = useSecurityJournal();
    const retryLabel = i18nT('profile:components.settings.NotificationSettingsSection.retryAction');
    const eventMeta = createEventMeta();
    const router = useRouter();
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [period, setPeriod] = useState<'all' | '7' | '30'>('all');
    const [eventType, setEventType] = useState<SecurityJournalEventType | 'all'>('all');
    const [search, setSearch] = useState('');
    const needle = search.trim().toLowerCase();
    const since = period === 'all' ? null : Date.now() - Number(period) * 86400000;
    const filtered = entries.filter(entry => {
        if (eventType !== 'all' && eventType !== entry.event_type) return false;
        const timestamp = Date.parse(entry.created_at);
        if (since !== null && (!Number.isFinite(timestamp) || timestamp < since)) return false;
        if (!needle) return true;
        const raw = entry.user_agent?.trim() || entry.device?.trim() || '';
        return [eventMeta[entry.event_type]?.label, raw ? agentSummary(raw) : '', entry.ip_address, formatDate(entry.created_at)]
            .some(value => value?.toLowerCase().includes(needle));
    });
    const filteredActive = period !== 'all' || eventType !== 'all' || needle !== '';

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
            {entries.some(entry => entry.event_type === 'login') ? (
                <View style={styles.helpBox}>
                    <Text style={styles.rowTitle}>{i18nT('profile:components.settings.SecurityJournalList.unfamiliarLogin')}</Text>
                    <Text style={styles.rowMeta}>{i18nT('profile:components.settings.SecurityJournalList.unfamiliarLoginHelp')}</Text>
                    <Button
                        label={i18nT('authStatic:passwordRecovery.title')}
                        onPress={() => router.push(loginScreenHref({}, true) as never)}
                        variant="outline"
                        size="sm"
                    />
                </View>
            ) : null}
            <View style={styles.helpBox}>
                <Text style={styles.rowMeta}>
                    {i18nT('profile:components.settings.SecurityJournalList.loadedFilterScope', { value1: entries.length, value2: total })}
                </Text>
                <Pressable
                    style={[styles.technicalButton, globalFocusStyles.focusable]}
                    onPress={() => setFiltersOpen(value => !value)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: filtersOpen }}
                    aria-expanded={filtersOpen}
                >
                    <Text style={styles.loadMoreText}>{i18nT('profile:components.settings.SecurityJournalList.filters')}</Text>
                </Pressable>
                {filtersOpen ? <>
                <Text nativeID="security-journal-period" style={styles.rowTitle}>{i18nT('profile:components.settings.SecurityJournalList.period')}</Text>
                <SelectionGroup
                    value={period}
                    onChange={setPeriod}
                    webLabelledBy="security-journal-period"
                    options={[
                        { value: 'all', label: i18nT('profile:components.settings.SecurityJournalList.allTime') },
                        { value: '7', label: i18nT('profile:components.settings.SecurityJournalList.lastWeek') },
                        { value: '30', label: i18nT('profile:components.settings.SecurityJournalList.lastMonth') },
                    ]}
                />
                <Text nativeID="security-journal-event-type" style={styles.rowTitle}>{i18nT('profile:components.settings.SecurityJournalList.eventType')}</Text>
                <SelectionGroup<SecurityJournalEventType | 'all'>
                    value={eventType}
                    onChange={setEventType}
                    webLabelledBy="security-journal-event-type"
                    options={[
                        { value: 'all', label: i18nT('profile:components.settings.SecurityJournalList.allEvents') },
                        ...Object.entries(eventMeta).map(([value, meta]) => ({ value: value as SecurityJournalEventType, label: meta.label })),
                    ]}
                />
                <TextInput
                    value={search}
                    onChangeText={setSearch}
                    style={styles.search}
                    autoCapitalize="none"
                    placeholder={i18nT('profile:components.settings.SecurityJournalList.search')}
                    accessibilityLabel={i18nT('profile:components.settings.SecurityJournalList.search')}
                    placeholderTextColor={colors.textMuted}
                />
                {filteredActive ? (
                    <Button
                        label={i18nT('profile:components.settings.SecurityJournalList.resetFilters')}
                        onPress={() => { setPeriod('all'); setEventType('all'); setSearch(''); }}
                        variant="outline"
                        size="sm"
                    />
                ) : null}
                </> : null}
            </View>
            {filtered.map(entry => (
                <JournalRow key={String(entry.id)} entry={entry} meta={eventMeta[entry.event_type] ?? eventMeta.other} styles={styles} colors={colors} />
            ))}
            {filtered.length === 0 ? (
                <Text style={styles.rowMeta}>{i18nT('profile:components.settings.SecurityJournalList.noFilteredEvents')}</Text>
            ) : null}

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
        rowText: { flex: 1, minWidth: 0 },
        helpBox: { gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: DESIGN_TOKENS.radii.md, backgroundColor: colors.surface },
        search: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: DESIGN_TOKENS.radii.sm, color: colors.text },
        technicalButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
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
