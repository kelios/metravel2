// utils/travelFormNormalization.ts
// ✅ АРХИТЕКТУРА: Чистые функции нормализации данных формы путешествия
// Извлечены из hooks/useTravelFormData.ts для независимого тестирования и переиспользования

import { resolveTravelPublicationStatus } from '@/utils/travelPublicationStatus';
import type { TravelFormData } from '@/types/types';

export const DRAFT_PLACEHOLDER_PREFIX = '__draft_placeholder__';

// Live prod `travel_address.address` column is varchar(100); cap point addresses
// to fit it (see normalizeMarkersForSave). Load-bearing under a backend bug.
const MAX_POINT_ADDRESS_LENGTH = 100;

// Backend stores the point image in a Django ImageField whose column is
// varchar(100). On upsert it only strips the `/address-image/` prefix
// (`_normalize_coordinate_image`); any other URL (e.g. the travel cover on
// `/travel-image/`) is stored verbatim, so a long URL overflows the column and
// the WHOLE upsert crashes with a DataError ("данные не соответствуют
// ограничениям базы данных"), losing the save. Predict the backend-stored
// length and drop the image rather than send an overflowing value.
const MAX_POINT_IMAGE_STORED_LENGTH = 100;
const ADDRESS_IMAGE_MARKER = '/address-image/';

