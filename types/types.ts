import type { CatalogMatchReason } from '@/utils/catalogMatchReason';

export type TravelPublicationStatus = 'draft' | 'pending_review' | 'approved' | 'published';
/** Формат статьи (#2699): `note` — короткая заметка о поездке, `full` — полная статья с маршрутом. */
export type TravelPublicationFormat = 'full' | 'note';
export type TravelModerationDecision = 'approved' | 'rejected';

export type TravelModerationMetadata = {
    moderation_decision?: TravelModerationDecision | null;
    moderation_decision_reason?: string;
    moderation_decided_at?: string | null;
}

// Типы для gallery и travelAddress
export type GalleryItem = string | {
    id: number;
    url: string;
    caption?: string;
    // Print-grade вариант (≥2500px) для PDF-книги; для старых фото бэк отдаёт == url (BE #307)
    print_url?: string;
    updated_at?: string;
}

// #709: серверный canonical rich-text — safe_html уже санитизирован бэком,
// клиент рендерит его без полного normalize+sanitize pipeline (дешёвый guard остаётся).
export type ServerRichTextBlock = {
    safe_html: string
    plain_text: string
}

export type ServerRichTextTocItem = {
    id: string
    level: number
    text: string
}

export type ServerRichText = {
    description?: (ServerRichTextBlock & { toc?: ServerRichTextTocItem[] }) | null
    plus?: ServerRichTextBlock | null
    minus?: ServerRichTextBlock | null
    recommendation?: ServerRichTextBlock | null
}

export type TravelAddressItem = string | {
    id: number;
    name: string;
    description?: string;
    place_description?: string;
    place_description_translations?: Partial<Record<import('@/i18n/config').SupportedLocale, string>>;
    coords?: string;
    lat?: number;
    lng?: number;
    categoryName?: string | { id?: number | string; name?: string };
    categories?: (number | string)[];
}

export type TravelMatchedPoint = { id: number; name: string; category_id: number }

// #715: backend media variants manifest в payload travel (media.cover/gallery/address_images).
// URL внутри относительные (`/travel-image/...?w=640&q=75&fit=cover`) — резолвятся
// через utils/travelMediaVariants. Поле опционально: старый payload его не содержит.
export type TravelMediaImage = {
    id: number
    alt?: string | null
    width?: number | null
    height?: number | null
    aspect_ratio?: number | null
    dominant_color?: string | null
    blurhash?: string | null
    lqip_url?: string | null
    // Имена вида thumb_160 / card_640 / hero_1920 / print_2500 / original.
    // Legacy-источник кандидатов: используется только когда готовых `srcset*`
    // в манифесте нет (#1203). Бэкенд планирует свернуть поле отдельным тикетом.
    variants?: Record<string, string> | null
    /**
     * Готовые источники из манифеста (#1202). URL идут w-only: ни `q=`, ни `fit=`
     * в них нет — сервер отдаёт один файл на ширину, кадрирование делает CSS.
     * Поэтому `*_cover` и `*_contain` различаются НАБОРОМ ступеней, а не
     * содержимым файлов, и объединение всех `srcset*` даёт полную лестницу
     * производных без мастера.
     */
    src?: string | null
    src_cover?: string | null
    src_contain?: string | null
    src_print?: string | null
    srcset?: string | null
    srcset_cover?: string | null
    srcset_contain?: string | null
    srcset_print?: string | null
    sizes_hint?: string | null
    sizes_hint_cover?: string | null
    sizes_hint_contain?: string | null
    sizes_hint_print?: string | null
    storage_policy?: string | null
    updated_at?: string | null
}

/** Семейство манифеста: упорядоченная галерея плюс продублированный первый кадр. */
export type TravelMediaGroup = {
    cover?: TravelMediaImage | null
    gallery?: TravelMediaImage[] | null
}

export type TravelMedia = {
    cover?: TravelMediaImage | null
    gallery?: TravelMediaImage[] | null
    address_images?: Record<string, TravelMediaImage> | null
    /**
     * #1256: манифест картинок ТЕЛА статьи — по одному элементу на каждый `<img>`
     * в `description`, в том же порядке. Сопоставляется с разметкой по ключу
     * изображения, а не по индексу: до `normalizeImgTags` в HTML успевают
     * появиться чужие `<img>` (instagram-фасады), и порядок перестаёт совпадать.
     *
     * Элемент без `srcset` — это класс, у которого готовых производных нет вовсе
     * (`uploads/**`, внешние картинки, legacy-цепочки weserv). Такой ключ идёт по
     * прежнему клиентскому пути, см. `articleBodyMedia.ts`.
     */
    article_body?: TravelMediaGroup | null
}

