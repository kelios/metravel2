import { useCallback, useMemo, type MutableRefObject } from 'react';

import { translate as i18nT, type TranslationKey } from '@/i18n';
import {
    ALL_QUESTS_ID, BIKE_FILTER_ID, COMPLETED_BY_OTHERS_FILTER_ID, COMPLETED_FILTER_ID, KIDS_FILTER_ID, NEARBY_ID,
    REVIEWED_FILTER_ID, UNCOMPLETED_FILTER_ID, composeQuestCatalogSelection, parseQuestCatalogSelection,
} from '@/utils/questCatalogSelection';

/** Активное условие каталога над выдачей (#3605): подпись и снятие по одному. */
export type QuestCatalogCondition = { key: 'place' | 'slice' | 'search'; label: string; onRemove: () => void };

const SLICE_LABEL_KEYS: Record<string, TranslationKey> = {
    [KIDS_FILTER_ID]: 'quests:screens.tabs.QuestsSidebar.dlya_detey_1655148c',
    [BIKE_FILTER_ID]: 'quests:screens.tabs.QuestsSidebar.veloLabel',
    [REVIEWED_FILTER_ID]: 'quests:screens.tabs.QuestsSidebar.reviewedLabel',
    [COMPLETED_FILTER_ID]: 'quests:screens.tabs.QuestsSidebar.completedLabel',
    [COMPLETED_BY_OTHERS_FILTER_ID]: 'quests:screens.tabs.QuestsSidebar.completedByOthersLabel',
    [UNCOMPLETED_FILTER_ID]: 'quests:screens.tabs.QuestsSidebar.uncompletedLabel',
};

/**
 * Условия выдачи — место, подборка, поиск — с действием «снять это условие». Снятие
 * одного условия оставляет остальные: место → «Все квесты» (и без области карты),
 * подборка → без подборки, поиск → пустое поле.
 */
export function useQuestCatalogConditions(params: {
    selectionRef: MutableRefObject<string | null>;
    placeId: string;
    sliceId: string | null;
    placeName: string | null;
    themeLabel: string | null;
    searchTerm: string;
    mapAreaActive: boolean;
    select: (selectionId: string) => unknown;
    clearMapArea: () => void;
    clearSearch: () => void;
}): QuestCatalogCondition[] {
    const { selectionRef, placeId, sliceId, placeName, themeLabel, searchTerm, mapAreaActive, select, clearMapArea, clearSearch } = params;

    const removePlace = useCallback(() => {
        clearMapArea();
        const { slice } = parseQuestCatalogSelection(selectionRef.current);
        void select(composeQuestCatalogSelection({ place: ALL_QUESTS_ID, slice }));
    }, [clearMapArea, select, selectionRef]);
    const removeSlice = useCallback(() => {
        const { place } = parseQuestCatalogSelection(selectionRef.current);
        void select(composeQuestCatalogSelection({ place, slice: null }));
    }, [select, selectionRef]);

    return useMemo(() => {
        const conditions: QuestCatalogCondition[] = [];
        const placeLabel = mapAreaActive
            ? i18nT('quests:screens.tabs.QuestsContentPanel.kvesty_v_etoy_oblasti_f59f59da')
            : placeId === NEARBY_ID
                ? i18nT('quests:screens.tabs.QuestsSidebar.ryadom_so_mnoy_28d9b150')
                : placeId !== ALL_QUESTS_ID ? placeName : null;
        if (placeLabel) conditions.push({ key: 'place', label: placeLabel, onRemove: removePlace });
        const sliceLabelKey = sliceId ? SLICE_LABEL_KEYS[sliceId] : undefined;
        const sliceLabel = sliceLabelKey ? i18nT(sliceLabelKey) : sliceId ? themeLabel : null;
        if (sliceLabel) conditions.push({ key: 'slice', label: sliceLabel, onRemove: removeSlice });
        const term = searchTerm.trim();
        if (term) {
            conditions.push({
                key: 'search',
                label: i18nT('quests:screens.tabs.QuestsContentPanel.conditionSearch', { value1: term }),
                onRemove: clearSearch,
            });
        }
        return conditions;
    }, [mapAreaActive, placeId, placeName, sliceId, themeLabel, searchTerm, removePlace, removeSlice, clearSearch]);
}
