/* global module */

// #2740: единая таблица SEO статических web-маршрутов.
//
// Один источник строк для двух потребителей: `generateMetadata` в файлах
// маршрутов `app/**` (экспорт Expo SDK 58 пишет head без helmet) и
// `scripts/postprocess-route-shells.js` (дописывает breadcrumb/h1/skeleton поверх
// того же head). Значения — исторические литералы STATIC_PAGES генератора и
// RU-ключи `seoStatic:*`, поэтому прод-HTML остаётся байт-в-байт прежним.
// Исторические различия с текстом экранов не меняются без согласования SEO.
//
// Plain CommonJS без импортов из приложения: модуль читают и Metro (через
// `@/utils/seoRoutes/staticRoutes`), и Node-скрипты (`require`).

const DEFAULT_OG_IMAGE_PATH = '/og/default.png';
const HOME_OG_IMAGE_PATH = '/og-home.jpg';
const MAP_OG_IMAGE_PATH = '/og-map.png';
// Messengers (Telegram, VK, WhatsApp) read only this static head, never the
// hydrated one, so a route whose runtime head carries its own cover must carry
// it here too — otherwise the share card falls back to the square logo.
// Values mirror utils/seo.ts and components/advent/adventOgImage.ts; __tests__/utils/seoRoutes/staticRoutes.test.ts
// keeps the two in sync.
const QUESTS_OG_IMAGE_PATH = '/og/quests.jpg';
const ADVENT_OG_IMAGE_PATH = '/og/advent.jpg';
const SOCIAL_IMAGE_WIDTH = 1200;
const SOCIAL_IMAGE_HEIGHT = 630;

// SSR owns the document/data for these reserved dynamic segments. Keep their static
// strings here, but don't ask the shell postprocessor to invent files from '/'.
const GAME_CATEGORY_SEO = Object.freeze([
  ['kids', 'gamesStatic:categories.kids.title', 'gamesStatic:categories.kids.description'],
  ['couples', 'gamesStatic:categories.couples.title', 'gamesStatic:categories.couples.description'],
  ['friends', 'gamesStatic:categories.friends.title', 'gamesStatic:categories.friends.description'],
  ['car', 'gamesStatic:categories.car.title', 'gamesStatic:categories.car.description'],
  ['walk', 'gamesStatic:categories.walk.title', 'gamesStatic:categories.walk.description'],
  ['print', 'gamesStatic:categories.print.title', 'gamesStatic:categories.print.description'],
].map(([category, titleKey, descriptionKey]) => ({
  route: `/games/${category}`,
  titleKey,
  descriptionKey,
  breadcrumbKey: titleKey,
})));

