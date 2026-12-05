import { useEffect } from 'react';
import { Platform } from 'react-native';

import type { QuestCatalogViewMode } from '@/utils/questCatalogSelection';
import { buildQuestCatalogUrlParams, writeQuestCatalogUrl } from '@/utils/questCatalogUrl';

const URL_WRITE_DELAY_MS = 300;

/**
 * #3606: адрес `/quests` отражает поиск, место, подборку и вид, чтобы ссылкой и
 * обновлением вкладки восстанавливалась та же выдача. Только web и только общий
 * каталог: страница города `/quests/<город>` уже владеет адресом сама. До
 * восстановления выбора адрес не трогается — иначе первый кадр «Все квесты» стёр бы
 * условия ссылки раньше, чем их применили. Запись отложена, чтобы набор в поиске не
 * переписывал адрес на каждый символ.
 */
export function useQuestCatalogUrlSync(state: {
    enabled: boolean;
    isFocused: boolean;
    selectionRestored: boolean;
    selectionId: string;
    search: string;
    viewMode: QuestCatalogViewMode;
}) {
    const { enabled, isFocused, selectionRestored, selectionId, search, viewMode } = state;
    useEffect(() => {
        if (Platform.OS !== 'web' || !enabled || !isFocused || !selectionRestored) return undefined;
        const timer = setTimeout(() => {
            writeQuestCatalogUrl(buildQuestCatalogUrlParams({ selectionId, search, viewMode }));
        }, URL_WRITE_DELAY_MS);
        return () => clearTimeout(timer);
    }, [enabled, isFocused, selectionRestored, selectionId, search, viewMode]);
}
