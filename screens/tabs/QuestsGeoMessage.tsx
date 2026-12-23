import { Pressable, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { translate as i18nT } from '@/i18n';

/**
 * Сообщение о местоположении над выдачей. Оно появляется только после запроса
 * геолокации, который сам грузится отдельным чанком (`questCatalogLocation`), —
 * поэтому и блок живёт ленивым чанком, а не в стартовом `__shared:quests-catalog`.
 * #3653: при отказе под сообщением выход — поиск города (поле получает фокус) и,
 * где панель городов спрятана в drawer, её открытие. Отказ без причины (пустой
 * `message`: не загрузился модуль запроса позиции) получает общий текст сбоя здесь.
 */
export default function QuestsGeoMessage({ message, failed, usesFilterDrawer, styles, colors, onFocusSearch, onOpenFilterDrawer }: {
    message: string;
    failed: boolean;
    usesFilterDrawer: boolean;
    styles: Record<string, any>;
    colors: { primary: string };
    onFocusSearch: () => void;
    onOpenFilterDrawer: () => void;
}) {
    return (
        <View style={styles.nearbyCtaBlock}>
            <Text style={styles.geoMessageText} testID="quests-geo-message">
                {message || i18nT('quests:screens.tabs.QuestsScreen.ne_udalos_opredelit_mestopolozhenie_proverte_34451827')}
            </Text>
            {failed ? (
                <View style={styles.geoFallbackActions} testID="quests-geo-fallback">
                    <Pressable style={styles.resetFiltersChip} onPress={onFocusSearch} accessibilityRole="button"
                        hitSlop={8} testID="quests-geo-fallback-search">
                        <Feather name="search" size={14} color={colors.primary} />
                        <Text style={styles.resetFiltersChipText}>{i18nT('quests:screens.tabs.QuestsContentPanel.geoFallbackSearch')}</Text>
                    </Pressable>
                    {usesFilterDrawer ? (
                        <Pressable style={styles.resetFiltersChip} onPress={onOpenFilterDrawer} accessibilityRole="button"
                            hitSlop={8} testID="quests-geo-fallback-city">
                            <Feather name="map-pin" size={14} color={colors.primary} />
                            <Text style={styles.resetFiltersChipText}>{i18nT('quests:screens.tabs.QuestsContentPanel.vybrat_gorod_0bc4253e')}</Text>
                        </Pressable>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
}
