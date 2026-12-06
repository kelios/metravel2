import {
    ALL_QUESTS_ID, QUEST_CATALOG_SEARCH_MAX_LENGTH, QUEST_CATALOG_SELECTION_JOINER, QUEST_CATALOG_SLICE_BY_SLUG,
    QUEST_CATALOG_URL_PARAMS, composeQuestCatalogSelection, resolveQuestThemeQuery, toCountrySelectionId,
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
 *
 * Здесь — чтение адреса, нужное с первого кадра. Запись (`questCatalogUrlWrite.ts`)
 * грузится отдельным чанком, только когда каталогу есть что записать.
 */
export type QuestCatalogUrlParams = Partial<Record<string, string | string[] | undefined>>;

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
        slice = QUEST_CATALOG_SLICE_BY_SLUG[single(params.slice).toLowerCase()] ?? null;
    }
    return {
        selectionId: composeQuestCatalogSelection({ place, slice }),
        search: single(params.q).slice(0, QUEST_CATALOG_SEARCH_MAX_LENGTH),
    };
}

/** Ключ условий адреса: им каталог узнаёт свой же записанный адрес при «Назад». */
export function getQuestCatalogUrlKey(params: QuestCatalogUrlParams): string {
    return JSON.stringify(QUEST_CATALOG_URL_PARAMS.map((key) => params[key] ?? null));
}

let lastWrittenKey: string | null = null;

export function getLastWrittenQuestCatalogUrlKey(): string | null {
    return lastWrittenKey;
}

/** Запоминает записанные условия: по ключу каталог узнаёт свой адрес при «Назад». */
export function rememberWrittenQuestCatalogUrl(params: QuestCatalogUrlParams): void {
    lastWrittenKey = getQuestCatalogUrlKey(params);
}
