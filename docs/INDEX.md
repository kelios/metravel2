# Docs index

Актуализировано: 2026-09-06.

`docs/RULES.md` определяет обязательные правила. Не каждый файл в `docs/`
является source of truth: dated snapshots и legacy adapters классифицированы
отдельно.

## Канонические документы

- `docs/INDEX.md` — классификация всех файлов в `docs/`;
- `docs/README.md` — quick start и API family map;
- `docs/ARCHITECTURE.md` — текущая архитектура и runtime boundaries;
- `docs/RULES.md` — обязательные project policies;
- `docs/CODEX.md` — router скиллов и ролей для Codex, Claude Code и Grok, validation matrix;
- `docs/GROK.md` — адаптер Grok Build; не source of truth правил;
- `docs/AGENT_ANALYSIS_PROTOCOL.md` — обязательная глубина разбора задачи для
  агентов: уровни, постановка, механизм отказа, план, доказательства, формат
  отчёта и стоп-слова;
- `docs/AGENT_ROLE_CONTRACTS.md` — общие блоки ролей `.claude/agents/*` и
  скиллов `.claude/skills/*`: статус на борде для ролей-исполнителей, проверка
  по platform impact, слои доказательств iOS, отчёт приёмки, решение до кода,
  чек-лист ревью кода и архитектуры, независимость рецензии и раскладка
  действий на телефоне; роли и скиллы ссылаются на раздел, а не копируют его;
- `docs/VOICE_AND_STOPLIST.md` — голос и единый стоп-лист текстов для читателя:
  общие правила, четыре регистра (статья, пост и пин, устная озвучка, гид
  квеста), кто пишет и кто рецензирует; рубрики и пороги остаются в документах
  своей линии;
- `docs/CODEX_SKILLS.md` — служебная grouped-карта `$metravel-*` skills и таблица
  «Соответствие рантаймов» (обязанность → Codex → Claude Code и Grok); читать при
  изменении каталога или когда правило называет скилл либо роль другого рантайма;
- `docs/WORKFLOW_OPERATIONS.md` — условные протоколы `AGENTS.md` §4: локальный
  стек и обязательное обновление бэкенда перед тестированием, e2e-доступы,
  тестовые данные на production, Android device testing, production-target
  validation, координация долгих операций/locks и вход в веб-почту домена;
- `docs/spec-driven-development.md` — канонический OpenSpec/SDD workflow;
- `docs/spec-driven-development-requirements.md` — обязательные требования к
  proposal, delta specs, design и tasks;
- `docs/DEVELOPMENT.md` — local development workflow;
- `docs/TESTING.md` — test/governance/quality-gate commands;
- `docs/MANUAL_TEST_CASES.md` — повторяемая risk-based QA/device матрица;
- `docs/DESIGN_SYSTEM.md` — токены, справочник компонентов и ссылка на веб-эталон;
- `docs/RELEASE.md` — release/deploy flow;
- `docs/PRODUCTION_CHECKLIST.md` — production checklist;
- `docs/DB_BACKUP.md` — бэкап production-базы: где лежат копии, как снять дамп
  вручную, как включить регулярную выгрузку и как восстановиться;
