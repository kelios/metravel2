// utils/questCatalogSearch.ts
// Свободный поиск каталога квестов (экран «Квесты»).
//
// Каталог выкачан целиком, поэтому поиск клиентский (#3239): запрос и текст
// квеста сводятся к одному латинскому «скелету» (кириллица транслитерируется,
// диакритика снимается), слово сравнивается по основе, а не по точной форме.
// Опечатка допускается только когда точных совпадений нет совсем: иначе «Пинск»
// приносил бы и Минск. До неё пробуется вопрос фразой («gdzie spotykają się
// wigilie», «куда сходить с детьми»): слова, которых каталог не знает,
// отбрасываются (#5535). Выдача обоих запасных уровней помечается `approximate`,
// и экран говорит, что показаны похожие квесты.

import type { QuestMeta } from '@/utils/questAdapters';
import { getQuestAgeSearchTerms, isBikeQuest, isQuestForChildrenOrTeens, normalizeQuestTag } from '@/utils/questAudience';

const CYRILLIC_TO_LATIN: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ye', ж: 'zh', з: 'z',
    и: 'i', і: 'i', ї: 'yi', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
    с: 's', т: 't', у: 'u', ў: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', '’': '', "'": '', ʼ: '',
};

// Польская орфография сводится к той же записи, что и транслит кириллицы:
// «Kraków» и «Краков» дают один скелет `krakov`.
const LATIN_FOLDS: [RegExp, string][] = [
    [/ł/g, 'l'],
    [/cz/g, 'ch'],
    [/sz/g, 'sh'],
    [/w/g, 'v'],
];

// Окончания (в транслите), которые снимаются для основы слова: «Гродна» и
// «Гродно» → `grodn`, «детей» и «дети» → `det`. Длинные — раньше коротких.
const ENDINGS = [
    'iyami', 'yami', 'ami', 'ogo', 'ego', 'omu', 'emu', 'ymi', 'imi', 'yah', 'yh', 'ih',
    'ah', 'ov', 'ev', 'ej', 'oj', 'yj', 'ij', 'om', 'em', 'am', 'yu', 'ya', 'ie', 'iu',
    'a', 'e', 'i', 'o', 'u', 'y',
];
const MIN_STEM = 4;
// Обратное сравнение: запрос длиннее слова квеста на окончание
// («Минская» ↔ «Минск»). Короткая основа сюда не допускается: «Полацк»
// иначе находил бы «Пола Ревира».
const MIN_REVERSE_STEM = 5;
const MAX_QUERY_ENDING = 3;

// Служебные слова запроса не обязаны совпасть с текстом квеста.
const STOP_WORDS = new Set([
    'dlya', 'dla', 'v', 'vo', 'na', 'po', 'i', 'u', 'iz', 's', 'so', 'z', 'ze', 'for', 'in',
    'the', 'of', 'and', 'vith', 'a', 'kvest', 'kvesty', 'kvestov', 'kvesti', 'quest', 'quests',
]);

// «Новый год» и «Christmas Eve» в запросе сводятся к слову словаря `christmas`:
// порознь «nowy» в словаре приносил бы праздничные квесты на «Nowy Sącz» (#5535).
// Второе слово в конце запроса может быть недописано: «новый г»;
// первое — только форма «новый», а не «Новогрудок г…» или «Nowa Ruda».
const HOLIDAY_PHRASES = /\b(?:nov(?!a(?:ya)? )\p{L}{1,3} (?:god(?:a|u|om)?|rok(?:u|iem)?|rik|roci|(?:go?|ro?c?|ri)$)|nev (?:years?(?: eve)?|y(?:ea?)?$)|christmas ev?e?)\b/gu;

