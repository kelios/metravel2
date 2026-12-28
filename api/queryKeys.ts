import { DEFAULT_LOCALE, type SupportedLocale } from '@/i18n/config';

// Profile routes supply strings while article payloads supply numbers for the same target.
const achievementTargetId = (id: string | number | null | undefined) =>
  id == null ? id : String(id);

const placeRequestDetailKey = (id: string | null) => ['place-requests', 'detail', id] as const;

export const queryKeys = {
  travel: (slugOrId: string | number) => ['travel', slugOrId] as const,
  travelAll: () => ['travel'] as const,
  travels: () => ['travels'] as const,
  // All author grids share collection invalidation, but never identity or filters.
  authorTravels: (
    owner: string | number | null | undefined,
    userId: string | number | null | undefined,
    options: {
      perPage: number;
      includeDrafts: boolean;
      publicationStatus?: readonly string[];
      query?: string;
      sort?: 'updated_desc';
    },
  ) => [
    'travels', 'author',
    owner == null ? null : String(owner).trim() || null,
    userId == null ? null : String(userId).trim() || null,
    {
      perPage: options.perPage,
      includeDrafts: options.includeDrafts,
      publicationStatus: [...new Set(options.publicationStatus ?? [])].sort(),
      ...(options.query?.trim() ? { query: options.query.trim() } : {}),
      ...(options.sort ? { sort: options.sort } : {}),
    },
  ] as const,
  randomTravels: () => ['random-travels'] as const,
  travelsNear: (travelId: number) => ['travels-near', travelId] as const,
  /** Смысловой подбор (#2459): похожие материалы и поиск по описанию через metravel-assist. */
  /** Префикс всех подборов одного источника: по нему сайдбар статьи ждёт ответа (#2459). */
  aiSimilarSource: (type: 'travel' | 'quest', id: number) => ['ai-similar', type, id] as const,
  aiSimilar: (type: 'travel' | 'quest', id: number, locale: string, resultType: string) =>
    ['ai-similar', type, id, locale, resultType] as const,
  aiSearch: (q: string, locale: string) => ['ai-search', q, locale] as const,
  // #2911: отпечаток точек маршрута (lat/lng до 3 знаков), а не сами точки — ключ короткий и стабильный.
  aiNearRoute: (pointsKey: string, locale: string) => ['ai-near-route', pointsKey, locale] as const,
  /** Подсказка словарных значений визарда по тексту описания (#2886): ключ — отпечаток текста, не сам текст. */
  aiTagSuggestions: (textKey: string, locale: string) => ['ai-tag-suggestions', textKey, locale] as const,
  travelsNearMap: (
    travelId: number | null,
    origin: { lat: number; lng: number } | null,
    travelIds: readonly number[],
  ) => ['travels-near-map', travelId, origin, travelIds] as const,
  travelsPopular: () => ['travels-popular'] as const,
  travelRouteFiles: (travelId: string | number) => ['travel-route-files', travelId] as const,
  travelsOfMonth: (countryId?: number) => countryId === undefined
    ? ['travelsOfMonth'] as const
    : ['travelsOfMonth', countryId] as const,
  // Справочники живут в общем кэше api/miscOptimized, у React Query остались
  // только ключи, которые кто-то реально читает: filters() — PointList визарда,
  // filterOptions() — каталог и рулетка. countriesForSearch() — лёгкий
  // словарь стран для карточек главной без загрузки остальных фильтров.
  filters: (locale: SupportedLocale = DEFAULT_LOCALE) => ['filters', locale] as const,
  filterOptions: (locale: SupportedLocale = DEFAULT_LOCALE) => ['filter-options', locale] as const,
  countriesForSearch: () => ['countries-for-search'] as const,
  travelFacets: (search: string, params: Record<string, unknown>) =>
    ['travel-facets', search, params] as const,
  // #3161: коллекция «Моих точек» = лёгкие пины всех точек владельца одним
  // запросом (`fields=pins`); общий ключ с ♥-тогглом карты и мастером travel.
  userPointsAll: (userId: string | null) => ['userPointsAll', userId] as const,
  // Серверный поиск по пинам (`search=`): имя/адрес/заметки/категория живут
  // только на сервере, пины их не несут. Отдельный корень — не персистится.
  userPointsSearch: (userId: string | null, query: string) =>
    ['userPointsSearch', userId, query] as const,
  /** Все результаты поиска владельца — инвалидация после мутаций и импорта. */
  userPointsSearchAll: (userId: string | null) => ['userPointsSearch', userId] as const,
  myTravelsCount: (userId: string | number | null | undefined) =>
    ['my-travels-count', userId] as const,
  exportMyTravelsCount: (userId: string | number | null | undefined) =>
    ['export-my-travels-count', userId] as const,
  // #2357: серверная полная книга — личные данные владельца, владелец в ключе.
  fullBookExportCapabilities: (owner: string | null) =>
    ['full-book-export', owner, 'capabilities'] as const,
  fullBookExportLatestJob: (owner: string | null) =>
    ['full-book-export', owner, 'latest-job'] as const,
  fullBookExportJob: (owner: string | null, jobId: string) =>
    ['full-book-export', owner, 'job', jobId] as const,
  travelUserRating: (travelId: number | undefined) =>
    ['travelUserRating', travelId] as const,
  // Личный отзыв принадлежит аккаунту, а не устройству: при logout/login
  // соседние пользователи не должны делить thank-you state и префилл.
  questUserReview: (userId: string | null, questId: number | undefined, sessionKey: string | null) =>
    // A null cached under the old visibility-filtered read is not absence.
    ['questUserReview', userId, questId, sessionKey, 'conditional-create-v1'] as const,
  homePopularTravels: () => ['home-popular-travels'] as const,
  rouletteTravelFacets: (params: Record<string, unknown>) =>
    ['roulette-travel-facets', params] as const,
  travelsForMap: (params: Record<string, unknown>, perPage: number) =>
    ['travelsForMap', params, { perPage }] as const,
  travelsForMapAll: () => ['travelsForMap'] as const,
  travelsForMapRoute: (params: Record<string, unknown>) =>
    ['travelsForMapRoute', params] as const,
  travelsForMapRouteAll: () => ['travelsForMapRoute'] as const,
  mapClusters: (params: Record<string, unknown>) => ['mapClusters', params] as const,
  /** Время в пути OSRM «откуда → куда» (#3135): карточка и попап делят один запрос. */
  driveInfo: (fromKey: string, toKey: string) => ['drive-info', fromKey, toKey] as const,
  mapClustersAll: () => ['mapClusters'] as const,
  // Ленивые материалы места (#1571): ключ по placeKey — один запрос на place
  // на cache lifetime, повторное открытие карточки идёт из кэша.
  mapPlaceSources: (placeKey: string) => ['map-place-sources', placeKey] as const,
  mapPlaceSourcesAll: () => ['map-place-sources'] as const,
  mapExactPointSource: (viewerId: string | null, anchorPointId?: number, sourcePointId?: number) =>
    ['map-exact-point-source', viewerId, anchorPointId, sourcePointId] as const,
  mapExactPointSourceAll: () => ['map-exact-point-source'] as const,
  placeRequests: (locale: SupportedLocale) => ['place-requests', 'collection', 'by', locale] as const,
  placeRequestDetail: placeRequestDetailKey,
  placeRequest: (id: string | null, locale: SupportedLocale) => [...placeRequestDetailKey(id), locale] as const,
  // Каталог мест (#2184): список и его проекции под одним корнем. Проекции
  // («объём без категорий» — итог и фасеты, счётчики подборок) заполняются из
  // ответа списка, а не отдельными запросами: screens/tabs/usePlacesCatalogQueries.ts.
  placesCatalogAll: () => ['places-catalog'] as const,
  placesCatalogList: (params: Record<string, unknown>) =>
    ['places-catalog', 'list', params] as const,
  placesCatalogScope: (params: Record<string, unknown>) =>
    ['places-catalog', 'scope', params] as const,
  placesCatalogCollectionCounts: (params: Record<string, unknown>) =>
    ['places-catalog', 'collection-counts', params] as const,
  articles: (params: { page: number; itemsPerPage: number; user_id?: string }) =>
    ['articles', params] as const,
  // Язык ответа геокодера зависит от локали интерфейса (#1742/#1782), поэтому
  // локаль входит в ключ: иначе кэш отдал бы чужой язык подсказок. Общий для
  // поиска места статьи и города карты (#1819).
  // #4118: подсказки адресов планировщика идут через свой шлюз
  // `POST /api/routing/address-search/` (#4320), а не через Nominatim.
  // #4449: режим (`suggest` — Photon на лету, `search` — Nominatim по Enter) и
  // округлённый центр смещения выдачи входят в ключ: ответы разных режимов и
  // центров разные. Повтор того же текста в том же режиме отдаёт кэш.
  routingAddressSearch: (
    text: string,
    locale: string,
    mode: 'suggest' | 'search' = 'suggest',
    focus: { lat: number; lng: number } | null = null,
  ) => ['routing-address-search', locale, mode, text, focus ? `${focus.lat},${focus.lng}` : null] as const,
  reverseGeocode: (lat: number, lng: number, locale: string) =>
    ['reverse-geocode', locale, lat, lng] as const,
  // #2132: `terms_accepted_current` из `/user/me/` для экрана повторного согласия.
  termsAcceptedCurrent: (userId: string | null) => ['terms-accepted-current', userId] as const,
  mySubscriptions: (userId: string | null) => ['my-subscriptions', userId] as const,
  compactSocialPage: (userId: string | null, kind: 'subscriptions' | 'subscribers') =>
    ['compact-social-page', userId, kind] as const,
  subscriptionStatus: (viewerId: string | null, targetUserId: number | null) =>
    ['subscription-status', viewerId, targetUserId] as const,
  // Подписка email аккаунта на рассылку (#2318): «Прислать на почту» вместо формы.
  emailSubscriptionStatus: (userId: string | null) => ['email-subscription-status', userId] as const,
  mySubscribers: (userId: string | null) => ['my-subscribers', userId] as const,
  userTravels: (userId: string | number | null | undefined) => ['user-travels', userId] as const,
  userProfile: (id: string | number | null | undefined, suffix?: unknown) =>
    (suffix === undefined
      ? (['user-profile', id] as const)
      : (['user-profile', id, suffix] as const)),
  userCountryProgress: (userId: string | number | null | undefined) =>
    ['user-country-progress', userId] as const,
  // Пользовательские коллекции серверного стейта (FE-ARCH D1 #994).
  // Scoped по userId для identity-isolation: гость (null) ↔ userA ↔ userB
  // не делят кэш; смена пользователя = другой ключ, а не «протекающие» данные.
  favorites: (userId: string | null) => ['favorites', userId] as const,
  recommendations: (userId: string | null) => ['recommendations', userId] as const,
  viewHistory: (userId: string | null) => ['view-history', userId] as const,
  settingsDataSummary: (owner: string | null, kind: 'favorite-travels' | 'history') => ['settings-data-summary', owner, kind] as const,
  travelStatus: (userId: string | null) => ['travel-status', userId] as const,
  travelStatusAuthored: (userId: string | null) =>
    ['travel-status', userId, 'authored'] as const,
  // Детализация «кто и какой маршрут» по метрике автора (#1192). Автор всегда —
  // текущий пользователь, поэтому ключ scoped по userId, как остальные личные коллекции.
  authorEngagementDetails: (userId: string | null, metric: string) =>
    ['author-engagement', userId, metric] as const,
  // Контент квестов приходит на языке интерфейса (#2197): локаль — ПОСЛЕДНИЙ
  // элемент каждого контентного ключа квестов, поэтому смена языка даёт новый
  // ключ, а префиксы без локали (`questBundles`, `questBundleAllLocales`,
  // `questsCatalogAllLocales`, `quests`) накрывают копии на всех языках —
  // отметка «Пройден», сброс и смена identity обязаны дойти до каждой.
  questBundles: () => ['quest-bundle'] as const,
  questBundleAllLocales: (slug: string | null | undefined) => ['quest-bundle', slug] as const,
  questBundle: (slug: string | null | undefined, locale: string) => ['quest-bundle', slug, locale] as const,
  questServing: (cityId: number | undefined, slug: string, locale: string) =>
    ['quest-serving', cityId, slug, locale] as const,
  // Корень всех списков квестов: каталог, промо-срез, компактный каталог.
  // Сам по себе данных не адресует — только префикс инвалидации.
  quests: () => ['quests'] as const,
  questsCatalogAllLocales: () => ['quests', 'catalog'] as const,
  questsCatalog: (locale: string) => ['quests', 'catalog', locale] as const,
  // Классификация квестов одного города: теги для замыкания кольцевого
  // маршрута и запасная обложка. Бандл их не отдаёт, а полный каталог ради
  // двух полей не загружается (#1992). Ключ адресный по городу и намеренно
  // НЕ живёт под префиксом quests(): это ограниченный список одного города,
  // и инвалидация каталога его не касается.
  questCityClassification: (cityId: number | undefined, locale: string) =>
    ['quest-city-classification', cityId, locale] as const,
  questArticleCityLabels: (cityId: number, locale: string) => ['quest-article-city-labels', cityId, locale] as const,
  // Срез каталога для промо-блоков (главная): отдельный ключ, чтобы пара
  // карточек не тянула весь список квестов. Префикс общий с quests(), поэтому
  // инвалидация каталога подхватывает и его.
  questsPreview: (limit: number, locale: string) => ['quests', 'preview', limit, locale] as const,
  // Число разных людей, прошедших хотя бы один квест (#2760/#2761). Без локали:
  // это одно число на всех языках; префикс quests() обновляет его вместе с каталогом.
  questsStats: () => ['quests', 'stats'] as const,
  questReviews: (questId: string | undefined) => ['quest', questId, 'reviews'] as const,
  travelsForQuest: (searchTerm: string) => ['travels-for-quest', searchTerm] as const,
  questsNearLocation: (loc: string, locale: string) => ['quests-near-location', loc, locale] as const,
  // Карточки превью показывают личный статус прохождения.
  siteSearchQuestPreview: (query: string, userId: string | null, locale: string) =>
    ['quests', 'site-search-preview', query, userId, locale] as const,
  // Под корнем каталога мест: его инвалидация чистит и эту выборку.
  siteSearchPlaces: (query: string) => ['places-catalog', 'site-search', query] as const,
  // #1484: компактный каталог для коллекции города и блока «следующий квест».
  // Префикс общий с quests(), чтобы инвалидация каталога чистила и его.
  questsCompactCatalogAllLocales: (userId: string | null) => ['quests', 'compact-catalog', userId] as const,
  questsCompactCatalog: (userId: string | null, locale: string) =>
    ['quests', 'compact-catalog', userId, locale] as const,
  // Прохождения текущего пользователя: дешёвый гейт перед каталогом (#1484).
  questProgressAll: (userId: string | null) => ['quest-progress', userId] as const,
  unfinishedQuest: (userId: string, generation: string, locale: string) =>
    ['quest-progress', userId, 'unfinished', generation, locale] as const,
  travelsNearLocation: (loc: string) => ['travels-near-location', loc] as const,
  articleRating: (articleId: number | undefined, isAuthenticated: boolean) =>
    ['articleRating', articleId, isAuthenticated] as const,
  placeRating: (placeId: string | number | undefined, owner: string | null, sessionKey: string | null) =>
    ['placeRating', placeId == null ? undefined : String(placeId), owner, sessionKey] as const,
  placeCommentsAll: () => ['place-comments'] as const,
  placeComments: (owner: string | null, pointId: number) =>
    [...queryKeys.placeCommentsAll(), owner, pointId] as const,
  article: (articleIdOrSlug: number | string | undefined) => ['article', articleIdOrSlug] as const,
  stravaStatus: (userId: string | null) => ['strava', 'status', userId] as const,
  stravaActivitiesRoot: () => ['strava', 'activities'] as const,
  stravaActivities: (userId: string | null, params: Record<string, unknown>) =>
    ['strava', 'activities', userId, params] as const,
  stravaActivity: (userId: string | null, activityId: string | number | null | undefined) =>
    ['strava', 'activity', userId, activityId] as const,
  // Адвент-календарь (#2867, #2868): конфиг публичный, прогресс и итоги — личные.
  adventCampaign: (year: number) => ['advent', 'campaign', year] as const,
  adventProgress: (userId: string | null, timeZone: string | null, sessionKey: string | null, localDay: string) => ['advent', 'progress', userId, timeZone, sessionKey, localDay] as const,
  adventYearInReview: (userId: string | null, year: number, timeZone: string | null, sessionKey: string | null, localDay: string) => ['advent', 'year-in-review', userId, year, timeZone, sessionKey, localDay] as const,
  achievementsBadgesAll: () => ['achievements', 'badges'] as const,
  achievementsBadges: (locale: string) => ['achievements', 'badges', locale] as const,
  achievementsMeAll: (userId: string | null) => ['achievements', 'me', userId] as const,
  achievementsMe: (userId: string | null, locale: string) => ['achievements', 'me', userId, locale] as const,
  achievementsUserAll: (userId: string | number | null | undefined) =>
    ['achievements', 'user', achievementTargetId(userId)] as const,
  // Received awards include grantedByMe, so public targets still need a viewer.
  achievementsUser: (userId: string | number | null | undefined, viewerId: string | null, locale: string) =>
    ['achievements', 'user', achievementTargetId(userId), viewerId, locale] as const,
  achievementsPeerCatalog: () => ['achievements', 'peer-catalog'] as const,
  achievementsTravelPeerAll: (travelId: string | number | null | undefined) =>
    ['achievements', 'travel-peer', achievementTargetId(travelId)] as const,
  achievementsTravelPeer: (travelId: string | number | null | undefined, viewerId: string | null) =>
    ['achievements', 'travel-peer', achievementTargetId(travelId), viewerId] as const,
  achievementsRareMeAll: (userId: string | null) => ['achievements', 'rare', 'me', userId] as const,
  achievementsRareMe: (userId: string | null, locale: string) => ['achievements', 'rare', 'me', userId, locale] as const,
  achievementsRareUserAll: (userId: string | number | null | undefined) =>
    ['achievements', 'rare', 'user', achievementTargetId(userId)] as const,
  achievementsRareUser: (userId: string | number | null | undefined, locale: string) =>
    ['achievements', 'rare', 'user', achievementTargetId(userId), locale] as const,
  achievementsRareCatalog: () => ['achievements', 'rare', 'catalog'] as const,
  gamificationPlaceBadgesMe: (userId: string | null) =>
    ['gamification', 'place-badges', 'me', userId] as const,
  gamificationPlaceBadgesUser: (userId: string | number | null | undefined) =>
    ['gamification', 'place-badges', 'user', userId] as const,
  gamificationProgressMe: (userId: string | null) =>
    ['gamification', 'progress', 'me', userId] as const,
  gamificationProgressUser: (userId: string | number | null | undefined) =>
    ['gamification', 'progress', 'user', userId] as const,
  gamificationCharacterMe: (userId: string | null) =>
    ['gamification', 'character', 'me', userId] as const,
  gamificationCharacterUser: (userId: string | number | null | undefined) =>
    ['gamification', 'character', 'user', userId] as const,
  privacySettings: (userId: string | null) => ['privacy', 'settings', userId] as const,
  securityJournal: (userId: string | null) => ['security', 'journal', userId] as const,
  appTelemetryStats: (query: { from: string; to: string; platform: string; appVersion: string; buildNumber: string; includeTest: boolean }) =>
    ['app-telemetry-stats', query.from, query.to, query.platform, query.appVersion, query.buildNumber, query.includeTest] as const,
  publicTrips: (filters: Record<string, unknown>) => ['public-trips', filters] as const,
  publicTripsAll: () => ['public-trips'] as const,
  publicTrip: (tripId: string | number | null | undefined) =>
    ['public-trip', tripId] as const,
  tripMyApplications: (userId: string | null) => ['trip-applications', 'me', userId] as const,
  tripApplications: (tripId: string | number | null | undefined) =>
    ['trip-applications', 'trip', tripId] as const,
  tripNotifications: (userId: string | null) => ['trip-notifications', userId] as const,
  // Планирование поездок (Sprint 13 / блок D)
  plannedTripsMine: (userId: string | null) => ['planned-trips', 'me', userId] as const,
  plannedTripsAll: () => ['planned-trips'] as const,
  plannedTrip: (tripId: string | number | null | undefined) =>
    ['planned-trip', tripId] as const,
  communityTrips: (filters: Record<string, unknown>) =>
    ['community-trips', filters] as const,
  communityTripsAll: () => ['community-trips'] as const,
  tripRouteElevation: (tripId: string | number | null | undefined) =>
    ['trip-route-elevation', tripId] as const,
  // Исходные GPX/KML поездки (ноль или несколько, #1840/#2069) и распарсенная из
  // каждого неупрощённая геометрия (#1496). Трек кэшируется на файл: ключ держит
  // его id и `revision` (updated_at/created_at), поэтому удаление или добавление
  // соседнего файла не заставляет заново скачивать и разбирать остальные.
  plannedTripRouteFiles: (tripId: string | number | null | undefined) =>
    ['planned-trip-route-files', tripId] as const,
  plannedTripRouteTrack: (
    tripId: string | number | null | undefined,
    routeId: string | number | null | undefined,
    revision: string | null | undefined,
  ) => ['planned-trip-route-track', tripId, routeId, revision ?? ''] as const,
  // Чеклист снаряжения поездки (#1839). Ключ на поездку: список приватный и
  // читается только владельцем или участником с ответом «еду».
  plannedTripGear: (tripId: string | number | null | undefined) =>
    ['planned-trip-gear', tripId] as const,
  routeTemplates: () => ['route-templates'] as const,
  tripSuggestions: (tripId: string | number | null | undefined) =>
    ['trip-suggestions', tripId] as const,
  // Trust & Safety (Sprint 16)
  userReportReasons: () => ['user-report-reasons'] as const,
  myBlockedUsers: (userId: string | null) => ['user-blocked', 'me', userId] as const,
  myVerifications: (userId: string | null) => ['user-verifications', 'me', userId] as const,
  participantRating: (
    tripId: string | number | null | undefined,
    userId: string | number | null | undefined,
  ) => ['participant-rating', tripId, userId] as const,
  // Коммуникация участников (Sprint 15 / блок 6)
  myTelegramLink: (userId: string | null) => ['telegram-link', 'me', userId] as const,
  tripChat: (userId: string | null, tripId: string | number | null | undefined) => ['trip-chat', userId, tripId] as const,
  tripChatAll: () => ['trip-chat'] as const,
  tripChatMessages: (userId: string | null, threadId: string | number | null | undefined) =>
    ['trip-chat-messages', userId, threadId] as const,
  tripTelegramGroup: (tripId: string | number | null | undefined) =>
    ['trip-telegram-group', tripId] as const,
  contactRequests: (userId: string | null, direction: string, status?: string) =>
    ['contact-requests', userId, direction, status ?? 'all'] as const,
  contactRequestsAll: () => ['contact-requests'] as const,
  // Привязка к пользователю обязательна: логаут кэш не чистит, и без неё
  // следующий вошедший увидел бы чужое число непрочитанных (#1661).
  messagesUnreadCount: (userId: string | null) => ['messages', 'unread-count', userId] as const,
} as const;
