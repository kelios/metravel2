import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Button from '@/components/ui/Button';
import { PlainFilterChip as QuestFilterChip } from '@/components/ui/Chip';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useTranslation } from '@/i18n/LocaleProvider';
import { useThemedColors } from '@/hooks/useTheme';
import { formatDistance } from '@/utils/distanceCalculator';
import { ROUTE_DISTANCE_LIMITS, hasQuestRouteFilters, type QuestRouteFilters } from '@/utils/verifiedQuestRoute';
import type { getQuestsSidebarStyles } from './QuestsSidebar.styles';

const { spacing } = DESIGN_TOKENS;
const chipRow = { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs } as const;

/**
 * Раскрывающаяся строка панели, как «Жанры и формат» (#4561). Свёрнута по умолчанию:
 * варианты не вытесняют список стран. Выбранный вариант держит её раскрытой, иначе его
 * не снять. Чипы появляются, только когда полный ответ каталога подтвердил хотя бы один
 * маршрут: до ответа и без проверенных маршрутов выбирать не из чего.
 */
export default function QuestRouteFilterControls({ styles, filters, onChange, state, retry, showFacts, onToggleFacts, hasVerified }: {
    styles: Pick<ReturnType<typeof getQuestsSidebarStyles>, 'countryHeader' | 'countryLabelPress' | 'countryLabel' | 'countryHeaderActions'>;
    filters: QuestRouteFilters;
    onChange: React.Dispatch<React.SetStateAction<QuestRouteFilters>>;
    state: 'disabled' | 'pending' | 'ready' | 'failed' | 'offline';
    retry: () => void;
    showFacts: boolean;
    onToggleFacts: () => void;
    /** Last complete catalogue answer; `undefined` until one arrives. */
    hasVerified: boolean | undefined;
}) {
    const colors = useThemedColors();
    const { t } = useTranslation();
    const active = hasQuestRouteFilters(filters);
    const expanded = active || showFacts;
    const title = t('questRouteStatic:section');
    return <View testID="quest-route-filters">
        <Pressable onPress={onToggleFacts} disabled={active} style={styles.countryHeader} accessibilityRole="button"
            accessibilityLabel={title} accessibilityState={{ expanded, disabled: active }} aria-expanded={expanded}
            testID="quest-route-show-facts">
            <View style={styles.countryLabelPress}><Text style={styles.countryLabel} numberOfLines={1}>{title}</Text></View>
            <View style={styles.countryHeaderActions}>
                <Feather name={expanded ? 'chevron-down' : 'chevron-right'} size={16} color={colors.textMuted} />
            </View>
        </Pressable>
        {expanded && <View style={{ gap: spacing.xs, paddingBottom: spacing.sm }}>
        {(active || hasVerified) && <>
        <View style={chipRow}>
            {ROUTE_DISTANCE_LIMITS.map((meters) =>
                <QuestFilterChip key={meters} label={t('quests:routeProof.maxDistance', { distance: formatDistance(meters / 1000) })}
                    selected={filters.length === meters} testID={`quest-route-length-${meters}`}
                    onPress={() => onChange((prev) => ({ ...prev, length: prev.length === meters ? null : meters }))} />
            )}
            <QuestFilterChip label={t('questRouteStatic:lengthFrom20')} selected={filters.length === 'long'}
                testID="quests-route-length-from20km"
                onPress={() => onChange(prev => ({ ...prev, length: prev.length === 'long' ? null : 'long' }))} />
        </View>
        <Text style={{ color: colors.textMuted }}>{t('questRouteStatic:modeLabel')}</Text>
        <View style={chipRow}>
            {([['walk', 'questRouteStatic:modeWalk'], ['bike', 'questRouteStatic:modeBike'], ['mixed', 'questRouteStatic:modeMixed']] as const).map(([mode, label]) =>
                <QuestFilterChip key={mode} label={t(label)} selected={filters.mode === mode}
                    testID={`quests-route-mode-${mode}`}
                    onPress={() => onChange(prev => ({ ...prev, mode: prev.mode === mode ? 'any' : mode }))} />
            )}
        </View>
        <Text style={{ color: colors.textMuted }}>{t('questRouteStatic:obstaclesLabel')}</Text>
        <View style={chipRow}>
            {([
                ['stairs', 'yes', 'questRouteStatic:stairsYes', 'quests-route-stairs-yes'],
                ['stairs', 'no', 'questRouteStatic:stairsNo', 'quest-route-noStairs'],
                ['steepSlope', 'yes', 'questRouteStatic:steepYes', 'quests-route-steep-yes'],
                ['steepSlope', 'no', 'questRouteStatic:steepNo', 'quest-route-noSteep'],
                ['stepFree', 'yes', 'questRouteStatic:stepFreeYes', 'quest-route-stepFree'],
                ['stepFree', 'no', 'questRouteStatic:stepFreeNo', 'quests-route-step-free-no'],
            ] as const).map(([field, choice, label, testID]) =>
                <QuestFilterChip key={testID} label={t(label)} selected={filters[field] === choice} testID={testID}
                    onPress={() => onChange(prev => ({ ...prev, [field]: prev[field] === choice ? 'any' : choice }))} />
            )}
        </View>
        <Text style={{ color: colors.textMuted }}>{t('quests:routeProof.note')}</Text>
        </>}
        {state === 'ready' && hasVerified === false && <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}
            testID="quest-route-none-verified">{t('questRouteStatic:noneVerified')}</Text>}
        {state !== 'ready' && state !== 'disabled' && <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}
            testID="quest-route-proof-state">{state === 'pending' ? t('quests:routeProof.pending') : state === 'failed' ? t('quests:routeProof.failed') : t('quests:routeProof.offline')} {active ? t('quests:routeProof.countsPending') : ''}</Text>}
        {state === 'failed' && <Button label={t('quests:routeProof.retry')} variant="secondary" size="sm" testID="quest-route-retry" onPress={retry} style={{ alignSelf: 'flex-start' }} />}
        </View>}
    </View>;
}