// Вопросительные слова пяти языков (в скелете): с них начинается вопрос фразой.
// Без такого слова неизвестное слово не отбрасывается: «замок Воронеж» обязан
// ответить «не найдено», а не показать все замки каталога.
const QUESTION_WORDS = new Set([
    'gde', 'kuda', 'chto', 'kak', 'dze', 'kudy', 'shto', 'yak', 'de', 'kudi', 'scho',
    'gdzie', 'dokad', 'co', 'jak', 'vhere', 'vhat', 'hov',
]);
const MIN_PHRASE_TOKEN = 4;

// Признаки квеста, по которым его ищут словами (#3239). Теги в данных —
// английские id (`castle`, `family`), а посетитель пишет «замок», «семейный»,
// «dla dzieci»: словарь переводит признак в слова на всех языках интерфейса.
// Срезы «Для детей» и «Велоквесты» находятся теми же предикатами, что и
// фильтры каталога, поэтому запрос и фильтр дают один набор.
const KIDS_TERMS = [
    'дети', 'детский', 'для детей', 'с детьми', 'школьники', 'ребёнок', 'ребёнка', 'малыши',
    'дзеці', 'дзіцячы', 'для дзяцей', 'з дзецьмі', 'діти', 'дитячий', 'для дітей', 'з дітьми',
    'dzieci', 'dziecięcy', 'kids', 'children', 'child',
];
const BIKE_TERMS = ['велоквест', 'велосипед', 'вело', 'ровар', 'rower', 'rowerowy', 'bike', 'bicycle', 'cycling'];
const TAG_SEARCH_TERMS: Record<string, string[]> = {
    family: ['семейный', 'семья', 'сямейны', 'сям’я', 'сімейний', 'сім’я', 'rodzinny', 'rodzina', 'family'],
    castle: ['замок', 'замки', 'замак', 'замкі', 'zamek', 'zamki', 'castle'],
    palace: ['дворец', 'палац', 'pałac', 'palace'],
    legend: ['легенда', 'легенды', 'легенди', 'паданне', 'legenda', 'legendy', 'legend'],
    mystic: ['мистика', 'призраки', 'містыка', 'містика', 'mistyka', 'mystic', 'ghost'],
    detective: ['детектив', 'дэтэктыў', 'detektyw', 'detective'],
    fairytale: ['сказка', 'сказки', 'казка', 'казкі', 'казки', 'bajka', 'baśń', 'fairy tale'],
    nature: ['природа', 'прырода', 'przyroda', 'nature'],
    food: ['еда', 'кухня', 'ежа', 'їжа', 'jedzenie', 'kuchnia', 'food'],
    halloween: ['хэллоуин', 'хеллоуин', 'гэлоўін', 'хелловін', 'halloween'],
    christmas: ['рождество', 'каляды', 'різдво', 'boże narodzenie', 'christmas'],
    unesco: ['юнеско', 'unesco'],
};

// Другие слова той же темы (#5535). Они сравниваются с целым словом запроса, а не
// ложатся в текст квеста, где совпадает и подстрока: «Сочи» находил бы «сочельник»,
// «Хель» — его середину, а «Чески-Крумлов» — «мистический».
const TAG_QUERY_WORDS: Record<string, string> = {
    mystic: 'мистический містычны містичний mistyczny',
    fairytale: 'сказочный казачны казковий bajkowy baśniowy',
    food: 'гастрономический гастранамічны гастрономічний gastronomiczny gastronomia',
    christmas: 'рождественский новогодний сочельник коляда колядки ёлка ёлки навагодні калядны куцця '
        + 'різдвяний новорічний святвечір святвечер ялинка wigilia święta świąteczny bożonarodzeniowy noworoczny '
        + 'sylwester sylwestra kolęda choinka xmas',
};

const MAX_FUZZY_EDITS_SHORT = 1;
const MAX_FUZZY_EDITS_LONG = 2;
const FUZZY_MIN_TOKEN = 4;
const FUZZY_LONG_TOKEN = 8;