const STATIC_ROUTE_SEO = Object.freeze([
  {
    route: '/',
    titleKey: 'seoStatic:root.home.title',
    descriptionKey: 'seoStatic:root.home.description',
    imagePath: HOME_OG_IMAGE_PATH,
    imageWidth: SOCIAL_IMAGE_WIDTH,
    imageHeight: SOCIAL_IMAGE_HEIGHT,
    // `#root` is empty in the static export, so the runtime H1 from index.tsx
    // never reaches the raw HTML — Googlebot saw a page with zero H1 (audit
    // 2026-08-08). The shell title is a <div> on purpose (LCP candidate), so the
    // semantic H1 is injected out of flow, exactly as travel pages do it.
    h1: 'Идеи поездок на выходные и книга путешествий',
  },
  {
    route: '/about',
    title: 'О проекте MeTravel — сообщество путешественников | MeTravel',
    description:
      'MeTravel объединяет путешественников: публикуйте маршруты, сохраняйте полезные места, читайте истории и собирайте собственную книгу поездок.',
    breadcrumb: 'О проекте',
  },
  {
    route: '/become-author',
    titleKey: 'seoStatic:root.becomeAuthor.title',
    descriptionKey: 'seoStatic:root.becomeAuthor.description',
    breadcrumbKey: 'homeStatic:becomeAuthor.title',
  },
  {
    route: '/contact',
    title: 'Контакты и обратная связь | MeTravel',
    description:
      'Свяжитесь с командой MeTravel: вопросы, предложения, идеи партнерства и обратная связь по маршрутам, статьям и сервису.',
    breadcrumb: 'Контакты',
  },
  {
    route: '/search',
    titleKey: 'seoStatic:root.search.title',
    description:
      'Ищите путешествия по странам, городам, категориям и датам, применяйте фильтры и быстро находите маршруты, вдохновение и советы для следующей поездки.',
    breadcrumb: 'Поиск маршрутов',
  },
  {
    route: '/map',
    // #2938: the same keys as the runtime head (constants/mapSeo.ts). A literal
    // copy here had drifted from them, so the static and hydrated /map heads
    // disagreed; one source makes that impossible.
    titleKey: 'map:constants.mapSeo.title',
    descriptionKey: 'map:constants.mapSeo.description',
    imagePath: MAP_OG_IMAGE_PATH,
    imageWidth: SOCIAL_IMAGE_WIDTH,
    imageHeight: SOCIAL_IMAGE_HEIGHT,
    breadcrumb: 'Карта маршрутов',
    // The runtime MapPageHeading shows the title without the brand suffix.
    h1FromTitle: true,
  },
  {
    route: '/articles',
    titleKey: 'seoStatic:root.articles.title',
    descriptionKey: 'seoStatic:root.articles.description',
    robots: 'noindex, nofollow',
  },
  {
    // Filterable catalog with no per-place URLs: the static HTML carries ~600
    // chars of text and not a single link to a place, yet the page was open to
    // indexing and outside the sitemap — an indexable empty page Google did not
    // know (audit 2026-08-08). Closed until it has crawlable content; turning it
    // into a real hub (intro + place links + categories) is a separate feature.
    route: '/places',
    title: 'Места на карте: замки, музеи, парки и природа | MeTravel',
    description:
      'Каталог мест MeTravel: замки, усадьбы, музеи, парки, водопады и другие точки из путешествий — с фильтрами по стране, категории и рейтингу.',
    robots: 'noindex, follow',
  },
  {
    // There is no `/article` screen — only `/article/[id]`. Without a file here
    // nginx fell back to index.html, so the address answered 200 with the home
    // title, description and `canonical: https://metravel.by/` — declaring itself
    // a duplicate of the home page (audit 2026-08-08).
    route: '/article',
    title: 'Статьи о путешествиях, маршрутах и советах | MeTravel',
    description: 'Читай статьи и заметки путешественников. Полезные советы, маршруты и лайфхаки.',
    robots: 'noindex, nofollow',
  },
  {
    // #2375: один источник правды с клиентом (`+html.tsx` и `seo_static.ts`) —
    // иначе статический HTML и гидратированная страница спорили о title/description.
    route: '/roulette',
    titleKey: 'seoStatic:root.roulette.title',
    descriptionKey: 'seoStatic:root.roulette.description',
    breadcrumb: 'Рулетка маршрутов',
  },
  {
    // #2866: адвент-календарь — страница в индексе, в sitemap не добавляется без отдельного запроса
    route: '/advent',
    titleKey: 'seoStatic:root.advent.title',
    descriptionKey: 'seoStatic:root.advent.description',
    breadcrumbKey: 'adventStatic:nav.label',
    imagePath: ADVENT_OG_IMAGE_PATH,
    imageWidth: SOCIAL_IMAGE_WIDTH,
    imageHeight: SOCIAL_IMAGE_HEIGHT,
  },
  {
    route: '/games',
    titleKey: 'gamesStatic:seoTitle',
    descriptionKey: 'gamesStatic:description',
    breadcrumbKey: 'gamesStatic:title',
  },
  {
    route: '/favorites',
    title: 'Избранные маршруты и места | MeTravel',
    description: 'Твои сохранённые путешествия и маршруты.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/privacy',
    title: 'Политика конфиденциальности и данных | MeTravel',
    description: 'Политика конфиденциальности и обработки персональных данных MeTravel.',
    breadcrumb: 'Политика конфиденциальности',
  },
  {
    route: '/cookies',
    title: 'Настройки cookies и аналитики | MeTravel',
    description: 'Управление настройками cookies и аналитики на MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/login',
    title: 'Вход в MeTravel: аккаунт, маршруты и избранное | MeTravel',
    description:
      'Войдите в аккаунт MeTravel, чтобы сохранять маршруты, управлять избранным, публиковать поездки и собирать личную книгу путешествий.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/registration',
    title: 'Регистрация в MeTravel: аккаунт и маршруты | MeTravel',
    description:
      'Создайте аккаунт MeTravel, чтобы публиковать маршруты, сохранять идеи поездок, подписываться на авторов и вести личную книгу путешествий.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/register',
    canonicalRoute: '/registration',
    title: 'Регистрация в MeTravel: аккаунт и маршруты | MeTravel',
    description:
      'Создайте аккаунт MeTravel, чтобы публиковать маршруты, сохранять идеи поездок, подписываться на авторов и вести личную книгу путешествий.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/accountconfirmation',
    title: 'Подтверждение аккаунта | MeTravel',
    description: 'Подтверждение учётной записи MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/set-password',
    title: 'Смена пароля | MeTravel',
    description: 'Смена пароля в аккаунте MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/subscribe/confirm',
    title: 'Подтверждение подписки | MeTravel',
    description: 'Подтверждение подписки на рассылку MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/subscribe/unsubscribe',
    title: 'Отписка от рассылки | MeTravel',
    description: 'Отписка от рассылки MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/travelsby',
    title: 'Что посмотреть в Беларуси: места и маршруты | MeTravel',
    description:
      'Что посмотреть в Беларуси: замки, усадьбы, озёра, города и готовые маршруты на выходные. Фото, карта, координаты и советы путешественников.',
    breadcrumb: 'Путешествия',
  },
  {
    route: '/quests',
    // #3217: the hubs /{be,uk,pl,en}/quests take their head from this entry in
    // the request locale; RU literals here left those heads in Russian.
    titleKey: 'seoStatic:root.quests.title',
    descriptionKey: 'seoStatic:root.quests.description',
    breadcrumb: 'Квесты',
    imagePath: QUESTS_OG_IMAGE_PATH,
    imageWidth: SOCIAL_IMAGE_WIDTH,
    imageHeight: SOCIAL_IMAGE_HEIGHT,
  },
  {
    route: '/quests/scenario',
    // 68 chars did not fit the SERP budget (≤60); "по городу" survives in the H1
    // and the description, so the keyword phrase is not lost. Description was 165.
    title: 'Готовый сценарий квеста — распечатать бесплатно | MeTravel',
    description:
      'Готовый сценарий квеста по городу: распечатайте бесплатный квест-бук с картой, заданиями, дипломом и страницей ведущего. Для дня рождения, семьи и класса.',
    breadcrumb: 'Сценарий квеста',
    imagePath: QUESTS_OG_IMAGE_PATH,
    imageWidth: SOCIAL_IMAGE_WIDTH,
    imageHeight: SOCIAL_IMAGE_HEIGHT,
  },
  {
    route: '/history',
    title: 'История просмотров маршрутов | MeTravel',
    description: 'Хронология твоих путешествий и поездок.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/messages',
    title: 'Сообщения | MeTravel',
    description: 'Личные сообщения MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/export',
    title: 'Экспорт | MeTravel',
    description: 'Экспорт данных и материалов MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/metravel',
    title: 'Мои путешествия | MeTravel',
    description: 'Раздел управления вашими путешествиями.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/profile',
    title: 'Профиль | MeTravel',
    description: 'Профиль пользователя MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/settings',
    title: 'Настройки | MeTravel',
    description: 'Настройки аккаунта MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/subscriptions',
    title: 'Подписки | MeTravel',
    description: 'Ваши подписки и подписчики в MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/quests/map',
    title: 'Карта квестов | MeTravel',
    description: 'Карта всех квестов MeTravel.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/userpoints',
    title: 'Мои точки и сохраненные места | MeTravel',
    description: 'Управляй своими точками на карте.',
    robots: 'noindex, nofollow',
  },
  {
    route: '/app-stats',
    title: 'Статистика приложения | MeTravel',
    description: 'Статистика установок, удержания и падений приложения. Только для администратора.',
    robots: 'noindex, nofollow',
  },
]);

