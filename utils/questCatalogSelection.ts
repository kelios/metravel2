import {
    getQuestThemeDefinitions, getQuestThemeDefinitionById, getQuestThemePreviewWindow, isQuestThemeActive, questThemeActiveCore,
} from './questThemeRegistry';
import { SEASONAL_THEMES } from '@/constants/seasonalThemes';
import { seasonalCalendarCore } from './seasonalCalendarCore';

// Выбор среза в каталоге квестов: ключ хранилища, id виртуальных фильтров и
// предикат личных срезов.
//
// Лист без зависимостей, потому что константы нужны по обе стороны от экрана
// каталога: сам экран (`screens/tabs/QuestsScreen.helpers.ts` их
// ре-экспортирует) и профиль, который ведёт «Показать все» в срез «Пройденные»
// (#1794). Тянуть ради двух строк весь модуль helpers — это таблица стран,
// геометрия карты и `@/i18n` в бандле профиля.

// v2: сброс устаревшего авто-сохранённого города (старый код по гео сохранял
// единственный ближайший город, из-за чего по умолчанию был виден лишь 1 город).
export const STORAGE_SELECTED_CITY = 'quests_selected_city_v2';

export const ALL_QUESTS_ID = '__all__';
export const NEARBY_ID = '__nearby__';
export const KIDS_FILTER_ID = '__kids__';
export const BIKE_FILTER_ID = '__bike__';
export const REVIEWED_FILTER_ID = '__reviewed__';
// Срезы прохождений доступны вошедшему игроку: личный статус позволяет
// отличить свои прохождения от прохождений других игроков.
export const COMPLETED_FILTER_ID = '__completed__';
export const COMPLETED_BY_OTHERS_FILTER_ID = '__completed_by_others__';
export const UNCOMPLETED_FILTER_ID = '__uncompleted__';

/**
 * Вся страна каталога — тот же слот выбора, что и город: `__country__:BY`.
 * Отдельный слот для страны мог бы разойтись с выбранным городом другой
 * страны, а каждому потребителю выбора (сетка, заголовки, сброс, сохранение)
 * пришлось бы учить второе поле.
 */
export const COUNTRY_FILTER_PREFIX = '__country__:';

export function toCountrySelectionId(countryCode: string): string {
    return `${COUNTRY_FILTER_PREFIX}${countryCode.trim().toUpperCase()}`;
}

/** Код страны из id выбора; `null` для города и любого другого среза. */
export function parseCountrySelectionId(selectionId: string | null | undefined): string | null {
    if (!selectionId || !selectionId.startsWith(COUNTRY_FILTER_PREFIX)) return null;
    const code = selectionId.slice(COUNTRY_FILTER_PREFIX.length).trim().toUpperCase();
    return code || null;
}

/**
 * Тематическая подборка (#2377) — тот же слот выбора, что город и страна:
 * `__theme__:halloween`. Реестр тем и предикат живут в `utils/questThemes.ts`;
 * здесь только форма id, чтобы профиль, хранилище и SSG-скрипт восстановления
 * выбора (#2320) узнавали срез без импорта реестра и i18n.
 */
export const THEME_FILTER_PREFIX = '__theme__:';

export function toThemeSelectionId(themeId: string): string {
    return `${THEME_FILTER_PREFIX}${themeId.trim().toLowerCase()}`;
}

/** Id темы из id выбора; `null` для города и любого другого среза. */
export function parseThemeSelectionId(selectionId: string | null | undefined): string | null {
    if (!selectionId || !selectionId.startsWith(THEME_FILTER_PREFIX)) return null;
    const id = selectionId.slice(THEME_FILTER_PREFIX.length).trim().toLowerCase();
    return id || null;
}

/**
 * Absent query preserves storage; every explicit invalid query intentionally selects All.
 * Deep link живёт в окне дат темы (сезон + ранний показ, #2409) без ручной
 * темы сайта: стартовый скрипт и первый эффект каталога выбирают срез раньше,
 * чем `ThemeProvider` прочитал настройку оформления, — иначе HTML и React разошлись бы.
 */
export function resolveQuestThemeQuery(value: string | string[] | undefined, now: Date = new Date()): string | null {
    if (value === undefined) return null;
    if (typeof value !== 'string') return ALL_QUESTS_ID;
    const theme = getQuestThemeDefinitionById(value.trim().toLowerCase());
    return theme && isQuestThemeActive(theme, now) ? toThemeSelectionId(theme.id) : ALL_QUESTS_ID;
}

/**
 * Ссылка приложения на каталог: `/quests?…` (параметры) или алиас темы `/quests/theme/<id>`.
 * `null` — ссылка не на каталог или чужой хост.
 */
