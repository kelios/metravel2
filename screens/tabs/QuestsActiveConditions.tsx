import { Pressable, ScrollView, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { translate as i18nT } from '@/i18n';
import { buildQuestCatalogConditions } from './questCatalogConditions';
import type { QuestCatalogConditionsModel } from './questCatalogResults';

/**
 * #3605: условия, по которым собрана выдача (место, подборка, поиск), рядом с
 * результатами — каждое снимается отдельно, остальные остаются. Ряд виден, когда
 * условий два и больше: одно условие и так снимается кнопкой «Все квесты» или
 * крестиком поля поиска. Ряд нужен только после действия посетителя или ссылки с
 * условиями — поэтому это ленивый чанк, а не часть стартового `__shared:quests-catalog`.
 */
export default function QuestsActiveConditions({ model, styles, colors }: {
    model: QuestCatalogConditionsModel;
    styles: Record<string, any>;
    colors: { primary: string };
}) {
    const conditions = buildQuestCatalogConditions(model);
    if (conditions.length < 2) return null;
    return (
        <View
            style={styles.activeConditionsRow}
            accessibilityRole="toolbar"
            accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.activeConditions')}
            testID="quests-active-conditions"
        >
            <ScrollView
                horizontal
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.activeConditionsChips}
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
            </ScrollView>
        </View>
    );
}