- `docs/ops/security-report.md` — ежедневный security-отчёт прод-хоста: состав
  письма, источники, пути на хосте, установка и проверка (#2721);
- `docs/ops/prod-disk-growth.md` — бюджет диска прод-сервера: состав по
  классам, предел и владелец каждого, что проверяет выкат фронта и порядок
  действий при предупреждении о заполнении;
- `docs/NATIVE_COMPAT_RULES.md` — web/native compatibility contract;
- `docs/TASK_BOARD_MCP.md` — единый task board и Task Contract workflow.
- `docs/PROBLEM_MEMORY.md` — recurring problem families, root causes,
  canonical task chains и duplicate/reopen preflight; не является backlog.

## Feature maps и load-bearing contracts

- `docs/features/README.md` — правила feature maps;
- `docs/features/ai-assistant.md` — ассистент сайта под фича-флагом (#2460): пайплайн, флаг, локальный стек;
- `docs/features/ai-picks.md` — смысловой подбор под флагом `EXPO_PUBLIC_AI_PICKS` (#2459): блоки «Похожие статьи», строка «Подобрать по описанию», клиент `/ai/*`.
- `docs/features/travel.md` — catalog/detail/wizard ownership;
- `docs/features/map.md` — web/native map engines, bridge и place contract;
- `docs/features/places.md` — places catalog;
- `docs/features/auth.md` — вход/регистрация и матрица «провайдер × поверхность»;
- `docs/features/analytics-events.md` — словарь web-событий GA4/Метрики, правило согласия и чтения нуля (#2908);
- `docs/features/user.md` — profile, collections и author stats;
- `docs/features/calendar.md` — travel status calendar;
- `docs/features/offline.md` — offline-first shell, package storage, UX states
  и platform-scoped mobile-web/Android validation contract;
- `docs/features/quests.md` — квесты: список, лендинг города, прохождение,
  правила ответа, офлайн и печать;
- `docs/features/achievements.md` — достижения: значки, ранги, XP, peer- и
  редкие награды, gamification-прогрессия;
- `docs/features/trips.md` — совместные поездки, заявки и планировщик маршрута;
- `docs/features/games.md` — игры и занятия в поездке: что есть на проде в `/games`,
  целевая модель каталога занятий (сущность, API, адреса и рендер, блок занятий,
  платформы, прогресс, события) и границы; контракт —
  `openspec/changes/add-game-activity-catalog/`;
- `docs/features/article.md` — rich-text тело статьи: редактор, санитизация,
  черновики, SSG-подача и SEO;
- `docs/features/export.md` — PDF-книга, печатная версия квеста и выгрузка
  маршрута в GPX/KML;
- `docs/features/travel-memory-books.md` — план готовых книг-дневников по Беларуси
  и Польше, печатные комплекты и приёмка; дизайн — `docs/design/travel-memory-books-v1.md`;
- `docs/features/images.md` — сквозной пайплайн изображений (загрузка, хранение,
  раздача, выбор размера на фронте), зафиксированные решения и инварианты;
  читать ДО любой правки, касающейся картинок, чтобы не переизобретать пайплайн;
- `docs/features/social-trips-gamification-roadmap.md` — current social
  trips/gamification feature map, не backlog;
- `docs/features/advent-calendar.md` — «Адвент-календарь путешественника» (спринт 31,
  #2861–#2868): механика дверец, типы заданий, награды, план контента, поезда; статус —
  планирование;
- макеты состояний рядом с feature maps:
  `docs/features/map-current-location-route-mobile-mock.svg`,
  `docs/features/article-image-text-wrap-mock.md`,
  `docs/features/trips-plan-description-editor-mock.md`,
  `docs/features/trips-route-point-search-mock.md`,
  `docs/features/trips-plan-route-tab-mock.md`;
- `docs/features/mobile-screen-shell-mock.md` — сквозной норматив мобильного
  экрана (строка экрана, (i), действия и «⋯», отклик на действие, компактное
  пустое состояние, печать, фон и нижний резерв, измеримые нормы) для эпика
  `[MOBILE-SHELL]`;
- `docs/TRAVEL_SAVE_MODERATION_CONTRACT.md` — save ≠ moderation;
- `docs/TRAVEL_DRAFT_RECOVERY.md` — local draft persistence/recovery;
- `docs/TRAVEL_PERFORMANCE_REFACTOR.md` — current travel details performance
  contract;
- `docs/ACHIEVEMENTS_DESIGN.md` — achievements/ranks/peer/rare contract;
- `docs/PERF_014_EAGER_BUNDLE_AUDIT.md` — rationale и guard contract для web
  eager bundle;
- `docs/ARCHITECTURE_AUDIT_2026-10.md` — аудит архитектуры и технического
  долга (навигация, state, API/security, perf, hooks, тесты, зависимости):
  каталог проблем с ID, top-20, quick wins, roadmap, целевая структура;
- `docs/ICON_ART_PROMPTS.md` — canonical raster icon/art prompt specification;
- `docs/ACHIEVEMENTS_BADGE_PROMPTS.md` — badge visual spec: векторная эмблема
  (`components/achievements/BadgeEmblem.tsx`, `badgeMotif`) как дефолт и
  AI-промпт-схема как опциональный фоллбэк для `image_url`.
- `docs/FACEBOOK_LOGIN_DESIGN.md` — normative screens, states and token contract
  for Facebook registration/login on web, Android and iPhone (Limited Login);
  release state per platform lives in `docs/features/auth.md`.

`docs/features/TEMPLATE.md` — шаблон новой feature map; не runtime document.

## Architecture decisions

- `docs/adr/README.md` — ADR process;
- `docs/adr/0001-no-direct-linking-openurl.md`;
- `docs/adr/0002-images-via-image-card-media.md`;
- `docs/adr/0003-root-runtime-patches-and-metro-stubs.md`;
- `docs/adr/0004-country-offline-map-packages.md`;
- `docs/adr/TEMPLATE.md` — шаблон ADR.

## Design specs

`docs/design/**` — нормативные макеты отдельных экранов, на которые ссылается
`Design evidence` в карточках борда: `QUEST_COVER_TILE_SQUARE_VARIANT.md`,
`QUEST_REVIEW_FILTER_1792.md`, `contact-feedback-success.md`,
`userpoints-map-settings-1787.md`, `games-in-trip.md` и `games-round.md` (игры в
дорогу: карточка занятия, блок «В дорогу», игровой экран; моки —
`games-in-trip-390.svg`, `games-in-trip-1440.svg`, `games-round-390.svg`).

`docs/design/travel-memory-books-v1/owner-selection-2026-10-30.md` —
подтверждённый владельцем состав белорусской книги, связь с точками и статьями
автора 1; актуальный блок из трёх страниц и ещё не снятые вопросы идентичности.
`docs/design/travel-memory-books-v1/layouts-31-30-2026-11-02.md` — выпущенный
план страниц BY 31 / PL 30 (body 108/104 + обложка 4) по профилям; заменяет
прототип `print-layouts-v1.pdf` (12 мест / 56 страниц).

## Native/store operations

- `docs/IOS_OWNER_GUIDE.md` — историческая owner-инструкция подготовки Apple
  Developer и App Store Connect по задаче #1410 (первый релиз вышел 19.10.2026);
- `docs/ANDROID_OWNER_GUIDE.md` — owner-only Android build/Play flow;
- `docs/IOS_STORE_LISTING.md` — карточка App Store (#1424; 1.0.5 опубликована
  19.10.2026, Apple ID 6801264369): статус выпуска, тексты
  локалей ASC, скриншот-требования, App Review notes и privacy-сверка;
  автопроверка — `npm run ios:store:guard`;
- `docs/IOS_APP_REVIEW_RESPONSE_20260910.md` — рабочий ответ на запрос Apple
  о первом релизе (#1890): шесть вопросов, доказательства build 9 и готовность видео;
- `docs/IOS_APP_REVIEW_REJECTION_20260914.md` — отказ 2.1(a) connection error
  и отправка build 10 (#1940);
- `docs/IOS_APP_REVIEW_REJECTION_20260925.md` — отказ 1.2 UGC и 5.1.2(i)
  cookies/ATT: факты, почему пропустили, архитектурное решение, план, черновики;
- `docs/IOS_APP_REVIEW_DEVICE_EVIDENCE_20260912.md` — протокол #1889:
  физические устройства, сценарий видео, история проверок и оставшиеся шаги;
- `docs/ANDROID_STORE_LISTING.md` — текущий store listing draft;
- `docs/RUSTORE_PUBLICATION.md` — подготовка публикации Android в RuStore (#3260):
  аккаунт, требования к сборке и подписи, зависимость от GMS, листинг RU,
  действия владельца; пакет решения, публикации нет.

Android EAS build/submit запрещены; Android production использует local Gradle и
production-only Play API, а Android-specific QA — локальную USB-сборку. Общий
UI принимается в desktop/mobile web; iPhone проверяется только для iOS-specific
scope.

## External-link governance templates

- `docs/EXTERNAL_LINK_GOVERNANCE_PR_SUMMARY.md`;
- `docs/EXTERNAL_LINK_GOVERNANCE_PR_BODY.md`.

Каноническая policy остаётся в `docs/RULES.md`, а команды — в
`docs/TESTING.md#governance-commands`.

## Growth/content artifacts

Стратегия и append-only operational logs:

- `docs/GROWTH_PLAN.md` — шестимесячный plan с baseline/review dates;
- `docs/LOCAL_AI_ASSISTANT_PLAN.md` — предложение (17.10.2026) и реализация §10–12 (#2454/#2456/#2455): локальный
  AI-помощник на данных сайта — RAG-индекс, выбор моделей, два контура
  (редакция на Mac, подбор на сайте), ограничения прода и план по этапам;
- `docs/AI_TRAIN_DATASETS.md` — план v2 metravel-llm (18.10.2026): архитектура
  наборов данных (источники → наборы → смеси → этапы), открытые источники по
  Беларуси и Польше, оценка по срезам, дешёвый цикл дообучения.
- `docs/ARTICLE_ATTENTION_LOG.md` — журнал article attention cycles;
- `docs/QUEST_DEMAND_LOG.md` — журнал quest demand cycles;
- `docs/QUEST_LEGENDS_BY_PL.md` — сводка досье легенд областных центров Беларуси
  и воеводских городов Польши (10.10.2026) для тематических квестов; полные досье —
  `docs/quest-legends/legends-{by,pl-existing,pl-new}.md`;
- `docs/QUEST_CONTENT_PLAN.md` — план контента квестов: очереди доработки
  (poi_info, утечки, финале), перелинковка квест↔статья (включая канонический
  формат блока «Квесты по городам рядом», §3.3), план новых квестов.
- `docs/QUEST_ANSWER_INSIGHTS.md` — цикл «отчёт трения шага → решение редактора
  → правка квеста»: `npm run quest:insights`, группы кандидатов и почему
  автоприменение словаря запрещено.
- `docs/QUEST_TRANSLATION_GUIDE.md` — перевод квестов на языки приложения:
  стайл-гайд, правило вариантов ответа, глоссарий и конвейер
  `npm run quest:translate` (задание → агент → проверки → запись).
- `docs/QUEST_FRICTION_ANALYSIS_LOG.md` — журнал разобранных прохождений:
  граница следующего прогона, вердикт и правка по каждому `progress_id`.

Dated snapshots — использовать только с указанным окном данных и не называть
«текущими» без нового замера:

- `docs/ANALYTICS_AUDIT_2026-07.md` — snapshot 2026-07-02;
- `docs/features/seo-static-metadata.md` — владение head статического web после Expo SDK 58 (#2740): `generateMetadata` маршрутов, общая таблица `utils/seoRoutes/staticRoutes.js`, генератор, `+html.tsx`;
- `docs/SEO_AUDIT_2026-07-11.md` — snapshot 2026-07-11;
- `docs/SEO_AUDIT_2026-07-18.md` — snapshot 2026-07-18 (on-page зрелость: рычаги = индексация + off-site + title-redirects);
- `docs/SEO_AUDIT_2026-07-27.md` — snapshot 2026-07-27 (P0: travel-URL отдают noindex-заглушку; индексация 291/306 закрыта; кластер «вторая страница»; 301-ремонт заголовков разблокирован);
- `docs/SEO_AUDIT_2026-08-08.md` — snapshot 2026-08-08 (авария 26.07 закрыта, цель 90 дн. перевыполнена; SSG режет тело статьи на 9 000 симв.; две страницы 55.6/25.8 МБ из-за base64 в `media`; `stats:index` проверял 0 статей);
- `docs/UX_AUDIT_2026-11-01.md` — UX-аудит сайта и приложения 01.11.2026: проход глазами пользователя, GA4/GSC-воронки за октябрь, Lighthouse mobile (главная 42, LCP 5,2 с), 15 карточек #2895–#2910 в спринте 27; макеты — `docs/features/ux-audit-2026-11-mocks.md`.
- `docs/SEO_AUDIT_2026-09-13.md` — snapshot 2026-09-13 (индекс здоров 691/755, тревога по графику HTTPS ложная; спад авг→сен = сезон водных тем при держащихся позициях; структурное падение CTR 3.24%→2.61% год к году; страны квестов 1/18 в индексе).
- `docs/GROWTH_AUDIT_2026-11-09.md` — независимый аудит и стратегия роста 09.11.2026: 10 проблем с URL-доказательствами (хабы без ссылок, языковой тупик квестов, квест спрятан в статье, нулевая внешняя известность), 20 гипотез, 7 конкурентов, схема агентов, roadmap на 90 дней, 10 задач и 3 эксперимента; раздел 12 — что заведено на борд (#3217–#3221, #3227–#3261) и решения владельца 09.11.2026.
- `docs/SEO_AI_AUDIT_2026-12-19.md` — поиск и AI-видимость на 19.12.2026 (GSC × Вебмастер × Метрика × GA4 × логи ботов): показы ×2 г/г при CTR 3,6 → 1,7 %, Яндекс не перечитывал ≈375 квест-страниц с 03.10, Алиса AI — «мало данных», 17 AI-переходов за год, счётчики видят 9–24 % поиска (opt-in, #1031); 10 задач в спринте 49.
- `docs/SITE_BEHAVIOR_2026-12-07.md` — поведение посетителей за 07–13.12.2026 (GSC × GA4 × прод-база × nginx): ответ «Коротко» на mobile на 2,7 экрана ниже, сниппеты поз. 2–6 с CTR≈0, 57 % дошедших до гейта квеста гостей уходят на нём, повтор регистрации на Android, слепота web к ошибкам; повтор замера — `npm run stats:behavior`.
- `docs/SITE_AUDIT_2026-12-19.md` — аудит сайта 19.12.2026: проход прода гостем (mobile и desktop), полевые метрики CrUX, оценки по категориям, десять улучшений двумя поездами (квесты; каталог и общие экраны) и список сознательно не взятого с причинами; макеты — `docs/features/site-audit-2026-12-mocks.md`.
- `docs/SOCIAL_CONTENT_PACK_2026-07.md` — content pack по июльскому GSC snapshot.
- `docs/INSTAGRAM_CANON.md` — канон Instagram @metravelby (28.11.2026, читать первым): аудитория по формату, неделя 2 карусели + 4 Reels + 3 истории, рубрики, Reel с человеком в первые 2 с, шаблон `photo`, подпись 600–900, крючок из 10, вычитка владельцем, эксперимент 30.11–27.12.
- `docs/INSTAGRAM_CONTENT_SPEC.md` — ТЗ владельца (10.10.2026) для контент-агентов Instagram @metravelby: недельная сетка, сезонность, работа со статьями, фото и люди, стиль, QA; роли `instagram-planner` → `instagram-researcher` → `instagram-creator` → `instagram-text-editor` (текст, каждая оценка ≥ 8, `docs/INSTAGRAM_TEXT_REVIEW.md`; эталоны голоса Юли и антипримеры — `docs/INSTAGRAM_VOICE_SAMPLES.md`) → `instagram-visual-qa`, оператор `instagram-editor`; раздел 25 — жёсткие правила владельца 04–06.10.2026. Мультяшный сезон «Наш день» — агент `reel-animator` и скилл `metravel-animated-reels`: постановочные сцены с действиями и диалогом, рендер в Grok Imagine при доступе, отдельные проверенные референсы для быта и реальной поездки.
- `docs/INSTAGRAM_OPERATIONS.md` — рецепты оператора `instagram-editor`: режим «только по запросу», афиша, постановка в `scheduled_content` через веб/телефон/Graph API, публикация, метрики, чистка подписчиков.
- `docs/INSTAGRAM_PLAN.md` — живой план Instagram @metravelby (календарь, пакеты недель, недельные разборы, чистка) для агентов `instagram-*`; диагноз 04.10.2026 (только статьи автора 1).
- `docs/SOCIAL_CHANNELS_STRATEGY.md` — разбор Instagram за 05.10–08.11.2026 против поиска и GA4 и модель каналов, принятая владельцем 09.11.2026: Instagram три единицы в неделю с 16.11, запуск Pinterest и Threads (раздел 13), TikTok и YouTube отложены до 07.12; пороги и контрольные даты.

## Development handoffs

Неприменённые снимки незавершённой разработки; не действующие контракты:

- [#2352: handoff планировщика PDF](handoffs/2352-planner-wip.md) — состояние,
  ограничения проверок и порядок возобновления на 2026-10-10;
- [#2352: WIP-патч](handoffs/2352-planner-wip.patch) — сохранённые исходники и
  тесты; применение и проверка требуют отдельного продолжения задачи.
- [#2356: backend handoff](handoffs/2356-backend-wip.md) и
  [WIP-патч](handoffs/2356-backend-wip.patch) — неизменённый снимок принятой
  backend-подготовки; не внедрённая серверная сборка PDF.

## Legacy local tooling

Эти файлы не являются task source of truth:

- `docs/REPOSITORY_CLEANUP_3309.md` — журнал решений второй волны чистки:
  удалённые файлы, сохранённые потребители, перенос drafts и проверки; не backlog;
- `docs/AGENT_WORKBOARD.md` — compatibility adapter;
- `docs/AGENT_WORKBOARD_AUTOMATION.md` — local evidence runner notes;
- `docs/AGENT_WORKBOARD_LOCAL.html` — legacy local viewer.

Постоянный backlog находится только на MCP task board.
