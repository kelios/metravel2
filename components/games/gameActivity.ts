import { WALK_DECK_TITLES } from '@/data/walkGames/deckTitles'
import { ROAD_QUIZ_TITLES } from '@/data/walkGames/quizTitles'
import { devWarn } from '@/utils/logger'
import { GAME_SLUG_PATTERN, manifestActivitySlug, parseGameActivitySlug } from './gameActivityAddress'
import { parseMiniGameEdition, type MiniGameEdition } from './gameQuestionData'
import type { ColoringSheet, GamesMediaManifest, ManifestActivityMeta } from './gamesMedia'

/**
 * Занятие — одна запись на игру, викторину, колоду, раскраску или набор заданий (#4267).
 * Строится из двух источников: каталога `GET /api/games/activities/` и манифеста первого
 * выпуска. Экраны видят только эту сущность. Контракт полей —
 * `openspec/changes/add-game-activity-catalog/design.md`, D2 и D5.
 */

/**
 * Виды, которые умеет эта сборка. Новый
 * вид попадает сюда вместе со своей механикой, до тех пор его занятия пропускаются.
 */
export const GAME_ACTIVITY_KINDS = ['quiz', 'deck', 'coloring', 'route-tasks', 'bingo', 'hunt', 'worksheet', 'mini-game'] as const
export type GameActivityKind = (typeof GAME_ACTIVITY_KINDS)[number]
const MINI_GAME_ENGINES: readonly MiniGameEdition['kind'][] = ['reveal', 'memory', 'truefalse', 'estimate']

export const GAME_AUDIENCES = ['kids', 'family', 'couple', 'friends', 'solo'] as const
export type GameAudience = (typeof GAME_AUDIENCES)[number]

export const GAME_SITUATIONS = ['car', 'walk', 'museum', 'home', 'waiting', 'print'] as const
export type GameSituation = (typeof GAME_SITUATIONS)[number]

export const GAME_BINDING_TARGETS = ['travel', 'point', 'place', 'quest', 'city', 'country'] as const
export type GameBindingTarget = (typeof GAME_BINDING_TARGETS)[number]

export const GAME_COVER_ORIGINS = ['photo', 'illustration', 'generated'] as const
export type GameCoverOrigin = (typeof GAME_COVER_ORIGINS)[number]

export const GAME_MATCH_LEVELS = ['point', 'travel', 'place', 'quest', 'city', 'country', 'universal'] as const
export type GameMatchLevel = (typeof GAME_MATCH_LEVELS)[number]

export type GameActivityBinding = {
  targetType: GameBindingTarget
  targetId: string
  label: string | null
  /** Slug статьи у привязки `travel`: путь на сайте строит клиент. */
  travelSlug: string | null
  /** Канонический город у привязки `quest`. */
  questCityId: number | null
}

