import type { MutableRefObject } from 'react';

import { NEARBY_ID } from '@/utils/questCatalogSelection';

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
 * #4000: счётчик места (город, «Рядом») — число карточек, которое даст его выбор при
 * активной подборке, то же пересечение, что и выдача. Поиск не учитывается: сайдбар
 * от строки поиска не зависит (#1826), а поиск снимается отдельным условием.
 */
export function countQuestCatalogPlace(placeQuests: { id: string }[] | undefined, sliceQuests: readonly { id: string }[] | null): number {
    return intersectQuestCatalogResults({ placeQuests: placeQuests ?? [], sliceQuests, searchQuests: null, wholeCatalog: false }).length;
}

/**
 * Условия выдачи для ряда «снять по одному» (#3605): экран отдаёт данные и действия,
 * подписи строит ленивый `questCatalogConditions.ts`.
 */
export type QuestCatalogConditionsModel = {
    selectionRef: MutableRefObject<string | null>;
    placeId: string;
    /** Known catalogue slice after resolving the selection. */
    sliceId: string | null;
    /** Resolved city or country name. Virtual and unknown places have none. */
    placeName: string | null;
    themeLabel: string | null;
    searchTerm: string;
    mapAreaActive: boolean;
    select: (selectionId: string) => unknown;
    clearMapArea: () => void;
    clearSearch: () => void;
};

/**
 * Сколько чипов может показать ряд. Известные виртуальные срезы подписываются
 * в ленивом чанке. Неизвестные значения адреса или хранилища не держат пустой ряд.
 */
export function countQuestCatalogConditions(model: QuestCatalogConditionsModel): number {
    return Number(model.mapAreaActive || model.placeId === NEARBY_ID || Boolean(model.placeName))
        + Number(Boolean(model.sliceId))
        + Number(Boolean(model.searchTerm.trim()));
}