const SITE_NAME_SUFFIX = /\s*\|\s*MeTravel\s*$/i;

/** Title without the trailing « | MeTravel» brand: the visible page heading. */
function stripSiteNameSuffix(title) {
  return title.replace(SITE_NAME_SUFFIX, '');
}

function requireText(value, what) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Static route SEO: missing ${what}`);
  }
  return value;
}

/**
 * Разворачивает запись таблицы в плоские строки.
 * @param {string} route
 * @param {(key: string) => string} t переводчик RU-ключей: генератор передаёт
 *   `readRequiredRuTranslation`, маршрут — `translate` из `@/i18n`.
 */
function resolveStaticRouteSeo(route, t) {
  const entry = STATIC_ROUTE_SEO.find((item) => item.route === route) || GAME_CATEGORY_SEO.find((item) => item.route === route);
  if (!entry) return null;
  const read = (literal, key, what) => (key ? requireText(t(key), `${what} (${key})`) : requireText(literal, what));
  const title = read(entry.title, entry.titleKey, `${route} title`);
  return {
    route: entry.route,
    canonicalRoute: entry.canonicalRoute || entry.route,
    title,
    description: read(entry.description, entry.descriptionKey, `${route} description`),
    robots: entry.robots,
    imagePath: entry.imagePath || DEFAULT_OG_IMAGE_PATH,
    // Every social cover, the default one included, is 1200×630.
    imageWidth: entry.imageWidth || SOCIAL_IMAGE_WIDTH,
    imageHeight: entry.imageHeight || SOCIAL_IMAGE_HEIGHT,
    breadcrumb: entry.breadcrumbKey ? requireText(t(entry.breadcrumbKey), `${route} breadcrumb`) : entry.breadcrumb,
    h1: entry.h1FromTitle ? stripSiteNameSuffix(title) : entry.h1,
  };
}

function listStaticRouteSeo(t) {
  return STATIC_ROUTE_SEO.map((entry) => resolveStaticRouteSeo(entry.route, t));
}

function listStaticRoutes() {
  return STATIC_ROUTE_SEO.map((entry) => entry.route);
}

module.exports = {
  DEFAULT_OG_IMAGE_PATH,
  HOME_OG_IMAGE_PATH,
  MAP_OG_IMAGE_PATH,
  QUESTS_OG_IMAGE_PATH,
  ADVENT_OG_IMAGE_PATH,
  SOCIAL_IMAGE_WIDTH,
  SOCIAL_IMAGE_HEIGHT,
  STATIC_ROUTE_SEO,
  resolveStaticRouteSeo,
  listStaticRouteSeo,
  listStaticRoutes,
  stripSiteNameSuffix,
};
