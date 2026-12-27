import React from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { PlainFilterChip as QuestFilterChip } from '@/components/ui/Chip';
import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { formatInteger, translate as t } from '@/i18n';
import { useThemedColors } from '@/hooks/useTheme';
import { QUEST_WALK_MINUTE_LIMITS, type QuestCatalogFacets } from '@/utils/questCatalogFacets';

const { spacing } = DESIGN_TOKENS;

export default function QuestCatalogFacetControls({ facets, onChange, counts, pending, layout, style }: {
    facets: QuestCatalogFacets;
    onChange: React.Dispatch<React.SetStateAction<QuestCatalogFacets>>;
    counts: { dog: number; walk: Record<number, number> };
    pending: boolean;
    /**
     * `rail` — над списком: один прокручиваемый ряд постоянной высоты. Числа приходят
     * после каталога и расширяют чипы; с переносом это добавляло на телефоне третий
     * ряд и сдвигало весь каталог (#4304). `wrap` — в панели фильтров, где видно всё сразу.
     */
    layout: 'rail' | 'wrap';
    style?: StyleProp<ViewStyle>;
}) {
    const colors = useThemedColors();
    // Chip gives its accessibility label from the main label. Include known
    // count there exactly once, never an authoritative zero while pending.
    const withCount = (label: string, count: number) => pending ? label : `${label} (${formatInteger(count)})`;
    const labels = [
        withCount(t('quests:catalogFacets.dog'), counts.dog),
        ...QUEST_WALK_MINUTE_LIMITS.map((limit) => withCount(t('quests:catalogFacets.walk', { minutes: formatInteger(limit) }), counts.walk[limit])),
    ];
    const chips = (
        <>
            <QuestFilterChip label={labels[0]} selected={facets.dog}
                testID="quest-facet-dog" onPress={() => onChange((state) => ({ ...state, dog: !state.dog }))} />
            {QUEST_WALK_MINUTE_LIMITS.map((limit, index) => (
                <QuestFilterChip key={limit} label={labels[index + 1]} selected={facets.walkMinutes === limit}
                    testID={`quest-facet-walk-${limit}`}
                    onPress={() => onChange((state) => ({ ...state, walkMinutes: state.walkMinutes === limit ? null : limit }))} />
            ))}
        </>
    );
    return (
        <View style={[styles.section, layout === 'wrap' && styles.sectionInPanel, style]} testID="quest-catalog-facets">
            {layout === 'rail' ? (
                <EdgeFadeScrollRow
                    contentContainerStyle={styles.rail}
                    // Ширину ряда меняют подписи, а не число чипов.
                    contentKey={labels.join('|')}
                    fadeColor={colors.background}
                    fadeWidth={Platform.OS === 'web' ? spacing.xxl : undefined}
                    showWebEdgeChevron
                    keyboardShouldPersistTaps="handled"
                >
                    {chips}
                </EdgeFadeScrollRow>
            ) : <View style={styles.wrap}>{chips}</View>}
            {facets.dog && <Text style={{ color: colors.textMuted }}>{t('quests:catalogFacets.dogNote')}</Text>}
            {facets.walkMinutes !== null && <Text style={{ color: colors.textMuted }}>{t('quests:catalogFacets.walkNote')}</Text>}
        </View>
    );
}

const styles = StyleSheet.create({
    section: { gap: spacing.xs },
    sectionInPanel: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
    rail: { flexDirection: 'row', gap: spacing.xs, paddingVertical: spacing.xxs },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