/** Текст в поисковый скелет: нижний регистр, без диакритики, кириллица → латиница. */
export function normalizeQuestSearchText(text: string): string {
    let out = '';
    // «й» и «ї» — самостоятельные буквы: NFD разложил бы их в «и»/«і» с
    // диакритикой, и снятие диакритики слило бы «детей» с «детектив».
    const lower = text.toLowerCase().replace(/[йї]/g, (char) => CYRILLIC_TO_LATIN[char]);
    for (const char of lower.normalize('NFD').replace(/\p{M}/gu, '')) {
        out += CYRILLIC_TO_LATIN[char] ?? char;
    }
    for (const [pattern, replacement] of LATIN_FOLDS) out = out.replace(pattern, replacement);
    return out.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function stemQuestSearchToken(token: string): string {
    for (const ending of ENDINGS) {
        if (token.endsWith(ending) && token.length - ending.length >= MIN_STEM) {
            return token.slice(0, token.length - ending.length);
        }
    }
    return token;
}

// Корень слова темы: основа без хвоста окончания — «новогодняя» и «новогодний» → `novogodn`.
const themeRoot = (token: string) => stemQuestSearchToken(token).replace(/(?:[iy]m|[aeiouyj]+)$/, '');
// «Święta» узнаётся только целиком: корень у неё общий со «święty» (святой).
const TAG_QUERY_ENTRIES = Object.entries(TAG_QUERY_WORDS).flatMap(([tag, words]) =>
    normalizeQuestSearchText(words).split(' ').map((word) => ({ tag, word, root: word === 'svieta' ? word : themeRoot(word) })));

/**
 * Тема, которую называет слово запроса: «wigilie» и «рождественская» — `christmas`.
 * Короткий корень требует точного слова: «Ełk» — город, а не «ёлка». Недописанное
 * слово («сочел») узнаётся по началу — без снятия окончания: «казачий» не «казачны».
 */
function findQueryTag(token: string): string | undefined {
    const root = themeRoot(token);
    return TAG_QUERY_ENTRIES.find((entry) => entry.word === token
        || (root.length >= MIN_STEM && entry.root === root)
        || (token.length >= MIN_REVERSE_STEM && entry.word.startsWith(token) && entry.word.length - token.length <= MAX_QUERY_ENDING))?.tag;
}

/**
 * Расстояния Дамерау–Левенштейна (оптимальное выравнивание строк) от всей `a`
 * до каждого начала `b`: элемент `j` — расстояние до `b.slice(0, j)`.
 */
function prefixEditDistances(a: string, b: string): number[] {
    const rows = a.length + 1;
    const cols = b.length + 1;
    const d: number[][] = Array.from({ length: rows }, (_, i) => {
        const row = new Array<number>(cols).fill(0);
        row[0] = i;
        return row;
    });
    for (let j = 0; j < cols; j += 1) d[0][j] = j;
    for (let i = 1; i < rows; i += 1) {
        for (let j = 1; j < cols; j += 1) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            let value = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                value = Math.min(value, d[i - 2][j - 2] + 1);
            }
            d[i][j] = value;
        }
    }
    return d[rows - 1];
}

type QueryToken = { token: string; stem: string; /** Тема, которую называет слово (`TAG_QUERY_WORDS`). */ tag?: string };

type SearchDocument = {
    text: string;
    tokens: string[];
};

/** `attributes` — тот же квест без названия: город, страна, теги и слова темы. */
type QuestDocument = SearchDocument & { attributes: SearchDocument };

function buildDocument(parts: (string | undefined | null)[]): SearchDocument {
    const text = normalizeQuestSearchText(parts.filter(Boolean).join(' '));
    return { text, tokens: [...new Set(text.split(' ').filter(Boolean))] };
}

function buildQuestDocument(title: string, attributeParts: (string | undefined | null)[]): QuestDocument {
    const attributes = buildDocument(attributeParts);
    const { text, tokens } = buildDocument([title]);
    return { text: `${text} ${attributes.text}`, tokens: [...new Set([...tokens, ...attributes.tokens])], attributes };
}