export type GameActivity = {
  /**
   * `slug` каталога — адрес занятия. У занятия только из манифеста — адрес, под которым его
   * опубликует импорт каталога (`manifestActivitySlug`): адрес не меняется при публикации.
   */
  id: string
  /** Идентификатор манифеста v1; пустой у занятия, родившегося в каталоге. Уникален только внутри вида. */
  legacyId: string
  kind: GameActivityKind
  engine?: MiniGameEdition['kind']
  edition: number
  title: string
  summary: string
  contentLocale: string
  /** Explicit API metadata language for neutral coloring; null means undeclared/unsupported. */
  coloringMetadataLocale?: string | null
  availableLocales: string[]
  languageNeutral: boolean
  audience: GameAudience[]
  /** Возраст в годах, включительно; `null` — без ограничения. */
  ageMin: number | null
  ageMax: number | null
  players: { min: number; max: number | null }
  situations: GameSituation[]
  /** Длительность в минутах; `null` — неизвестна. */
  minutes: { min: number | null; max: number | null }
  worksOffline: boolean
  playsAloud: boolean
  quietMode: boolean
  coverUrl: string | null
  coverOrigin: GameCoverOrigin | ''
  printUrl: string | null
  printLocale: string | null
  /** Server-verified metadata for this exact PDF, never inherited from a manifest twin. */
  printBytes?: number
  printPages?: number
  printPaper?: 'A4' | 'A5'
  /** Exact current selected PDF/locale and cover pair explicitly verified by the server. */
  printPreview?: { pdfUrl: string; coverUrl: string; locale: string }
  countryCodes: string[]
  /** Optional non-answer public geographic labels; absent means unknown. */
  searchPlaceLabels?: string[]
  /** Откуда запись: от этого зависит, где читать содержание и каким ключом помечать редакцию. */
  origin: 'api' | 'manifest'
  /** Файл содержания из манифеста. У занятия из каталога с двойником в манифесте — запасной источник. */
  payloadUrl: string | null
  /** Содержание из детали каталога; в карточке списка его нет. */
  payload: Record<string, unknown> | null
  /** `null` — карточка списка привязок не несёт; они приходят с деталью или из манифеста. */
  bindings: GameActivityBinding[] | null
  /** Число листов книжки-раскраски; `null` у остальных и у книжки, пока не прочитана её деталь. */
  sheetCount: number | null
  /** Уровень совпадения с контекстом — только в ответе `for/`. */
  match: { level: GameMatchLevel; targetId: string } | null
}

const LOCALE = /^[a-z]{2}$/
const COUNTRY = /^[A-Za-z]{2}$/
const MEDIA_PATH = '/travel-games-media/'
const MEDIA_HOST = 'metravel.by'

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function integer(value: unknown, min: number): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min ? value : null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function known<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
}

/** Незнакомое значение перечисления клиент пропускает, а не падает (design D2). */
function knownList<T extends string>(values: readonly T[], list: unknown): T[] {
  return Array.isArray(list) ? list.filter((item): item is T => known(values, item)) : []
}

function locale(value: unknown): string | null {
  return typeof value === 'string' && LOCALE.test(value) ? value : null
}

/**
 * Файл занятия — только из семейства `/travel-games-media/` на адресе сайта: каталог отдаёт
 * абсолютный адрес, и ссылка на скачивание не должна уводить на посторонний хост.
 */
function mediaUrl(value: unknown, extension: 'pdf' | 'webp'): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    const valid = url.protocol === 'https:' && url.hostname === MEDIA_HOST && !url.username && !url.password &&
      !url.search && !url.hash && url.pathname.startsWith(MEDIA_PATH) && url.pathname.endsWith(`.${extension}`) &&
      !url.pathname.includes('..') && !url.pathname.includes('%')
    return valid ? url.href : null
  } catch {
    return null
  }
}

