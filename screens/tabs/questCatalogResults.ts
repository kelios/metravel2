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