function predictBackendStoredImageLength(url: string): number {
    const path = url.replace(/[?#].*$/, '');
    const idx = path.indexOf(ADDRESS_IMAGE_MARKER);
    if (idx !== -1) return path.length - (idx + ADDRESS_IMAGE_MARKER.length);
    if (url.startsWith('address-image/')) return url.length - 'address-image/'.length;
    return url.length;
}

/** True when the backend can store `url` as a point image without overflowing the column. */
export function isStorablePointImage(url: string): boolean {
    return predictBackendStoredImageLength(url) <= MAX_POINT_IMAGE_STORED_LENGTH;
}
const DRAFT_NAME_PREFIX = `${DRAFT_PLACEHOLDER_PREFIX}name__`;

export function getDraftNamePlaceholder(): string {
    const suffix = Math.random().toString(36).slice(2, 8);
    return `${DRAFT_NAME_PREFIX}-${suffix}`;
}

/**
 * Проверяет, является ли значение локальным превью web/native.
 */
export function isLocalPreviewUrl(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    return /^(blob:|data:|file:|content:|ph:|assets-library:)/i.test(trimmed);
}

/**
 * Проверяет, является ли значение пустым изображением
 */
export function isEmptyImageValue(value: unknown): boolean {
    if (value == null) return true;
    if (typeof value !== 'string') return false;
    return value.trim().length === 0;
}

/**
 * Нормализует координату в строку с 6 знаками после запятой
 */
function normalizeCoord(value: any): string {
    const num = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(num)) return num.toFixed(6);
    return String(value ?? '');
}

// Допуск сопоставления координат (~1.1 м): сервер может вернуть lat/lng с иной
// точностью/округлением, чем локальный float из EXIF, поэтому строгое равенство
// llKey недостаточно для маркеров без id (новая точка «из фото»).
const COORD_MATCH_TOLERANCE = 1e-5;

function toFiniteNumber(value: unknown): number | null {
    const num = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(num) ? num : null;
}

/**
 * Объединяет серверные маркеры с текущими, сохраняя локальные изображения
 */
export function mergeMarkersPreserveImages(
    serverMarkers: any[],
    currentMarkers: any[]
): any[] {
    if (!Array.isArray(serverMarkers) || serverMarkers.length === 0) return currentMarkers;
    if (!Array.isArray(currentMarkers) || currentMarkers.length === 0) return serverMarkers;

    const makeIdKey = (m: any) => {
        const idRaw = m?.id != null ? String(m.id) : '';
        const id = idRaw && idRaw !== 'null' && idRaw !== 'undefined' ? idRaw : '';
        return id ? `id:${id}` : '';
    };

    const makeLlKey = (m: any) => {
        const lat = normalizeCoord(m?.lat);
        const lng = normalizeCoord(m?.lng);
        return `ll:${lat},${lng}`;
    };

    const currentById = new Map<string, any>();
    const currentByLl = new Map<string, any>();
    currentMarkers.forEach(m => {
        const idKey = makeIdKey(m);
        if (idKey) currentById.set(idKey, m);
        currentByLl.set(makeLlKey(m), m);
    });

    // Подбор по координатам с допуском — для новых точек (id==null), когда сервер
    // вернул чуть иначе округлённые lat/lng и строгий llKey не совпал.
    const findCurrentByApproxCoords = (m: any): any => {
        const lat = toFiniteNumber(m?.lat);
        const lng = toFiniteNumber(m?.lng);
        if (lat == null || lng == null) return null;
        let best: any = null;
        let bestDist = Infinity;
        currentMarkers.forEach(c => {
            const cLat = toFiniteNumber(c?.lat);
            const cLng = toFiniteNumber(c?.lng);
            if (cLat == null || cLng == null) return;
            const dist = Math.abs(cLat - lat) + Math.abs(cLng - lng);
            if (dist <= COORD_MATCH_TOLERANCE && dist < bestDist) {
                best = c;
                bestDist = dist;
            }
        });
        return best;
    };

    const matchedCurrent = new Set<any>();
    const merged = serverMarkers.map(m => {
        const idKey = makeIdKey(m);
        const llKey = makeLlKey(m);
        const current =
            (idKey ? currentById.get(idKey) : null) ??
            currentByLl.get(llKey) ??
            findCurrentByApproxCoords(m);
        if (!current) return m;
        matchedCurrent.add(current);

        const currentImage = current?.image;
        if (typeof currentImage === 'string' && isLocalPreviewUrl(currentImage)) {
            return { ...m, image: currentImage };
        }

        const serverImage = m?.image;
        if (isEmptyImageValue(serverImage)) {
            if (typeof currentImage === 'string' && currentImage.trim().length > 0) {
                return { ...m, image: currentImage };
            }
        }

        return m;
    });

    // Локальные маркеры, которых нет в ответе сервера (например, новая точка без
    // категории/фото, добавленная уже после старта запроса автосейва), не должны
    // теряться: иначе устаревший ответ затирает свежедобавленные точки. Дописываем
    // несопоставленные current-маркеры в хвост.
    const unmatchedCurrent = currentMarkers.filter(c => !matchedCurrent.has(c));
    return unmatchedCurrent.length > 0 ? [...merged, ...unmatchedCurrent] : merged;
}

/**
 * Гарантирует наличие обязательных полей для черновика.
 *
 * Пустой текст и сентинел черновика уходят в upsert как `null` при любом статусе
 * (#3507): сериализатор принимает `null`, а сентинел, однажды записанный, переживал
 * публикацию и попадал в текст статьи.
 */
export function ensureRequiredDraftFields(payload: TravelFormData): TravelFormData {
    const normalized: TravelFormData = { ...payload };

    const arrayFields: Array<keyof TravelFormData> = [
        'categories', 'transports', 'month', 'complexity',
        'companions', 'over_nights_stay', 'countries',
        'thumbs200ForCollectionArr', 'travelImageThumbUrlArr', 'travelImageThumbUrArr', 'travelImageAddress',
    ];
    const stringFields: Array<keyof TravelFormData> = [
        'minus', 'plus', 'recommendation', 'description', 'youtube_link',
    ];
    const booleanFields: Array<keyof TravelFormData> = ['publish', 'visa', 'moderation'];

    arrayFields.forEach(field => {
        if (!Array.isArray(normalized[field])) {
            (normalized as any)[field] = [];
        }
    });

    booleanFields.forEach(field => {
        const value = normalized[field];
        if (typeof value !== 'boolean') {
            const valueAny: any = value;
            if (valueAny === 'false' || valueAny === '0' || valueAny === 0) {
                (normalized as any)[field] = false;
            } else if (valueAny === 'true' || valueAny === '1' || valueAny === 1) {
                (normalized as any)[field] = true;
            } else {
                (normalized as any)[field] = Boolean(value);
            }
        }
    });

    const isDraft = resolveTravelPublicationStatus(normalized) === 'draft';
    const normalizedName = typeof normalized.name === 'string' ? normalized.name.trim() : '';

    if (isDraft && normalizedName.length < 3) {
        normalized.name = getDraftNamePlaceholder() as any;
    }

    const record = normalized as unknown as Record<string, unknown>;
    stringFields.forEach(field => {
        const value = record[field];
        if (value == null || (typeof value === 'string' && isBlankOrDraftPlaceholderText(value))) {
            record[field] = null;
        }
    });

    return normalized;
}

export function isBlankOrDraftPlaceholderText(value: string): boolean {
    const trimmed = value.trim();
    return trimmed.length === 0 || trimmed.startsWith(DRAFT_PLACEHOLDER_PREFIX);
}

/**
 * Заменяет плейсхолдеры черновика на пустые строки для отображения в UI
 */
export function normalizeDraftPlaceholders(payload: TravelFormData): TravelFormData {
    const normalized: TravelFormData = { ...payload };
    // Ответ сохранения тоже несёт запись о доступе (#4356). Ею владеет сервер, в форме и черновике её нет.
    delete (normalized as TravelFormData & { access_decision_v1?: unknown }).access_decision_v1;
    const stringFields: Array<keyof TravelFormData> = [
        'minus', 'plus', 'recommendation', 'description', 'youtube_link',
    ];

    if (typeof normalized.name === 'string' && normalized.name.startsWith(DRAFT_NAME_PREFIX)) {
        normalized.name = '' as any;
    }

    stringFields.forEach(field => {
        const value = normalized[field];
        if (typeof value === 'string' && value.startsWith(DRAFT_PLACEHOLDER_PREFIX)) {
            (normalized as any)[field] = '';
            return;
        }
        if (typeof value === 'string' && value.trim().length === 0) {
            (normalized as any)[field] = '';
        }
    });

    return normalized;
}

/**
 * Проверяет, является ли значение плейсхолдером черновика
 */
export function isDraftPlaceholder(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    return value.trim() === DRAFT_PLACEHOLDER_PREFIX;
}

// Редактируемые пользователем поля контента. Серверные echo-поля (gallery, media,
// title/url, thumbs, счётчики) сюда НЕ входят: они приходят из ответа upsert и
// остаются заполненными даже у полностью пустой формы.
const EDITABLE_CONTENT_TEXT_FIELDS: Array<keyof TravelFormData> = [
    'name', 'description', 'plus', 'minus', 'recommendation',
    'youtube_link', 'year', 'budget', 'number_days', 'number_peoples',
];
const EDITABLE_CONTENT_LIST_FIELDS: Array<keyof TravelFormData> = [
    'categories', 'transports', 'month', 'complexity', 'companions',
    'over_nights_stay', 'countries', 'cities', 'coordsMeTravel',
];

const isBlankContentString = (value: unknown): boolean => {
    if (value == null) return true;
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    return trimmed.length === 0
        || trimmed === DRAFT_PLACEHOLDER_PREFIX
        || trimmed.startsWith(DRAFT_NAME_PREFIX);
};

/**
 * True, когда в payload не осталось НИ ОДНОГО редактируемого поля контента —
 * форма равна `getEmptyFormData` (в т.ч. после подстановки draft-плейсхолдеров).
 *
 * Инцидент 2026-07-21 (travel 641): автосейв ушёл с непрогидратированной пустой
 * формой, у которой уже был id, а `PUT /travels/upsert/` — full-replace, поэтому
 * опубликованная статья потеряла текст, точки и все фильтры. Такой payload не
 * несёт данных ни в одном сценарии, поэтому у существующей записи его блокируем.
 */
export function isBlankTravelContent(data: TravelFormData): boolean {
    const record = data as unknown as Record<string, unknown>;

    const hasText = EDITABLE_CONTENT_TEXT_FIELDS.some((field) => !isBlankContentString(record[field as string]));
    if (hasText) return false;

    const hasList = EDITABLE_CONTENT_LIST_FIELDS.some((field) => {
        const value = record[field as string];
        return Array.isArray(value) && value.length > 0;
    });
    if (hasList) return false;

    return true;
}

// --- Helpers for applySavedData: keep local value when server returns empty/nil ---

type KeepMode = 'emptyString' | 'nil' | 'emptyArray' | 'nilArray' | 'missingImageUrl';

/**
 * Универсальный хелпер: сохраняет текущее значение поля, если сервер вернул "пустое".
 * Заменяет 5 отдельных keepCurrentIfServer* функций.
 */
export function keepCurrentField<T extends Record<string, any>>(
    target: T,
    current: T,
    key: keyof T,
    mode: KeepMode,
): void {
    const sv = target[key];
    const cv = current[key];

    switch (mode) {
        case 'emptyString':
            if (typeof sv === 'string' && sv.trim().length === 0) {
                if (typeof cv === 'string' && cv.trim().length > 0) {
                    (target as any)[key] = cv;
                }
            }
            break;
        case 'nil':
            if (sv == null) {
                if (typeof cv === 'string' && cv.trim().length > 0) {
                    (target as any)[key] = cv;
                }
            }
            break;
        case 'emptyArray':
            if (Array.isArray(sv) && sv.length === 0) {
                if (Array.isArray(cv) && cv.length > 0) {
                    (target as any)[key] = cv;
                }
            }
            break;
        case 'nilArray':
            if (sv == null) {
                if (Array.isArray(cv) && cv.length > 0) {
                    (target as any)[key] = cv;
                }
            }
            break;
        case 'missingImageUrl':
            if (sv == null || (typeof sv === 'string' && sv.trim().length === 0)) {
                if (typeof cv === 'string' && cv.trim().length > 0) {
                    (target as any)[key] = cv;
                }
            }
            break;
    }
}

// --- Helpers for cleanAndSave: pure data normalization before sending to server ---

const NULLABLE_STRING_FIELDS: Array<keyof TravelFormData> = [
    'name', 'budget', 'year', 'number_peoples', 'number_days',
    'minus', 'plus', 'recommendation', 'description', 'youtube_link',
];

/**
 * Нормализует nullable строковые поля (backend ожидает строки, null ломает черновики).
 */
export function normalizeNullableStrings(data: TravelFormData): TravelFormData {
    const result = { ...data };
    NULLABLE_STRING_FIELDS.forEach((key) => {
        if ((result as any)[key] == null) {
            (result as any)[key] = '';
        }
    });
    return result;
}

/**
 * Нормализует маркеры для отправки на сервер:
 * - числовые categories
 * - image: отправляем только валидный серверный URL самой точки; чужую картинку
 *   вместо отсутствующей НЕ подставляем (#1182)
 * - id: сохраняем ключ id, потому что некоторые backend-сериализаторы
 *   требуют его даже для новых точек внутри существующего маршрута
 */
export function normalizeMarkersForSave(markers: any[]): any[] {
    if (!Array.isArray(markers)) return [];

    return markers.map((m: any) => {
        const { image, id, address, ...rest } = m ?? {};
        const hasImageKey = m != null && typeof m === 'object' && 'image' in m;
        const imageValue = typeof image === 'string' ? image.trim() : '';
        const categories = Array.isArray(m?.categories)
            ? m.categories.map((c: any) => Number(c)).filter((n: number) => Number.isFinite(n))
            : [];

        const normalized: Record<string, unknown> = {
            ...rest,
            // Load-bearing guard under a backend bug: prod `travel_address.address`
            // column is still varchar(100) (model declares 255, migration not applied
            // on prod), so a long reverse-geocoder display_name overflows the column
            // and the upsert crashes with 500 (DataError), losing the whole save.
            // Cap the address to fit the live column. Remove/raise to 255 only once the
            // backend column widening is deployed and verified (board ticket).
            address: typeof address === 'string' ? address.trim().slice(0, MAX_POINT_ADDRESS_LENGTH) : address,
            categories,
        };

        if (id == null) {
            normalized.id = null;
        } else if (String(id).trim() !== '') {
            normalized.id = id;
        }

        // Preserve marker image when it is already a valid server URL — but only
        // if the backend can store it without overflowing the varchar(100) column
        // (see isStorablePointImage). A persisted `/travel-image/` cover URL is
        // long and non-normalizable → would crash the whole upsert.
        if (
            imageValue &&
            imageValue.length > 0 &&
            !isLocalPreviewUrl(imageValue) &&
            isStorablePointImage(imageValue)
        ) {
            normalized.image = imageValue;
        } else if (hasImageKey && !isLocalPreviewUrl(imageValue) && isEmptyImageValue(image)) {
            // #1182: у точки НЕТ своего фото. Раньше сюда подставлялась чужая
            // картинка (обложка маршрута / первое фото галереи / og-default.png).
            // Бэк кладёт такой абсолютный URL в поле-ключ как есть
            // (`_normalize_coordinate_image` снимает только префикс
            // `/address-image/`) и потом отдаёт `/address-image/<весь URL>` —
            // гарантированный 404 на каждую отрисовку и запись в images_missing.
            // Пустая строка = явная очистка: точка без фото и остаётся без фото,
            // клиент рисует нейтральный плейсхолдер.
            normalized.image = '';
        }
        // Локальное превью (blob:/file:/content:) и переполняющий колонку URL
        // ключ `image` не отправляют вовсе: на апдейте бэк трогает поле только
        // при `'image' in coord`, поэтому уже загруженное фото точки уцелеет,
        // пока догружается новое.

        return normalized;
    });
}

/**
 * Фильтрует галерею: убирает пустые и локальные превью.
 */
export function normalizeGalleryForSave(gallery: any[] | undefined): any[] | undefined {
    if (!Array.isArray(gallery)) return undefined;
    return gallery.flatMap((item: any) => {
        if (typeof item === 'string') {
            const value = item.trim();
            if (value.length > 0 && !isLocalPreviewUrl(value)) {
                const normalizedItem: Record<string, unknown> = { url: value };
                const parsedId = extractImageIdFromUrl(value);
                if (parsedId != null) {
                    normalizedItem.id = parsedId;
                }
                return [normalizedItem];
            }
            return [];
        }
        if (item && typeof item === 'object') {
            const url = typeof item.url === 'string' ? item.url.trim() : '';
            if (url.length > 0 && !isLocalPreviewUrl(url)) {
                const normalizedItem: Record<string, unknown> = { url };
                if (item.id != null && String(item.id).trim() !== '') {
                    normalizedItem.id = item.id;
                } else {
                    const parsedId = extractImageIdFromUrl(url);
                    if (parsedId != null) {
                        normalizedItem.id = parsedId;
                    }
                }
                if (typeof item.caption === 'string') {
                    normalizedItem.caption = item.caption.slice(0, 500);
                }
                return [normalizedItem];
            }
            return [];
        }
        return [];
    });
}

/**
 * Извлекает integer id изображения из URL медиа.
 */
function extractImageIdFromUrl(url: string): number | null {
    if (typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!trimmed) return null;

    const patterns = [
        /(?:^|\/)gallery\/(\d+)(?:\/|$)/i,
        /(?:^|\/)travel-image\/(\d+)(?:\/|$)/i,
        /(?:^|\/)travel-description-image\/(\d+)(?:\/|$)/i,
        /(?:^|\/)address-image\/(\d+)(?:\/|$)/i,
    ];

    for (const pattern of patterns) {
        const match = trimmed.match(pattern);
        const value = match?.[1];
        if (!value) continue;
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    return null;
}

/**
 * Возвращает массив integer id изображений из нормализованной галереи.
 */
export function normalizeGalleryImageIdsForSave(gallery: any[] | undefined): number[] {
    if (!Array.isArray(gallery)) return [];
    return gallery
        .map((item: any) => {
            const rawId = item?.id;
            const parsed = typeof rawId === 'number' ? rawId : Number(rawId);
            return Number.isFinite(parsed) ? parsed : null;
        })
        .filter((value): value is number => Number.isFinite(value));
}

/**
 * Санитизирует URL обложки: null если локальный превью.
 */
export function sanitizeCoverUrl(url: string | null | undefined): string | null {
    return isLocalPreviewUrl(url) ? null : (url ?? null);
}

/**
 * Фильтрует payload, оставляя только разрешённые ключи для API.
 */
export function filterAllowedKeys(
    data: Record<string, any>,
    baseKeys: string[],
): Partial<TravelFormData> {
    const allowedKeys = new Set<string>([
        ...baseKeys,
        'slug',
        'travel_image_thumb_url',
        'travel_image_thumb_small_url',
    ]);
    return Object.fromEntries(
        Object.entries(data).filter(([key]) => allowedKeys.has(key))
    ) as Partial<TravelFormData>;
}

// --- Helper for handleManualSave: merge override with current snapshot ---

const MERGE_STRING_FIELDS: Array<keyof TravelFormData> = [
    'name', 'description', 'plus', 'minus', 'recommendation', 'youtube_link',
];
const MERGE_ARRAY_FIELDS: Array<keyof TravelFormData> = [
    'categories', 'transports', 'complexity', 'companions', 'over_nights_stay', 'month', 'countries',
];

/**
 * Объединяет override с текущим snapshot, сохраняя пользовательский ввод
 * когда override содержит пустые/null/placeholder значения.
 */
export function mergeOverridePreservingUserInput(
    current: TravelFormData,
    override: TravelFormData,
): TravelFormData {
    const merged: any = { ...current, ...override };

    MERGE_STRING_FIELDS.forEach((key) => {
        const o = (override as any)[key];
        const c = (current as any)[key];
        if (o == null) {
            if (c != null) merged[key] = c;
            return;
        }
        if (isDraftPlaceholder(o)) {
            if (typeof c === 'string' && c.trim().length > 0 && !isDraftPlaceholder(c)) {
                merged[key] = c;
            }
            return;
        }
        if (typeof o === 'string' && o.trim().length === 0) {
            if (typeof c === 'string' && c.trim().length > 0) {
                merged[key] = c;
            }
        }
    });

    MERGE_ARRAY_FIELDS.forEach((key) => {
        const o = (override as any)[key];
        const c = (current as any)[key];
        if (Array.isArray(o) && o.length === 0) {
            if (Array.isArray(c) && c.length > 0) {
                merged[key] = c;
            }
        }
    });

    return merged as TravelFormData;
}