function parseQuery(searchTerm: string): { text: string; tokens: QueryToken[] } {
    const text = normalizeQuestSearchText(searchTerm).replace(HOLIDAY_PHRASES, 'christmas');
    const tokens = text
        .split(' ')
        .filter((token) => token && !STOP_WORDS.has(token))
        .map((token) => ({ token, stem: stemQuestSearchToken(token), tag: findQueryTag(token) }));
    return { text, tokens };
}

function tokenMatchesStrict(query: QueryToken, doc: SearchDocument): boolean {
    // Слово темы ищется в тексте с начала слова: «ёлка» не находит «тарелка».
    if (query.tag ? doc.tokens.includes(query.tag) : doc.text.includes(query.token)) return true;
    return doc.tokens.some((token) => {
        if (token.startsWith(query.stem)) return true;
        const stem = stemQuestSearchToken(token);
        return stem.length >= MIN_REVERSE_STEM && query.token.startsWith(stem) && query.token.length - stem.length <= MAX_QUERY_ENDING;
    });
}

/** Число правок от слова запроса до слова квеста; `null` — вне допуска. */
function wordFuzzyDistance(query: QueryToken, word: string): number | null {
    const allowed = query.token.length >= FUZZY_LONG_TOKEN ? MAX_FUZZY_EDITS_LONG : MAX_FUZZY_EDITS_SHORT;
    let best: number | null = null;
    for (const candidate of new Set([query.token, query.stem])) {
        if (candidate.length < FUZZY_MIN_TOKEN) continue;
        // Слово квеста сравнивается своим началом той же длины (±1):
        // «грдно» ↔ «гродно», «гродн» ↔ «гродненский». Одна таблица правок
        // даёт расстояния до всех трёх начал сразу.
        const distances = prefixEditDistances(candidate, word.slice(0, candidate.length + 1));
        const from = Math.max(candidate.length - 1, FUZZY_MIN_TOKEN - 1);
        for (let length = from; length < distances.length; length += 1) {
            const distance = distances[length];
            if (distance <= allowed && (best === null || distance < best)) best = distance;
        }
    }
    return best;
}

/**
 * Наименьшее число правок до какого-либо слова документа; `null` — вне допуска.
 * Слова тегов, стран и городов повторяются в сотнях квестов, поэтому расстояние
 * считается один раз на слово за запрос (`memo`), а не на каждый квест.
 */
function tokenFuzzyDistance(query: QueryToken, doc: SearchDocument, memo: Map<string, number | null>): number | null {
    if (query.token.length < FUZZY_MIN_TOKEN) return null;
    let best: number | null = null;
    for (const word of doc.tokens) {
        let distance = memo.get(word);
        if (distance === undefined) {
            distance = wordFuzzyDistance(query, word);
            memo.set(word, distance);
        }
        if (distance !== null && (best === null || distance < best)) best = distance;
    }
    return best;
}

function matchesStrict(query: ReturnType<typeof parseQuery>, doc: SearchDocument): boolean {
    if (!query.tokens.length) return doc.text.includes(query.text);
    return query.tokens.every((token) => tokenMatchesStrict(token, doc));
}

function fuzzyScore(
    query: ReturnType<typeof parseQuery>,
    doc: SearchDocument,
    memos: Map<string, number | null>[],
): number | null {
    if (!query.tokens.length) return null;
    let total = 0;
    for (const [index, token] of query.tokens.entries()) {
        if (tokenMatchesStrict(token, doc)) continue;
        const distance = tokenFuzzyDistance(token, doc, memos[index]);
        if (distance === null) return null;
        total += distance;
    }
    return total;
}