/** Exact immutable revision/file path for both PDF and WebP assets. */
export function isImmutableGamePath(path: string, extension: 'pdf' | 'webp'): boolean {
  return path.endsWith(`.${extension}`) && /^\/travel-games-media\/[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*\.(pdf|webp)$/.test(path)
}

function immutableGameAsset(value: unknown, extension: 'pdf' | 'webp'): value is string {
  const origin = 'https://metravel.by'
  return typeof value === 'string' && value.startsWith(origin) && isImmutableGamePath(value.slice(origin.length), extension)
}

/** Worksheet input requires an exact absolute immutable PDF URL, not a normalized alias. */
export function isWorksheetPdf(value: unknown): value is string {
  return immutableGameAsset(value, 'pdf')
}

export function parseBindings(value: unknown): GameActivityBinding[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(entry => {
    const binding = record(entry)
    const targetType = GAME_BINDING_TARGETS.find(target => target === binding?.target_type)
    if (!binding || !targetType || !text(binding.target_id)) return []
    return [{ targetType, targetId: text(binding.target_id), label: text(binding.label) || null,
      travelSlug: text(binding.travel_slug) || null, questCityId: integer(binding.quest_city_id, 1) }]
  })
}

function range(minValue: unknown, maxValue: unknown, floor: number): { min: number | null; max: number | null } {
  const min = integer(minValue, floor)
  const max = integer(maxValue, floor)
  return min !== null && max !== null && min > max ? { min: null, max: null } : { min, max }
}

/** Default-deny mechanics with hidden answers, including unknown future kinds. */
export function hasSearchableGamePlaceContext(game: Pick<GameActivity, 'kind' | 'engine'>): boolean {
  return game.kind === 'coloring' || game.kind === 'worksheet' || game.kind === 'route-tasks'
    || (game.kind === 'mini-game' && game.engine === 'memory')
}

export function searchableGamePlaceLabels(
  game: Pick<GameActivity, 'kind' | 'engine'>, labels: unknown = (game as GameActivity).searchPlaceLabels,
): string[] {
  if (!hasSearchableGamePlaceContext(game) || !Array.isArray(labels)) return []
  return [...new Set(labels.slice(0, 8).flatMap(value =>
    typeof value === 'string' && value.trim() && value.length <= 255 ? [value.trim()] : [],
  ))]
}

/**
 * Карточка занятия из ответа каталога. `null` — запись этой сборке не подходит (незнакомый
 * вид или механика, нет адреса или названия): её пропускают, остальной список остаётся.
 */
export function parseGameActivityCard(value: unknown): GameActivity | null {
  const dto = record(value)
  if (!dto || typeof dto.slug !== 'string' || dto.slug.length > 100 || !GAME_SLUG_PATTERN.test(dto.slug)) return null
  if (!known(GAME_ACTIVITY_KINDS, dto.kind)) return null
  const engine = MINI_GAME_ENGINES.find(candidate => candidate === dto.engine)
  if (dto.kind === 'mini-game') {
    if (!engine || !parseGameActivitySlug(dto.slug)) return null
    // У списка нет поля payload. Если сервер прислал его явно, проверяем выпуск целиком.
    if ('payload' in dto && !parseMiniGameEdition({
      kind: dto.kind, engine, payload: dto.payload, bindings: parseBindings(dto.bindings),
    })) return null
  } else if (text(dto.engine)) return null
  const edition = integer(dto.edition, 1)
  const title = text(dto.title)
  if (edition === null || !title) return null

  const contentLocale = locale(dto.content_locale) ?? 'ru'
  const availableLocales = Array.isArray(dto.available_locales)
    ? dto.available_locales.filter((item): item is string => locale(item) !== null)
    : []
  const age = range(dto.age_min, dto.age_max, 0)
  const playersMin = integer(dto.players_min, 1) ?? 1
  const playersMax = integer(dto.players_max, playersMin)
  const coverUrl = mediaUrl(dto.cover_url, 'webp')
  const printUrl = mediaUrl(dto.print_url, 'pdf')
  if (dto.kind === 'worksheet' && (!isWorksheetPdf(dto.print_url) || !locale(dto.content_locale) || locale(dto.print_locale) !== contentLocale)) return null
  const printLocale = printUrl ? locale(dto.print_locale) : null
  const printBytes = integer(dto.print_bytes, 1)
  const printPages = integer(dto.print_pages, 1)
  const printPaper = dto.print_paper === 'A4' || dto.print_paper === 'A5' ? dto.print_paper : undefined
  const verifiedPrint = printUrl && isWorksheetPdf(printUrl) && printLocale && printBytes !== null && printBytes <= 16 * 1024 * 1024
    && printPages !== null && printPages <= 1000 ? {
      printBytes, printPages,
      ...(printPaper ? { printPaper } : {}),
      ...(dto.print_preview_verified === true && coverUrl && immutableGameAsset(coverUrl, 'webp')
        ? { printPreview: { pdfUrl: printUrl, coverUrl, locale: printLocale } } : {}),
    } : {}
  const matchLevel = known(GAME_MATCH_LEVELS, dto.match_level) ? dto.match_level : null
  const searchPlaceLabels = searchableGamePlaceLabels({ kind: dto.kind, engine }, dto.search_place_labels)

  return withPrintSituation(withFirstReleaseDefaults({
    id: dto.slug,
    legacyId: text(dto.legacy_id),
    kind: dto.kind,
    ...(engine ? { engine } : {}),
    edition,
    title,
    summary: text(dto.summary),
    contentLocale,
    ...(dto.kind === 'coloring' && dto.language_neutral === true ? { coloringMetadataLocale: locale(dto.content_locale) } : {}),
    availableLocales: availableLocales.length > 0 ? availableLocales : [contentLocale],
    languageNeutral: dto.language_neutral === true,
    audience: knownList(GAME_AUDIENCES, dto.audience),
    ageMin: age.min,
    ageMax: age.max,
    players: { min: playersMin, max: playersMax },
    situations: knownList(GAME_SITUATIONS, dto.situations),
    minutes: range(dto.minutes_min, dto.minutes_max, 1),
    worksOffline: dto.kind !== 'worksheet' && dto.works_offline === true,
    playsAloud: dto.plays_aloud === true,
    quietMode: dto.quiet_mode === true,
    coverUrl,
    coverOrigin: coverUrl && known(GAME_COVER_ORIGINS, dto.cover_origin) ? dto.cover_origin : '',
    printUrl,
    printLocale,
    ...verifiedPrint,
    countryCodes: Array.isArray(dto.country_codes)
      ? dto.country_codes.filter((code): code is string => typeof code === 'string' && COUNTRY.test(code)).map(code => code.toUpperCase())
      : [],
    ...(searchPlaceLabels.length ? { searchPlaceLabels } : {}),
    origin: 'api',
    payloadUrl: null,
    payload: null,
    bindings: null,
    sheetCount: null,
    match: matchLevel ? { level: matchLevel, targetId: text(dto.match_target_id) } : null,
  }))
}

function parseCards(results: unknown): GameActivity[] {
  if (!Array.isArray(results)) throw new Error('Invalid game activity list')
  const activities = results.flatMap(entry => parseGameActivityCard(entry) ?? [])
  if (activities.length < results.length) {
    devWarn(`[games] пропущено занятий неизвестного вида или с неполной карточкой: ${results.length - activities.length}`)
  }
  return activities
}

/** `GET /api/games/activities/`: одна страница каталога. */
export function parseGameActivityList(payload: unknown): { count: number; rawCount: number; rawSlugs: string[]; activities: GameActivity[] } {
  const page = record(payload)
  if (!page) throw new Error('Invalid game activity list')
  const activities = parseCards(page.results)
  // Count server rows before dropping activities unsupported by this build.
  const rawCount = Array.isArray(page.results) ? page.results.length : 0
  const rawSlugs = Array.isArray(page.results) ? page.results.flatMap(entry => {
    const slug = record(entry)?.slug
    return typeof slug === 'string' && slug.length <= 100 && GAME_SLUG_PATTERN.test(slug) ? [slug] : []
  }) : []
  return { count: integer(page.count, 0) ?? rawCount, rawCount, rawSlugs, activities }
}

/** `GET /api/games/activities/for/`: занятия для контекста, от точного совпадения к общему. */
export function parseGameActivitiesFor(payload: unknown): { count: number; quiet: boolean; activities: GameActivity[] } {
  const page = record(payload)
  if (!page) throw new Error('Invalid game activity list')
  const activities = parseCards(page.results)
  return { count: integer(page.count, 0) ?? activities.length, quiet: page.quiet === true, activities }
}

type FirstRelease = Partial<Pick<GameActivity,
  'title' | 'audience' | 'ageMin' | 'players' | 'situations' | 'minutes' | 'worksOffline' | 'countryCodes'>> & {
  /** Сколько заданий колоды нужно выполнить до финала. */
  goal?: number
}

/**
 * Занятия первого выпуска. Манифест v1 не несёт названий и условий: они были текстами
 * интерфейса («От 6 лет · 2 игрока · 25–45 минут»). Здесь они данные; эти же значения
 * дополняют запись каталога, пока редактор не заполнил её поля.
 */
const FIRST_RELEASE: Record<string, FirstRelease> = {
  'quiz:belarus': { title: ROAD_QUIZ_TITLES.belarus, situations: ['car'], worksOffline: true, countryCodes: ['BY'] },
  'quiz:poland': { title: ROAD_QUIZ_TITLES.poland, situations: ['car'], worksOffline: true, countryCodes: ['PL'] },
  'quiz:world': { title: ROAD_QUIZ_TITLES.world, situations: ['car'], worksOffline: true },
  'deck:kids': {
    title: WALK_DECK_TITLES.kids, audience: ['kids'], ageMin: 6, players: { min: 2, max: 2 },
    situations: ['walk'], minutes: { min: 25, max: 45 }, goal: 5,
  },
  'deck:adults': {
    title: WALK_DECK_TITLES.adults, audience: ['couple', 'friends'], players: { min: 2, max: 2 },
    situations: ['walk'], minutes: { min: 35, max: 60 }, goal: 6,
  },
}

/** Пара, по которой запись манифеста и запись каталога считаются одним занятием (design D5). */
export function gameTwinKey(activity: Pick<GameActivity, 'kind' | 'legacyId'>): string {
  return `${activity.kind}:${activity.legacyId}`
}

/** Инвариант контракта: `print` стоит тогда и только тогда, когда у занятия есть файл для печати. */
function withPrintSituation(activity: GameActivity): GameActivity {
  const printable = activity.printUrl !== null
  if (printable === activity.situations.includes('print')) return activity
  const situations = activity.situations.filter(situation => situation !== 'print')
  return { ...activity, situations: printable ? [...situations, 'print'] : situations }
}

/**
 * Заполняет то, чего запись не знает (`null`, пустой список, число игроков по умолчанию),
 * значениями запасной записи. Известные значения не трогает.
 */
function fillUnknown(activity: GameActivity, fallback: Partial<GameActivity>): GameActivity {
  const players = activity.players.min === 1 && activity.players.max === null ? fallback.players : undefined
  const age = activity.ageMin === null && activity.ageMax === null
  const minutes = activity.minutes.min === null && activity.minutes.max === null ? fallback.minutes : undefined
  const cover = activity.coverUrl ? activity : fallback
  const print = activity.printUrl ? activity : fallback
  return withPrintSituation({
    ...activity,
    summary: activity.summary || fallback.summary || '',
    audience: activity.audience.length > 0 ? activity.audience : fallback.audience ?? [],
    ageMin: age ? fallback.ageMin ?? null : activity.ageMin,
    ageMax: age ? fallback.ageMax ?? null : activity.ageMax,
    players: players ?? activity.players,
    minutes: minutes ?? activity.minutes,
    worksOffline: activity.worksOffline || fallback.worksOffline === true,
    playsAloud: activity.playsAloud || fallback.playsAloud === true,
    coverUrl: cover.coverUrl ?? null,
    coverOrigin: cover.coverOrigin ?? '',
    printUrl: print.printUrl ?? null,
    printLocale: print.printLocale ?? null,
    situations: activity.situations.length > 0 ? activity.situations : fallback.situations ?? [],
    countryCodes: activity.origin === 'api' && print.printUrl ? activity.countryCodes
      : activity.countryCodes.length > 0 ? activity.countryCodes : fallback.countryCodes ?? [],
    payloadUrl: activity.payloadUrl ?? fallback.payloadUrl ?? null,
    bindings: activity.bindings ?? fallback.bindings ?? null,
    sheetCount: activity.sheetCount ?? fallback.sheetCount ?? null,
  })
}

function withFirstReleaseDefaults(activity: GameActivity): GameActivity {
  const defaults = activity.legacyId ? FIRST_RELEASE[gameTwinKey(activity)] : undefined
  if (!defaults) return activity
  const { goal: _goal, title: _title, ...known } = defaults
  return fillUnknown(activity, known)
}

function fromManifest(
  kind: GameActivityKind,
  legacyId: string,
  meta: ManifestActivityMeta,
  rest: Partial<GameActivity>,
  { sheet = false }: { sheet?: boolean } = {},
): GameActivity | null {
  const title = meta.title ?? rest.title ?? FIRST_RELEASE[`${kind}:${legacyId}`]?.title
  if (!title) {
    devWarn(`[games] запись манифеста без названия пропущена: ${kind}:${legacyId}`)
    return null
  }
  const age = range(meta.ageMin, meta.ageMax, 0)
  const playersMin = meta.playersMin ?? 1
  return withPrintSituation(withFirstReleaseDefaults({
    id: manifestActivitySlug(kind, legacyId, { sheet }),
    legacyId,
    kind,
    edition: 1,
    summary: meta.summary ?? '',
    // Содержание первого выпуска опубликовано только на русском.
    contentLocale: 'ru',
    availableLocales: ['ru'],
    languageNeutral: false,
    audience: knownList(GAME_AUDIENCES, meta.audience),
    ageMin: age.min,
    ageMax: age.max,
    players: { min: playersMin, max: meta.playersMax !== undefined && meta.playersMax >= playersMin ? meta.playersMax : null },
    situations: [],
    minutes: range(meta.minutesMin, meta.minutesMax, 1),
    worksOffline: false,
    playsAloud: false,
    quietMode: false,
    coverUrl: null,
    coverOrigin: '',
    printUrl: null,
    printLocale: null,
    countryCodes: [],
    origin: 'manifest',
    payloadUrl: null,
    payload: null,
    bindings: [],
    sheetCount: null,
    match: null,
    ...rest,
    title,
  }))
}

const manifestTravelBinding = (travelId: number, label: string, travelSlug: string | null): GameActivityBinding[] =>
  [{ targetType: 'travel', targetId: String(travelId), label, travelSlug, questCityId: null }]

export function coloringSheetActivities(sheets: readonly ColoringSheet[]): GameActivity[] {
  return sheets.map(sheet => fromManifest('coloring', sheet.id, {}, {
    // Превью листов первого выпуска сгенерированы (решение владелицы 17.12.2026, #4302).
    title: sheet.placeTitle, coverUrl: sheet.previewUrl, coverOrigin: 'generated',
    printUrl: sheet.pdfUrl, printLocale: 'ru', bindings: manifestTravelBinding(sheet.travelId, sheet.placeTitle, null),
  }, { sheet: true })).flatMap(activity => activity ?? [])
}

/**
 * Занятия из манифеста первого выпуска: викторины, колоды, задания маршрута, книжки и листы
 * раскраски (листы — когда загружен их индекс). Запись без названия пропускается.
 */
export function manifestToGameActivities(manifest: GamesMediaManifest, sheets: readonly ColoringSheet[] = []): GameActivity[] {
  return [
    ...manifest.quizzes.map(quiz => fromManifest('quiz', quiz.id, quiz.meta, { payloadUrl: quiz.dataUrl })),
    ...manifest.decks.map(deck => fromManifest('deck', deck.id, deck.meta, {
      payloadUrl: deck.dataUrl, printUrl: deck.pdfUrl, printLocale: 'ru',
    })),
    ...manifest.routeTasks.map(edition => fromManifest('route-tasks', edition.id, {}, {
      title: edition.title, payloadUrl: edition.dataUrl,
      bindings: manifestTravelBinding(edition.travelId, edition.title, edition.travelSlug),
    })),
    ...manifest.collections.map(book => fromManifest('coloring', book.id, {}, {
      title: book.title, printUrl: book.pdfUrl, printLocale: 'ru', sheetCount: book.sheetCount,
    })),
    ...coloringSheetActivities(sheets),
  ].flatMap(activity => activity ?? [])
}

/**
 * Один список из двух источников. Каталог — источник истины и порядка: его записи идут первыми.
 * Запись манифеста с той же парой (вид, идентификатор манифеста) не показывается второй раз,
 * но дополняет запись каталога тем, чего карточка списка не несёт: файлом содержания,
 * привязками, числом листов. Занятия, которых в каталоге нет, идут следом в порядке манифеста.
 * Список, уже показанный на экране, этот порядок не перестраивает — `keepShownGameOrder` (#4402).
 */
export function mergeGameActivities(manifest: readonly GameActivity[], catalog: readonly GameActivity[]): GameActivity[] {
  const twins = new Map(manifest.map(activity => [gameTwinKey(activity), activity]))
  const taken = new Set<string>()
  const merged = catalog.map(activity => {
    const key = gameTwinKey(activity)
    const twin = activity.legacyId ? twins.get(key) : undefined
    if (!twin) return activity
    taken.add(key)
    return fillUnknown(activity, twin)
  })
  return [...merged, ...manifest.filter(activity => !taken.has(gameTwinKey(activity)))]
}

/**
 * Список в порядке уже показанных карточек (#4402). `shown` — ключи (`gameProgressKey`) списка,
 * который был на экране: эти занятия остаются на своих местах, а двойник каталога встаёт на
 * место записи манифеста — ключ у них общий (`kind:legacyId`). Занятий, которых на экране не
 * было, порядок не касается: они идут следом в порядке `activities`, а в разделах хаба — в
 * конце своего раздела. Пустой `shown` (ничего ещё не показано) оставляет порядок `activities`.
 */
export function keepShownGameOrder(activities: readonly GameActivity[], shown: readonly string[]): GameActivity[] {
  if (shown.length === 0) return [...activities]
  const position = new Map(shown.map((key, index) => [key, index]))
  return activities
    .map((activity, index) => ({ activity, index, rank: position.get(gameProgressKey(activity)) ?? shown.length }))
    // Новые занятия делят один ранг и сохраняют порядок источника.
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(entry => entry.activity)
}

/**
 * Идентификатор для прогресса на устройстве и якоря в разметке (адрес — `id`). У занятия
 * первого выпуска это идентификатор манифеста: прогресс и якорь не меняются, когда занятие
 * появляется в каталоге под `slug`. Метка редакции при этом меняется (`gameEditionKey`), и
 * незавершённый раунд один раз начинается заново.
 */
export function gameSessionId(activity: Pick<GameActivity, 'id' | 'legacyId'>): string {
  return activity.legacyId || activity.id
}

/**
 * Ключ записи прогресса в `gameProgressStore`: `<kind>:<gameSessionId>`. Вид в ключе
 * обязателен — идентификатор манифеста уникален только внутри вида.
 */
export function gameProgressKey(activity: Pick<GameActivity, 'kind' | 'id' | 'legacyId'>): string {
  return `${activity.kind}:${gameSessionId(activity)}`
}

/**
 * Метка редакции содержания: номер редакции каталога или неизменяемый файл выпуска манифеста.
 * Она же уходит в события параметром `edition` (design D9).
 */
export function gameEditionKey(activity: Pick<GameActivity, 'origin' | 'edition' | 'payloadUrl'>): string {
  return activity.origin === 'manifest' && activity.payloadUrl ? activity.payloadUrl : String(activity.edition)
}

const DEFAULT_WALK_GOAL = 6

/** Сколько заданий колоды выполнить до финала: правило первого выпуска или не больше шести. */
export function walkDeckGoal(activity: Pick<GameActivity, 'kind' | 'legacyId'>, ordinaryCardCount: number): number {
  const goal = (activity.legacyId && FIRST_RELEASE[gameTwinKey(activity)]?.goal) || DEFAULT_WALK_GOAL
  return Math.max(1, Math.min(goal, ordinaryCardCount))
}
