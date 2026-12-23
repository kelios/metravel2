import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { translate as t } from '@/i18n';
import { useThemedColors } from '@/hooks/useTheme';
import { isTicketRequiredQuest, hasBikeQuestTag } from '@/utils/questTags';

const LABELS = { water: 'quests:preparation.water', charge: 'quests:preparation.charge', weather: 'quests:preparation.weather', bike: 'quests:preparation.bike', shoes: 'quests:preparation.shoes', ticket: 'quests:preparation.ticket', access: 'quests:preparation.access' } as const;

export function preparationItemKeys(tags?: string[]): (keyof typeof LABELS)[] {
    return ['water', 'charge', 'weather', hasBikeQuestTag(tags) ? 'bike' : 'shoes', isTicketRequiredQuest(tags) ? 'ticket' : 'access'];
}

export default function QuestPreparationChecklist({ tags }: { tags?: string[] }) {
    const colors = useThemedColors();
    const [expanded, setExpanded] = useState(false);
    const [checked, setChecked] = useState<Record<string, boolean>>({});
    const items = preparationItemKeys(tags);
    const completed = items.filter((item) => checked[item]).length;
    return (
        <View style={{ borderColor: colors.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, marginBottom: 8 }} testID="quest-preparation">
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
                testID="quest-preparation-toggle" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => setExpanded((value) => !value)}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{t('quests:preparation.title', { checked: completed, total: items.length })} {expanded ? '−' : '+'}</Text>
            </Pressable>
            {expanded && <>
                <Text style={{ color: colors.textMuted }}>{t('quests:preparation.optional')}</Text>
                {items.map((item) => (
                    <Pressable key={item} accessibilityRole="checkbox" accessibilityState={{ checked: Boolean(checked[item]) }} aria-checked={Boolean(checked[item])}
                        testID={`quest-preparation-${item}`} style={{ minHeight: 44, justifyContent: 'center' }}
                        onPress={() => setChecked((state) => ({ ...state, [item]: !state[item] }))}>
                        <Text style={{ color: colors.text }}>{checked[item] ? '☑' : '☐'} {t(LABELS[item])}</Text>
                    </Pressable>
                ))}
            </>}
        </View>
    );
}