/**
 * Вопрос фразой: наборы обязательных слов от строгого к мягкому, остальные слова
 * отбрасываются. Сначала обязательны все слова, известные хотя бы одному квесту,
 * затем только те, что называют признак квеста. Слово из одного лишь названия
 * случайно: «Sarajewo: tam, gdzie spotykają się…» не должен обнулять «gdzie
 * spotykają się wigilie» (#5535). Пусто — запрос не вопрос или известных слов нет.
 */
function parseKnownPhrases(query: ReturnType<typeof parseQuery>, documents: QuestDocument[]): ReturnType<typeof parseQuery>[] {
    if (!QUESTION_WORDS.has(query.tokens[0]?.token)) return [];
    const known = query.tokens.slice(1).filter((word) => word.token.length >= MIN_PHRASE_TOKEN && documents.some((doc) => tokenMatchesStrict(word, doc)));
    const attributes = known.filter((word) => documents.some((doc) => tokenMatchesStrict(word, doc.attributes)));
    return [known, attributes].filter((tokens) => tokens.length).map((tokens) => ({ text: query.text, tokens }));
}

export type QuestCatalogSearchResult<T extends QuestMeta> = {
    quests: T[];
    /** Точных совпадений нет: выдача — квесты, ближайшие по написанию или по известным словам вопроса. */
    approximate: boolean;
};

export type QuestCatalogSearch<T extends QuestMeta> = (searchTerm: string) => QuestCatalogSearchResult<T>;

/**
 * Поиск по каталогу целиком (#2198, #3239). Город квеста сверяется со всеми
 * его названиями, известными каталогу: у непереведённого квеста `cityName` —
 * русский источник, и «Kraków» ему приносит переведённый квест того же города.
 * Город определяется каноническим id (`buildCanonicalQuestCityIndex`), поэтому
 * одна запись под двумя `city_id` тоже ищется целиком.
 */
export function createQuestCatalogSearch<T extends QuestMeta>(
    quests: T[],
    canonicalCityIdById: Record<string, string>,
): QuestCatalogSearch<T> {
    const cityKey = (quest: QuestMeta) => canonicalCityIdById[quest.cityId] ?? quest.cityId;
    const namesByCity = new Map<string, Set<string>>();
    for (const quest of quests) {
        const names = namesByCity.get(cityKey(quest)) ?? new Set<string>();
        for (const name of [quest.cityName, quest.cityNameCanonical]) {
            if (name) names.add(name);
        }
        namesByCity.set(cityKey(quest), names);
    }
    const documents = quests.map((quest) => buildQuestDocument(quest.title, [
        quest.countryName,
        ...(namesByCity.get(cityKey(quest)) ?? []),
        ...(quest.tags || []),
        ...getQuestAgeSearchTerms(quest.tags),
        ...(quest.tags || []).flatMap((tag) => TAG_SEARCH_TERMS[normalizeQuestTag(tag)] ?? []),
        ...(isQuestForChildrenOrTeens(quest.tags) ? KIDS_TERMS : []),
        ...(isBikeQuest(quest.tags) ? BIKE_TERMS : []),
    ]));

    return (searchTerm) => {
        const query = parseQuery(searchTerm);
        if (!query.text) return { quests: [], approximate: false };
        const strict = quests.filter((_, index) => matchesStrict(query, documents[index]));
        if (strict.length) return { quests: strict, approximate: false };
        for (const phrase of parseKnownPhrases(query, documents)) {
            const related = quests.filter((_, index) => matchesStrict(phrase, documents[index]));
            if (related.length) return { quests: related, approximate: true };
        }
        const scored: { quest: T; score: number }[] = [];
        const memos = query.tokens.map(() => new Map<string, number | null>());
        quests.forEach((quest, index) => {
            const score = fuzzyScore(query, documents[index], memos);
            if (score !== null) scored.push({ quest, score });
        });
        // Сортировка стабильна: при равной близости сохраняется порядок каталога.
        scored.sort((a, b) => a.score - b.score);
        return { quests: scored.map(({ quest }) => quest), approximate: scored.length > 0 };
    };
}
