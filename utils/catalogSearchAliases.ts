/**
 * #4184: лексический поиск `/api/travels/?query=` совпадает с хранимым
 * «Несвиж» / Nesvizh и не знает польскую транслитерацию. Снять диакритику
 * с Nieśwież получается Nieswiez, а этот запрос тоже пустой: буквы другие.
 * API не умеет OR, поэтому весь запрос целиком заменяется индексируемой
 * формой. Более длинный текст и контрольные Nesvizh / Несвиж не трогаем.
 * Адресная строка остаётся с тем, что ввёл пользователь.
 */
const CATALOG_SEARCH_ALIASES: Record<string, string> = {
    nieswiez: 'Несвиж',
};

export function foldCatalogSearchText(value: string): string {
    return String(value ?? '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/ł/g, 'l')
        .trim();
}

export function expandCatalogSearchQuery(query: string): string {
    const folded = foldCatalogSearchText(query);
    if (!folded) return query;
    return CATALOG_SEARCH_ALIASES[folded] ?? query;
}