export type Travel = TravelModerationMetadata & {
    id: number
    slug: string

    name: string
    travel_image_thumb_url: string
    travel_image_thumb_small_url: string
    // Print-grade обложка (≥2500px) для PDF-книги; fallback на thumb если бэк не отдал (BE #307)
    travel_image_print_url?: string
    url: string
    youtube_link: string
    userName: string
    authorRank?: {
        level: number
        title: string
    } | null
    description: string
    seo_title?: string | null
    meta_description?: string | null
    recommendation: string
    plus: string
    minus: string
    // #709: canonical rich-text с бэка; отсутствует на старом payload
    rich_text?: ServerRichText | null
    cityName: string
    countryName: string
    countUnicIpView: string
    // Рейтинг путешествия
    rating?: number | null
    rating_count?: number
    user_rating?: number | null
    comment_count?: number | null
    comments_count?: number | null
    thread_id?: number | null
    comment_thread_id?: number | null
    // ✅ ИСПРАВЛЕНО: Поддержка обоих форматов для обратной совместимости
    gallery: GalleryItem[]
    travelAddress: TravelAddressItem[]
    matched_points?: readonly TravelMatchedPoint[]
    /** Fresh opt-in public lexical proof, not ranking attribution. */
    match_reason?: CatalogMatchReason
    /** Detail-only track-file count (#3435); absent in older/SSR-cached payloads. */
    route_track_files_count?: number
    /** Опубликованных занятий каталога игр, привязанных к статье (#4277); нет у старых и SSR-кэшированных ответов. */
    activities_count?: number
    // #715: backend media variants manifest; отсутствует на старом payload
    media?: TravelMedia | null
    userIds: string
    /**
     * #3326: не поле API. Серверный loader статьи ставит `false`, когда публичного
     * профиля автора с именем нет и `/user/<id>` отдаёт 404: ссылки на профиль нет.
     */
    authorProfileLinkable?: boolean
    year: string
    monthName: string
    /**
     * Author's visit day on the public article (#5307). `YYYY-MM-DD` or null;
     * a missing field is the same as null. Not `created_at`.
     */
    trip_date?: string | null
    /** Calendar month tags selected for the route. */
    month?: readonly number[]
    number_days: number
    /** Опорная точка списка (#2783). На старом payload и на детальной странице может не быть. */
    lat?: number | null
    lng?: number | null
    /** Public card and detail IDs (#4250). Older cached forms use string IDs. */
    companions?: readonly (number | string)[]
    transports?: readonly (number | string)[]
    coordsMeTravel?: Array<{
        id?: number | string
        lat: number
        lng: number
        categories?: (number | string)[]
        title?: string
        description?: string
        coord?: string
    }>

    // Опциональный скрин карты для PDF (data URL или абсолютный URL)
    mapImageUrl?: string

    countryCode: string
    /** Public detail country IDs, in the order of countryName and countryCode. */
    countries?: readonly (number | string)[]
    // Дополнительные поля, которые могут приходить из API
    user?: {
        id: number;
        name: string;
        first_name?: string;
        last_name?: string;
        avatar?: string;
    }
    created_at?: string
    updated_at?: string
    /** Точная дата публикации. Не дата похода (`created_at`). #3365 */
    published_at?: string | null
    /** true — `published_at` оценочная, в JSON-LD её не класть. #3365 */
    published_at_estimated?: boolean | null
    content_updated_at?: string | null
    /** Optional authoritative language of the returned authored title/body, not the app locale. */
    content_locale?: string | null
    has_verified_track?: boolean | null
    /** Проверенные сведения о доступе (#4414). Недоверенный JSON: читать через `readTravelAccessDecision`. */
    access_decision_v1?: unknown
    publish?: boolean | number | null
    moderation?: boolean | number | null
    publication_status?: TravelPublicationStatus | (string & {}) | null
    publication_format?: TravelPublicationFormat
    engagementStats?: {
        favoritesCount: number | null
        wishlistCount: number | null
        visitedCount: number | null
        plannedCount: number | null
    }
}

export type TravelCoords = {
    address?: string
    categoryName: string
    coord?: string
    lat: string
    lng: string
    travelImageThumbUrl: string
    travelImageLandscapeUrl?: string
    imageUrl?: string
    urlTravel: string
    articleUrl?: string
    // Grouped place DTO (#1567): канонический place_id и материалы места.
    placeId?: string | number
    sourceCount?: number
    primarySource?: import('@/api/mapPlaces').MapPlaceSource | null
}

export type TravelInfo = {
    name: string
    url: string
    publish: boolean
    moderation: boolean
    countryName: string
    travel_image_thumb_url: string
    travel_image_thumb_small_url: string
    slug: string
    id: number
}

export type TravelsMap = {
    [key: string]: TravelInfo
}

export type TravelsForMap = {
    [key: number]: TravelCoords
}

export type Travels = {
    data: Array<{
        id: number
        slug: string

        name: string
        travel_image_thumb_url: string
        travel_image_thumb_small_url: string
        url: string

        userName: string
        description: string
        cityName: string
        countryName: string
        countUnicIpView: string
    }>
    total: number
}

export type Articles = {
    data: Article[]
    total: number
}

