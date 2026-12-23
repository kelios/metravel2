import {
    ALL_QUESTS_ID, NEARBY_ID, QUEST_CATALOG_SEARCH_MAX_LENGTH, QUEST_CATALOG_SLICE_BY_SLUG, QUEST_CATALOG_URL_PARAMS,
    QUEST_CATALOG_VIEW_PARAM, parseCountrySelectionId, parseQuestCatalogSelection, parseThemeSelectionId,
    type QuestCatalogViewMode,
} from './questCatalogSelection';
import type { QuestCatalogFacets } from './questCatalogFacets';

/**
 * #3606: запись состояния каталога в адрес. Отдельный модуль от чтения
 * (`questCatalogUrl.ts`): записывать есть что только после выбора посетителя или
 * при уходе со ссылки с условиями, поэтому код записи не лежит в стартовом
 * `__shared:quests-catalog`, а грузится `useQuestCatalogUrlSync` по требованию.
 * Зависит только от `questCatalogSelection`, который на `/quests` уже загружен:
 * импорт чтения или `utils/webUrlQuery.ts` (его чанк на `/quests` не грузится)
 * потянул бы за записью лишние чанки.
 */
const SLUG_BY_SLICE = Object.fromEntries(Object.entries(QUEST_CATALOG_SLICE_BY_SLUG).map(([slug, id]) => [id, slug]));

/** Параметры адреса для текущего состояния каталога; пустые условия не пишутся. */
export function buildQuestCatalogUrlParams(state: {
    selectionId: string; search: string; viewMode: QuestCatalogViewMode; facets?: QuestCatalogFacets;
}): Record<string, string> {
    const result: Record<string, string> = {};
    const search = state.search.trim().slice(0, QUEST_CATALOG_SEARCH_MAX_LENGTH);
    if (search) result.q = search;
    const { place, slice } = parseQuestCatalogSelection(state.selectionId);
    const country = parseCountrySelectionId(place);
    if (country) result.country = country;
    else if (place !== ALL_QUESTS_ID && place !== NEARBY_ID) result.city = place;
    const theme = parseThemeSelectionId(slice);
    if (theme) result.theme = theme;
    else if (slice && SLUG_BY_SLICE[slice]) result.slice = SLUG_BY_SLICE[slice];
    if (state.facets?.dog) result.dog = '1';
    if (state.facets?.walkMinutes) result.walk = String(state.facets.walkMinutes);
    if (state.viewMode === 'map') result[QUEST_CATALOG_VIEW_PARAM] = 'map';
    return result;
}

/**
 * Пишет условия в адрес через `history.replaceState`: без новой записи истории и без
 * навигации роутера — иначе каждый символ поиска заново применял бы выбор из адреса.
 * Чужие параметры (utm и т. п.) сохраняются. Возвращает, изменился ли адрес. Ключ
 * записанного адреса для «Назад» запоминает вызывающий (`rememberWrittenQuestCatalogUrl`).
 */
export function writeQuestCatalogUrl(params: Record<string, string>): boolean {
    if (typeof window === 'undefined' || !window.history?.replaceState) return false;
    const current = new URL(window.location.href);
    const next = new URLSearchParams(current.search);
    for (const key of [...QUEST_CATALOG_URL_PARAMS, QUEST_CATALOG_VIEW_PARAM]) next.delete(key);
    for (const [key, value] of Object.entries(params)) next.set(key, value);
    const search = next.toString();
    const target = `${current.pathname}${search ? `?${search}` : ''}${current.hash}`;
    if (target === `${current.pathname}${current.search}${current.hash}`) return false;
    window.history.replaceState(window.history.state, '', target);
    return true;
}
