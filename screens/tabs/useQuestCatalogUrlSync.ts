import { useEffect } from 'react';
import { Platform } from 'react-native';

import type { QuestCatalogFacets } from '@/utils/questCatalogFacets';
import { importWithRetry } from '@/utils/chunkReload';
import { ALL_QUESTS_ID, type QuestCatalogViewMode } from '@/utils/questCatalogSelection';
import { rememberWrittenQuestCatalogUrl } from '@/utils/questCatalogUrl';

const URL_WRITE_DELAY_MS = 300;

/**
 * #3606: адрес `/quests` отражает поиск, место, подборку и вид, чтобы ссылкой и
 * обновлением вкладки восстанавливалась та же выдача. Только web и только общий
 * каталог: страница города `/quests/<город>` уже владеет адресом сама. До
 * восстановления выбора адрес не трогается — иначе первый кадр «Все квесты» стёр бы
 * условия ссылки раньше, чем их применили. Запись отложена, чтобы набор в поиске не
 * переписывал адрес на каждый символ.
 *
 * Модуль записи грузится по требованию: «Все квесты» списком на `/quests` без
 * параметров — обычный заход, и писать тогда нечего.
 */
export function useQuestCatalogUrlSync(state: {
    enabled: boolean;
    isFocused: boolean;
    selectionRestored: boolean;
    selectionId: string;
    search: string;
    viewMode: QuestCatalogViewMode;
    facets?: QuestCatalogFacets;
}) {
    const { enabled, isFocused, selectionRestored, selectionId, search, viewMode, facets } = state;
    useEffect(() => {
        if (Platform.OS !== 'web' || !enabled || !isFocused || !selectionRestored) return undefined;
        let cancelled = false;
        const timer = setTimeout(() => {
            if (selectionId === ALL_QUESTS_ID && !search.trim() && viewMode === 'list' && !facets?.dog && !facets?.walkMinutes && !window.location.search) {
                rememberWrittenQuestCatalogUrl({});
                return;
            }
            // Ответ чанка после ухода со страницы или нового состояния не пишется:
            // адрес к тому времени принадлежит другому экрану или следующей записи.
            // Отказ чанка после повторов `importWithRetry` оставляет адрес прежним.
            importWithRetry(() => import('./questCatalogNarrowedModules')).then(({ buildQuestCatalogUrlParams, writeQuestCatalogUrl }) => {
                if (cancelled) return;
                const params = buildQuestCatalogUrlParams({ selectionId, search, viewMode, facets });
                rememberWrittenQuestCatalogUrl(params);
                writeQuestCatalogUrl(params);
            }, () => {});
        }, URL_WRITE_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [enabled, isFocused, selectionRestored, selectionId, search, viewMode, facets]);
}
