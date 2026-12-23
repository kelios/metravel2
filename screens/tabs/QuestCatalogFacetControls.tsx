import React from 'react';
import { Text, View } from 'react-native';
import Chip from '@/components/ui/Chip';
import { formatInteger, translate as t } from '@/i18n';
import { useThemedColors } from '@/hooks/useTheme';
import { QUEST_WALK_MINUTE_LIMITS, type QuestCatalogFacets } from '@/utils/questCatalogFacets';

export default function QuestCatalogFacetControls({ facets, onChange, counts, pending }: {
    facets: QuestCatalogFacets;
    onChange: React.Dispatch<React.SetStateAction<QuestCatalogFacets>>;
    counts: { dog: number; walk: Record<number, number> };
    pending: boolean;
}) {
    const colors = useThemedColors();
    // Chip gives its accessibility label from the main label. Include known
    // count there exactly once, never an authoritative zero while pending.
    const withCount = (label: string, count: number) => pending ? label : `${label} (${formatInteger(count)})`;
    return (
        <View style={{ gap: 6, marginVertical: 6 }} testID="quest-catalog-facets">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <Chip label={withCount(t('quests:catalogFacets.dog'), counts.dog)} selected={facets.dog}
                    testID="quest-facet-dog" onPress={() => onChange((state) => ({ ...state, dog: !state.dog }))} />
                {QUEST_WALK_MINUTE_LIMITS.map((limit) => (
                    <Chip key={limit} label={withCount(t('quests:catalogFacets.walk', { minutes: formatInteger(limit) }), counts.walk[limit])} selected={facets.walkMinutes === limit}
                        testID={`quest-facet-walk-${limit}`}
                        onPress={() => onChange((state) => ({ ...state, walkMinutes: state.walkMinutes === limit ? null : limit }))} />
                ))}
            </View>
            {facets.dog && <Text style={{ color: colors.textMuted }}>{t('quests:catalogFacets.dogNote')}</Text>}
            {facets.walkMinutes !== null && <Text style={{ color: colors.textMuted }}>{t('quests:catalogFacets.walkNote')}</Text>}
        </View>
    );
}
