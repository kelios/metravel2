import {
    ALL_QUESTS_ID, BIKE_FILTER_ID, COMPLETED_BY_OTHERS_FILTER_ID, COMPLETED_FILTER_ID, KIDS_FILTER_ID, NEARBY_ID,
    REVIEWED_FILTER_ID, UNCOMPLETED_FILTER_ID, QUEST_CATALOG_SELECTION_JOINER, QUEST_CATALOG_VIEW_PARAM,
    composeQuestCatalogSelection, parseQuestCatalogNavigationUrl, parseCountrySelectionId, parseQuestCatalogSelection, parseThemeSelectionId,
    resolveQuestThemeQuery, toCountrySelectionId, type QuestCatalogViewMode,
} from './questCatalogSelection';

/**
 * #3606: состояние каталога в адресе — `/quests?city=krakow&slice=kids&q=замок`.
 * Ссылка восстанавливает выдачу и контролы у другого человека и после обновления;
 * пустой `/quests` остаётся обычной точкой входа (выбор из хранилища).
 *
 * Параметры условий: `q` — поиск, `city` или `country` — место, `slice` или `theme` —
 * подборка (`theme` — прежняя ссылка на тему #2377). Если в адресе есть хоть одно
 * условие, выбор берётся целиком из адреса: недостающее условие — «нет условия», а не
 * сохранённое значение, иначе одна ссылка давала бы разную выдачу. «Рядом» в адрес не
 * пишется: оно требует свежей геолокации. `view` — вид (#3653) и условием не считается.
 */
export const QUEST_CATALOG_URL_PARAMS = ['q', 'city', 'country', 'slice', 'theme'] as const;
const QUEST_CATALOG_SEARCH_MAX_LENGTH = 120;

type QuestCatalogUrlParams = Partial<Record<string, string | string[] | undefined>>;

const SLICE_BY_SLUG: Record<string, string> = {
    kids: KIDS_FILTER_ID,
    bike: BIKE_FILTER_ID,
    reviewed: REVIEWED_FILTER_ID,
    completed: COMPLETED_FILTER_ID,
    'completed-by-others': COMPLETED_BY_OTHERS_FILTER_ID,
    uncompleted: UNCOMPLETED_FILTER_ID,
};
const SLUG_BY_SLICE = Object.fromEntries(Object.entries(SLICE_BY_SLUG).map(([slug, id]) => [id, slug]));

/** Слаги подборок адреса — для сверки со скриптом первого кадра. */
export const QUEST_CATALOG_URL_SLICE_SLUG_KEYS = Object.keys(SLICE_BY_SLUG);

export type QuestCatalogUrlSelection = { selectionId: string; search: string };

function single(value: string | string[] | undefined): string {
    return typeof value === 'string' ? value.trim() : '';
}

export function hasQuestCatalogUrlSelection(params: QuestCatalogUrlParams): boolean {
    return QUEST_CATALOG_URL_PARAMS.some((key) => params[key] !== undefined);
}

/** Выбор и поиск из адреса; `null`, когда адрес условий не несёт. */
export function resolveQuestCatalogUrlSelection(
    params: QuestCatalogUrlParams,
    now: Date = new Date(),
): QuestCatalogUrlSelection | null {
    if (!hasQuestCatalogUrlSelection(params)) return null;
    const country = single(params.country);
    const city = single(params.city);
    let place = ALL_QUESTS_ID;
    if (/^[a-z]{2}$/i.test(country)) place = toCountrySelectionId(country);
    else if (city && !city.startsWith('__') && !city.includes(QUEST_CATALOG_SELECTION_JOINER)) place = city;
    let slice: string | null = null;
    if (params.theme !== undefined) {
        const theme = resolveQuestThemeQuery(params.theme, now);
        slice = theme && theme !== ALL_QUESTS_ID ? theme : null;
    } else {
        slice = SLICE_BY_SLUG[single(params.slice).toLowerCase()] ?? null;
    }
    return {
        selectionId: composeQuestCatalogSelection({ place, slice }),
        search: single(params.q).slice(0, QUEST_CATALOG_SEARCH_MAX_LENGTH),
    };
}

/** Условия каталога из ссылки, открытой в запущенном приложении (native `Linking`). */
export function getQuestCatalogParamsFromNavigationUrl(url: string): QuestCatalogUrlParams | null {
    const link = parseQuestCatalogNavigationUrl(url);
    if (!link) return null;
    if ('themeAlias' in link) return { theme: link.themeAlias };
    const params: QuestCatalogUrlParams = {};
    for (const key of QUEST_CATALOG_URL_PARAMS) {
        const values = link.searchParams.getAll(key);
        if (values.length) params[key] = values.length === 1 ? values[0] : values;
    }
    return hasQuestCatalogUrlSelection(params) ? params : null;
}

/** Параметры адреса для текущего состояния каталога; пустые условия не пишутся. */
export function buildQuestCatalogUrlParams(state: {
    selectionId: string; search: string; viewMode: QuestCatalogViewMode;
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
    if (state.viewMode === 'map') result[QUEST_CATALOG_VIEW_PARAM] = 'map';
    return result;
}

/** Ключ условий адреса: им каталог узнаёт свой же записанный адрес при «Назад». */
export function getQuestCatalogUrlKey(params: QuestCatalogUrlParams): string {
    return JSON.stringify(QUEST_CATALOG_URL_PARAMS.map((key) => params[key] ?? null));
}

let lastWrittenKey: string | null = null;

export function getLastWrittenQuestCatalogUrlKey(): string | null {
    return lastWrittenKey;
}

/**
 * Пишет условия в адрес через `history.replaceState`: без новой записи истории и без
 * навигации роутера — иначе каждый символ поиска заново применял бы выбор из адреса.
 * Чужие параметры (utm и т. п.) сохраняются. Возвращает, изменился ли адрес.
 */
export function writeQuestCatalogUrl(params: Record<string, string>): boolean {
    if (typeof window === 'undefined' || !window.history?.replaceState) return false;
    const current = new URL(window.location.href);
    const next = new URLSearchParams(current.search);
    for (const key of [...QUEST_CATALOG_URL_PARAMS, QUEST_CATALOG_VIEW_PARAM]) next.delete(key);
    for (const [key, value] of Object.entries(params)) next.set(key, value);
    lastWrittenKey = getQuestCatalogUrlKey(params);
    const search = next.toString();
    const target = `${current.pathname}${search ? `?${search}` : ''}${current.hash}`;
    if (target === `${current.pathname}${current.search}${current.hash}`) return false;
    window.history.replaceState(window.history.state, '', target);
    return true;
}