export function parseQuestCatalogNavigationUrl(url: string): { themeAlias: string } | { searchParams: URLSearchParams } | null {
    try {
        const parsed = new URL(url);
        const path = parsed.protocol === 'metravel:'
            ? `/${parsed.hostname}${parsed.pathname}`.replace(/\/{2,}/g, '/')
            : parsed.pathname;
        if (parsed.protocol !== 'metravel:' &&
            !((parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
                (parsed.hostname === 'metravel.by' || parsed.hostname === 'www.metravel.by'))) return null;
        const alias = /^\/quests\/theme\/([^/]+)\/?$/.exec(path);
        if (alias) return { themeAlias: decodeURIComponent(alias[1]) };
        return /^\/quests\/?$/.test(path) ? { searchParams: parsed.searchParams } : null;
    } catch { return null; }
}

/** Параметры адреса каталога (#3606): поиск, место (`city`/`country`) и подборка (`slice`/`theme`). */
export const QUEST_CATALOG_URL_PARAMS = ['q', 'city', 'country', 'slice', 'theme', 'dog', 'walk'] as const;

/** Условия каталога из ссылки, открытой в запущенном приложении (native `Linking`). */
export function getQuestCatalogParamsFromNavigationUrl(url: string): Partial<Record<string, string | string[]>> | null {
    const link = parseQuestCatalogNavigationUrl(url);
    if (!link) return null;
    if ('themeAlias' in link) return { theme: link.themeAlias };
    const params: Partial<Record<string, string | string[]>> = {};
    for (const key of QUEST_CATALOG_URL_PARAMS) {
        const values = link.searchParams.getAll(key);
        if (values.length) params[key] = values.length === 1 ? values[0] : values;
    }
    return Object.keys(params).length ? params : null;
}

/**
 * Предикат этих двух срезов. Флаг приходит в каждом элементе `/quests/`
 * (`is_completed_by_me` → `isCompletedByMe`), поэтому срез не стоит отдельного
 * запроса. Живёт рядом со своими id и без зависимостей: одним правилом каталог
 * фильтрует сайдбар (#1791), а профиль собирает список «Мои квесты» (#1794).
 */
export function filterQuestsByCompletion<T extends { isCompletedByMe?: boolean }>(
    quests: T[],
    completed: boolean,
): T[] {
    return quests.filter((quest) => Boolean(quest.isCompletedByMe) === completed);
}

/** Общий счётчик включает личное прохождение: оно само по себе не считается чужим. */
export function filterQuestsCompletedByOthers<T extends {
    isCompletedByMe?: boolean;
    completionsCount?: number;
    personalStatusUnavailable?: boolean;
}>(
    quests: T[],
): T[] {
    return quests.filter((quest) => !quest.personalStatusUnavailable
        && (quest.completionsCount ?? 0) > (quest.isCompletedByMe ? 1 : 0));
}

/**
 * Сколько прохождений набрали квесты среза. Карточка считает людей по одному
 * квесту («Пройдено N раз»); здесь те же числа складываются по списку, и сумма
 * растёт с каждым новым прохождением — в отличие от числа квестов, которое
 * повторное прохождение уже пройденного квеста не меняет. В срезе «Пройдено
 * другими» своё прохождение из суммы вычитается: заголовок там — про других.
 */
export function countQuestCompletions<T extends {
    isCompletedByMe?: boolean;
    completionsCount?: number;
}>(
    quests: T[],
    options: { excludeMine?: boolean } = {},
): number {
    let total = 0;
    for (const quest of quests) {
        const count = quest.completionsCount ?? 0;
        total += options.excludeMine && quest.isCompletedByMe ? Math.max(0, count - 1) : count;
    }
    return total;
}

/**
 * #3605: место и подборка — два независимых условия каталога, а не один слот.
 * Место — «Все квесты», «Рядом», город или страна; подборка — «Для детей»,
 * «Вело», тема, «С отзывами», личные срезы. Выбор места не снимает подборку и
 * наоборот, поэтому «Краков» + «Для детей» дают пересечение в любом порядке.
 *
 * Слот выбора остаётся одной строкой (хранилище, передача между экранами, скрипт
 * первого кадра читают его как есть): пара записывается `<место>&<подборка>`,
 * одиночное значение — прежним id. Старые сохранённые значения читаются без миграции.
 */
export const QUEST_CATALOG_SELECTION_JOINER = '&';

export type QuestCatalogSelectionParts = { place: string; slice: string | null };

/** Место каталога: «Все», «Рядом», страна или город (id города не начинается с `__`). */
export function isQuestCatalogPlaceId(id: string): boolean {
    return id === ALL_QUESTS_ID || id === NEARBY_ID || id.startsWith(COUNTRY_FILTER_PREFIX) || !id.startsWith('__');
}

export function parseQuestCatalogSelection(selectionId: string | null | undefined): QuestCatalogSelectionParts {
    if (!selectionId) return { place: ALL_QUESTS_ID, slice: null };
    const joinAt = selectionId.indexOf(QUEST_CATALOG_SELECTION_JOINER);
    if (joinAt > 0) {
        const place = selectionId.slice(0, joinAt);
        const slice = selectionId.slice(joinAt + 1);
        return {
            place: isQuestCatalogPlaceId(place) ? place : ALL_QUESTS_ID,
            slice: slice && !isQuestCatalogPlaceId(slice) ? slice : null,
        };
    }
    return isQuestCatalogPlaceId(selectionId)
        ? { place: selectionId, slice: null }
        : { place: ALL_QUESTS_ID, slice: selectionId };
}

export function composeQuestCatalogSelection({ place, slice }: QuestCatalogSelectionParts): string {
    if (!slice) return place;
    return place === ALL_QUESTS_ID ? slice : `${place}${QUEST_CATALOG_SELECTION_JOINER}${slice}`;
}

/**
 * Нажатие по условию в панели: «Все квесты» снимает всё, место заменяет место,
 * подборка — подборку; второе условие остаётся. Пара целиком (передача с другого
 * экрана, адрес) заменяет выбор.
 */
export function applyQuestCatalogSelection(currentId: string | null, chosenId: string): string {
    if (chosenId === ALL_QUESTS_ID || chosenId.includes(QUEST_CATALOG_SELECTION_JOINER)) return chosenId;
    const current = parseQuestCatalogSelection(currentId);
    return isQuestCatalogPlaceId(chosenId)
        ? composeQuestCatalogSelection({ place: chosenId, slice: current.slice })
        : composeQuestCatalogSelection({ place: current.place, slice: chosenId });
}

/**
 * #3653: вид каталога в адресе — `/quests?view=map`. Секция с картой (`/quests/map`)
 * передаёт выбор среза каталогу и не должна терять карту: «Рядом со мной» с карты
 * открывает каталог в режиме карты, а не в списке. Любое другое значение — список.
 */
export const QUEST_CATALOG_VIEW_PARAM = 'view';
export type QuestCatalogViewMode = 'list' | 'map';

export function resolveQuestCatalogViewQuery(value: string | string[] | undefined): QuestCatalogViewMode | null {
    if (value === undefined) return null;
    return value === 'map' ? 'map' : 'list';
}

/** Адрес каталога, куда секция отправляет выбор среза, с сохранением вида. */
export function buildQuestCatalogHandoffPath(viewMode: QuestCatalogViewMode): '/quests' | '/quests?view=map' {
    return viewMode === 'map' ? '/quests?view=map' : '/quests';
}

/**
 * Разовая передача среза другому экрану (#1794): профиль кладёт сюда id, а
 * каталог на фокусе забирает его и удаляет.
 *
 * Писать напрямую в {@link STORAGE_SELECTED_CITY} нельзя: каталог читает этот
 * ключ ровно один раз, при монтировании, а вкладка живёт всю сессию
 * (`lazy: true` без `unmountOnBlur`), и `router.push` на соседнюю вкладку
 * второй экземпляр не создаёт. Уже открытый каталог остался бы в прежнем
 * срезе, и единственная кнопка секции давала бы неверный ответ. Отдельный
 * одноразовый ключ ещё и не портит сохранённый выбор, если до каталога так и
 * не дошли.
 */
export const STORAGE_PENDING_CATALOG_SELECTION = 'quests_pending_selection_v1';

/**
 * «Рядом» требует свежей геолокации и поэтому не восстанавливается между
 * сессиями. Старое значение `__nearby__` могло означать как настоящий
 * геофильтр, так и прежний «мягкий» дефолт всего каталога, поэтому безопасно
 * мигрируем его в явное состояние «Все квесты».
 */
export function resolveStoredQuestCatalogSelection(savedId: string | null): string {
    if (!savedId) return ALL_QUESTS_ID;
    const parts = parseQuestCatalogSelection(savedId);
    return composeQuestCatalogSelection({ place: parts.place === NEARBY_ID ? ALL_QUESTS_ID : parts.place, slice: parts.slice });
}

/**
 * #2320: сохранённый срез, сужающий каталог, — тот же предикат, по которому
 * каталог прячет SEO-вводку (`filtersActive` в `QuestsScreen`): любой
 * восстановленный выбор, кроме «Все квесты».
 */
export function isNarrowingStoredQuestCatalogSelection(savedId: string | null): boolean {
    return resolveStoredQuestCatalogSelection(savedId) !== ALL_QUESTS_ID;
}

/**
 * Подборки в адресе каталога (#3606): слаг → id выбора. Одна таблица для чтения адреса
 * (`utils/questCatalogUrl.ts`), записи (`utils/questCatalogUrlWrite.ts`) и скрипта
 * первого кадра.
 */
export const QUEST_CATALOG_SLICE_BY_SLUG: Readonly<Record<string, string>> = {
    kids: KIDS_FILTER_ID,
    bike: BIKE_FILTER_ID,
    reviewed: REVIEWED_FILTER_ID,
    completed: COMPLETED_FILTER_ID,
    'completed-by-others': COMPLETED_BY_OTHERS_FILTER_ID,
    uncompleted: UNCOMPLETED_FILTER_ID,
};
/** Предел длины поиска в адресе (#3606) — при чтении и при записи. */
export const QUEST_CATALOG_SEARCH_MAX_LENGTH = 120;

/**
 * #2320: статический HTML `/quests` один для всех и рисует общий каталог с
 * SEO-вводкой над сеткой; сохранённый срез React применяет только после
 * гидратации, вводка исчезает — сетка прыгала вверх (CLS 0,32 на 390). Срез
 * лежит в `localStorage`, поэтому его признак ставит синхронный скрипт головы
 * классом на `<html>` ДО первого кадра, а CSS прячет слоты вводки — первый кадр
 * совпадает с итогом. Класс снимает экран, когда восстановленный выбор уже
 * отрисован (`releaseQuestCatalogRestoredClass`), иначе «Все квесты» после сброса
 * остались бы без вводки. Краулер `localStorage` не имеет — вводка у него видна.
 * #3606: условия в адресе (`city`/`country`/`slice`/`theme`/`q`) задают выбор целиком
 * и важнее хранилища — тем же правилом, что `resolveQuestCatalogUrlSelection`.
 */
export const QUEST_CATALOG_RESTORED_CLASS = 'quests-slice-restored';
export const QUEST_CATALOG_CONDITIONS_CLASS = 'quests-conditions-restored';

export function getQuestCatalogRestoredSelectionScript(): string {
    const key = JSON.stringify(STORAGE_SELECTED_CITY);
    const keep = JSON.stringify([ALL_QUESTS_ID, NEARBY_ID]);
    const cls = JSON.stringify(QUEST_CATALOG_RESTORED_CLASS);
    const themes = JSON.stringify(getQuestThemeDefinitions().map((theme) => ({ id: theme.id, season: theme.season, preview: getQuestThemePreviewWindow(theme) })));
    const seasons = JSON.stringify(SEASONAL_THEMES.map(({ id, priority, rules }) => ({ id, priority, rules })));
    return `(function(){try{
      var path=window.location.pathname.replace(/\\/+$/,'');
      if(!/^\\/(?:(?:be|uk|pl|en)\\/)?quests$/.test(path))return;
      var query=new URLSearchParams(window.location.search),selection=null;
      var root=document.documentElement.classList;
      if(${JSON.stringify(QUEST_CATALOG_URL_PARAMS)}.some(function(name){return query.has(name)})){
        function single(name){var values=query.getAll(name);return values.length===1?values[0].trim():''}
        var city=single('city'),country=single('country');
        var place=/^[a-z]{2}$/i.test(country)||Boolean(city&&city.indexOf('__')!==0&&city.indexOf('&')<0);
        var slice=${JSON.stringify(Object.keys(QUEST_CATALOG_SLICE_BY_SLUG))}.indexOf(single('slice').toLowerCase())>=0;
        if(query.has('theme')){
          var id=single('theme').toLowerCase(),themes=${themes},now=new Date();
          var today={month:now.getMonth()+1,day:now.getDate()};
          var calendar=${seasonalCalendarCore.toString()},isActive=${questThemeActiveCore.toString()};
          var active=calendar(${seasons},{year:now.getFullYear(),month:today.month,day:today.day}).activeId;
          slice=themes.some(function(theme){return theme.id===id&&isActive(theme,today,active,null)});
        }
        var search=Boolean(single('q'));
        if(place||slice||single('dog')==='1'||['60','90','120'].indexOf(single('walk'))>=0)selection='url';
        if(Number(place)+Number(slice)+Number(search)>=2)root.add(${JSON.stringify(QUEST_CATALOG_CONDITIONS_CLASS)});
      }else{selection=window.localStorage.getItem(${key})}
      if(selection&&${keep}.indexOf(selection)<0)root.add(${cls});
    }catch(_){}})();`;
}

export function getQuestCatalogRestoredSelectionCss(): string {
    const slot = '[data-testid="quests-active-conditions-slot"]';
    const reserve = `html.${QUEST_CATALOG_CONDITIONS_CLASS} ${slot},${slot}[data-conditions-active="true"]`;
    return `html.${QUEST_CATALOG_RESTORED_CLASS} [data-quests-seo-slot]{display:none!important}
${reserve}{min-height:44px}@media(min-width:768px){${reserve}{min-height:38px}}`;
}

export function releaseQuestCatalogRestoredClass(): void {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.remove(QUEST_CATALOG_RESTORED_CLASS, QUEST_CATALOG_CONDITIONS_CLASS);
}
