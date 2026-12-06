import type { MutableRefObject } from 'react';

import { ALL_QUESTS_ID } from '@/utils/questCatalogSelection';

/**
 * #3605: выдача каталога — пересечение независимых условий: место (все, «Рядом»,
 * область карты, город, страна), подборка (дети, вело, тема, отзывы, личные срезы)
 * и свободный поиск. Порядок задаёт место («Рядом» — по расстоянию) или поиск
 * (по релевантности); остальные условия только сужают набор и порядок не трогают.
 *
 * Чистая функция, а не блок в `QuestsScreen.tsx`: экран на потолке
 * `guard-file-complexity-changed`, а правило пересечения проверяется отдельно.
 */
export function intersectQuestCatalogResults<T extends { id: string }>(params: {
    placeQuests: T[];
    sliceQuests: readonly { id: string }[] | null;
    searchQuests: T[] | null;
    /** Место — весь каталог без области карты: поиск тогда не сужается местом. */
    wholeCatalog: boolean;
}): T[] {
    const { placeQuests, sliceQuests, searchQuests, wholeCatalog } = params;
    const sliceIds = sliceQuests ? new Set(sliceQuests.map((quest) => quest.id)) : null;
    const base = sliceIds ? placeQuests.filter((quest) => sliceIds.has(quest.id)) : placeQuests;
    if (!searchQuests) return base;
    if (wholeCatalog && !sliceIds) return searchQuests;
    const baseIds = new Set(base.map((quest) => quest.id));
    return searchQuests.filter((quest) => baseIds.has(quest.id));
}

/**
 * Условия выдачи для ряда «снять по одному» (#3605): экран отдаёт данные и действия,
 * подписи строит ленивый `questCatalogConditions.ts`.
 */
export type QuestCatalogConditionsModel = {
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
};

/**
 * Сколько условий сужает выдачу — без подписей, чтобы стартовый чанк не тянул их
 * ради одного числа. Подпись бывает пустой только у условия, которое экран снимает
 * при нормализации выбора (неизвестный город или подборка), поэтому ряд, получив
 * подписи, сверяет число сам.
 */
export function countQuestCatalogConditions(model: QuestCatalogConditionsModel): number {
    return Number(model.mapAreaActive || model.placeId !== ALL_QUESTS_ID)
        + Number(Boolean(model.sliceId))
        + Number(Boolean(model.searchTerm.trim()));
}
