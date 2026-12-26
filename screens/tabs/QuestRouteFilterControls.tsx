import React from 'react';
import { Text, View } from 'react-native';
import Chip from '@/components/ui/Chip';
import QuestFilterChip from './QuestFilterChip';
import { useTranslation } from '@/i18n/LocaleProvider';
import { useThemedColors } from '@/hooks/useTheme';
import { formatDistance } from '@/utils/distanceCalculator';
import { ROUTE_DISTANCE_LIMITS, hasQuestRouteFilters, type QuestRouteFilters } from '@/utils/verifiedQuestRoute';

export default function QuestRouteFilterControls({ filters, onChange, state, retry, showFacts, onToggleFacts }: {
    filters: QuestRouteFilters;
    onChange: React.Dispatch<React.SetStateAction<QuestRouteFilters>>;
    state: 'disabled' | 'pending' | 'ready' | 'failed' | 'offline';
    retry: () => void;
    showFacts: boolean;
    onToggleFacts: () => void;
}) {
    const colors = useThemedColors();
    const { t } = useTranslation();
    const active = hasQuestRouteFilters(filters);
    return <View style={{ gap: 6, marginVertical: 6 }} testID="quest-route-filters">
        <Text accessibilityRole="header" style={{ color: colors.text }}>{t('quests:routeProof.filterTitle')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {!active && <QuestFilterChip label={t('quests:routeProof.showFacts')} selected={showFacts} onPress={onToggleFacts} testID="quest-route-show-facts" />}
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
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {([['walk', 'questRouteStatic:modeWalk'], ['bike', 'questRouteStatic:modeBike'], ['mixed', 'questRouteStatic:modeMixed']] as const).map(([mode, label]) =>
                <QuestFilterChip key={mode} label={t(label)} selected={filters.mode === mode}
                    testID={`quests-route-mode-${mode}`}
                    onPress={() => onChange(prev => ({ ...prev, mode: prev.mode === mode ? 'any' : mode }))} />
            )}
        </View>
        <Text style={{ color: colors.textMuted }}>{t('questRouteStatic:obstaclesLabel')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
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
        {state !== 'ready' && state !== 'disabled' && <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}
            testID="quest-route-proof-state">{state === 'pending' ? t('quests:routeProof.pending') : state === 'failed' ? t('quests:routeProof.failed') : t('quests:routeProof.offline')} {active ? t('quests:routeProof.countsPending') : ''}</Text>}
        {state === 'failed' && <Chip label={t('quests:routeProof.retry')} testID="quest-route-retry" onPress={retry} />}
    </View>;
}
