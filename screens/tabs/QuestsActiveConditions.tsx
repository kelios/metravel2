import { Pressable, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { translate as i18nT } from '@/i18n';
import type { QuestCatalogCondition } from './useQuestCatalogConditions';

/**
 * #3605: условия, по которым собрана выдача (место, подборка, поиск), рядом с
 * результатами — каждое снимается отдельно, остальные остаются. Ряд виден, когда
 * условий два и больше: одно условие и так снимается кнопкой «Все квесты» или
 * крестиком поля поиска.
 */
export default function QuestsActiveConditions({ conditions, styles, colors }: {
    conditions: QuestCatalogCondition[];
    styles: Record<string, any>;
    colors: { primary: string };
}) {
    if (conditions.length < 2) return null;
    return (
        <View
            style={styles.activeConditionsRow}
            accessibilityRole="toolbar"
            accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.activeConditions')}
            testID="quests-active-conditions"
        >
            {conditions.map((condition) => (
                <Pressable
                    key={condition.key}
                    style={styles.resetFiltersChip}
                    onPress={condition.onRemove}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.removeCondition', { value1: condition.label })}
                    hitSlop={8}
                    testID={`quests-condition-${condition.key}`}
                >
                    <Text style={styles.resetFiltersChipText} numberOfLines={1}>{condition.label}</Text>
                    <Feather name="x" size={13} color={colors.primary} />
                </Pressable>
            ))}
        </View>
    );
}