export type Article = {
    id?: number
    slug?: string
    url?: string
    name: string
    description: string
    created_at?: string | null
    /** Editorially declared article language, when the API provides it. */
    content_locale?: string | null
    // #709: canonical rich-text с бэка; отсутствует на старом payload
    rich_text?: ServerRichText | null
    media?: TravelMedia | null
    article_image_thumb_url?: string
    article_image_thumb_small_url?: string
    article_type: ArticleType
    // Рейтинг статьи
    rating?: number | null
    rating_count?: number
    user_rating?: number | null
    userName?: string | null
    user_name?: string | null
    authorName?: string | null
    author_name?: string | null
    ownerName?: string | null
    owner_name?: string | null
    userId?: number | string | null
    user_id?: number | string | null
    authorId?: number | string | null
    author_id?: number | string | null
    ownerId?: number | string | null
    owner_id?: number | string | null
    userIds?: number | string | Array<number | string> | null
    user_ids?: number | string | Array<number | string> | null
    user?: {
        id?: number | string | null
        name?: string | null
        first_name?: string | null
        last_name?: string | null
        avatar?: string | null
    } | null
}

export type ArticleType = {
    id: number
    name: string
    status: number
    created_at: number
    updated_at: number
}

export type FilterDictionaryOption = {
    id: number
    name: string
}

export type FilterSortingOption = {
    id: string
    name: string
    sortBy: string
    sortOrder: 'asc' | 'desc'
}

export type FilterCountryOption = {
    country_id: number
    title_ru: string
    country_code?: string
}

/** Runtime contract of GET /api/getFiltersTravel/. */
export type FilterDictionaries = {
    categories: FilterDictionaryOption[]
    categoryTravelAddress: FilterDictionaryOption[]
    companions: FilterDictionaryOption[]
    complexity: FilterDictionaryOption[]
    month: FilterDictionaryOption[]
    over_nights_stay: FilterDictionaryOption[]
    sortings: FilterSortingOption[]
    transports: FilterDictionaryOption[]
    /** #3571/#3576: сырые пресеты быстрых чипов; разбирает каталог (`normalizeQuickFilters`). */
    quick_filters?: unknown[]
}

/** Filter dictionaries after merging the separately validated countries endpoint. */
export type Filters = FilterDictionaries & {
    countries: FilterCountryOption[]
}

/** User-selected filter values sent to search/list contracts. */
export type FilterSelectionState = {
    countries: string[]
    categories: string[]
    categoryTravelAddress: string[]
    companions: string[]
    complexity: string[]
    month: string[]
    over_nights_stay: string[]
    transports: string[]
    year: string
    user_id?: number
}

export type FeedbackData = {
    name: string
    email: string
    message: string
}

export type FiltersContextType = {
    filters: FilterSelectionState;
    updateFilters: (newFilters: Partial<FilterSelectionState>) => void;
}

export interface FormValues {
    username: string;
    email: string;
    password: string;
    confirmPassword: string;
}

export interface TravelFilters {
    countries: Array<{ country_id: string; title_ru: string }>;
    categories: Array<{ id: string; name: string }>;
    transports: Array<{ id: string; name: string }>;
    complexity: Array<{ id: string; name: string }>;
    companions: Array<{ id: string; name: string }>;
    over_nights_stay: Array<{ id: string; name: string }>;
    month: Array<{ id: string; name: string }>;
}


export interface TravelFormData extends TravelModerationMetadata {
    id?: string | null;
    slug?: string;
    name?: string;
    countries: string[];
    cities: string[];
    over_nights_stay: string[];
    complexity: string[];
    companions: string[];
    description?: string | null;
    plus?: string | null;
    minus?: string | null;
    recommendation?: string | null;
    /** SEO-описание страницы (#2885): до 160 знаков для сниппета, сервер хранит до 255 (`meta_description`). */
    meta_description?: string | null;
    youtube_link?: string | null;
    gallery?: GalleryItem[];
    categories: string[];
    countryIds: string[];
    travelAddressIds: string[];
    travelAddressCity: string[];
    travelAddressCountry: string[];
    travelAddressAdress: string[];
    travelAddressCategory: string[];
    coordsMeTravel: any[];
    thumbs200ForCollectionArr: string[];
    travelImageThumbUrlArr: string[];
    // Backend compatibility (legacy typo in serializer contract)
    travelImageThumbUrArr?: string[];
    travelImageAddress: string[];
    categoriesIds: string[];
    transports: string[];
    month: string[];
    year?: string;
    visitedDate?: string;
    budget?: string;
    number_peoples?: string;
    number_days?: string;
    visa: boolean;
    publish: boolean;
    moderation?: boolean;
    publication_status?: TravelPublicationStatus | (string & {}) | null;
    publication_format?: TravelPublicationFormat;
    place_request_id?: string;
    travel_image_thumb_url?: string | null;
    travel_image_thumb_small_url?: string | null;

}

export interface MarkerData {
    id: number | null; // Добавляем поле id
    lat: number;
    lng: number;
    country: number | null;
    address: string;
    categories: number[];
    image: string | null;
}
