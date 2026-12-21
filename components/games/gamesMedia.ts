import { useQuery } from '@tanstack/react-query'

import { fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { gameMediaLocation } from '@/utils/games/gameMediaLocation'
import { buildQuestPath, buildTravelPath, SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { isGamePhotoPath } from './gameQuestionData'
import { gameQueryKeys } from './gameQueryKeys'

const MEDIA_ROOT = '/travel-games-media'
const MANIFEST_URL = `${MEDIA_ROOT}/manifest.json`
const SLUG = /^[a-z0-9][a-z0-9_-]*$/

export type ColoringCollection = { id: string; title: string; pdfUrl: string; sheetCount: number }
export type ColoringSheet = { id: string; travelId: number; placeTitle: string; previewUrl: string; pdfUrl: string }
/**
 * Необязательные сведения о занятии в записи манифеста: название и условия как данные (#4267).
 * Старые сборки этих полей не читают; запись без них остаётся верной.
 */
export type ManifestActivityMeta = {
  title?: string
  summary?: string
  audience?: string[]
  ageMin?: number
  ageMax?: number
  playersMin?: number
  playersMax?: number
  minutesMin?: number
  minutesMax?: number
}
export type WalkDeck = { id: string; dataUrl: string; pdfUrl: string; meta: ManifestActivityMeta }
export type WalkCard = { title: string; body: string }
export type RoadQuiz = { id: string; dataUrl: string; meta: ManifestActivityMeta }
type QuizChoice = { id: string; label: string }
export const QUIZ_LEVELS = ['age-8-10', 'age-11-14', 'adult'] as const
export const QUIZ_ROUND_SIZE = 10
export type QuizLevel = (typeof QUIZ_LEVELS)[number]
export type QuizQuestion = {
  id: string
  prompt: string
  choices: QuizChoice[]
  correctChoiceId: string
  explanation: string
  sourceUrl: string
  level?: QuizLevel
  photo?: { url: string; alt: string }
  followUp?: { kind: 'travel' | 'quest'; href: string }
}
export type QuizEdition = { title: string; locale: string; questions: QuizQuestion[]; levels?: readonly QuizLevel[] }
export type RouteTaskEdition = {
  id: string; travelId: number; travelSlug: string; travelPath: string; title: string; locale: 'ru'; dataUrl: string
}
export type RouteTask = { id: string; pointId: number; title: string; instruction: string }
export type GamesMediaManifest = {
  revision: string
  coloringIndexUrl: string
  collections: ColoringCollection[]
  decks: WalkDeck[]
  quizzes: RoadQuiz[]
  routeTasks: RouteTaskEdition[]
}

const CONTENT_LOCALE = /^[a-z]{2}$/
const META_NUMBERS = ['ageMin', 'ageMax', 'playersMin', 'playersMax', 'minutesMin', 'minutesMax'] as const

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function label(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function id(value: unknown): value is string {
  return typeof value === 'string' && SLUG.test(value)
}

function mediaPath(value: unknown, revision: string, extension: 'json' | 'pdf' | 'webp'): value is string {
  const prefix = `${MEDIA_ROOT}/${revision}/`
  return typeof value === 'string' && value.startsWith(prefix) && value.endsWith(`.${extension}`) &&
    SLUG.test(value.slice(prefix.length, -extension.length - 1))
}

/** Неверное значение необязательного поля отбрасывает только это поле, не запись. */
function parseActivityMeta(entry: Record<string, unknown>): ManifestActivityMeta {
  const meta: ManifestActivityMeta = {}
  if (label(entry.title)) meta.title = entry.title.trim()
  if (label(entry.summary)) meta.summary = entry.summary.trim()
  if (Array.isArray(entry.audience)) meta.audience = entry.audience.filter((item): item is string => typeof item === 'string')
  for (const key of META_NUMBERS) {
    const value = entry[key]
    if (positiveInteger(value)) meta[key] = value
  }
  return meta
}

function parseWalkDecks(payload: unknown, revision: string): WalkDeck[] {
  if (!Array.isArray(payload)) return []
  const seen = new Set<string>()
  const decks: WalkDeck[] = []
  // Walk publications are optional. A broken deck entry must not hide coloring assets.
  for (const entry of payload) {
    const deck = record(entry)
    if (!deck || !id(deck.id) || seen.has(deck.id) ||
        !mediaPath(deck.dataUrl, revision, 'json') || !mediaPath(deck.pdfUrl, revision, 'pdf')) {
      continue
    }
    seen.add(deck.id)
    decks.push({ id: deck.id, dataUrl: deck.dataUrl, pdfUrl: deck.pdfUrl, meta: parseActivityMeta(deck) })
  }
  return decks
}

function parseRoadQuizzes(payload: unknown, revision: string): RoadQuiz[] {
  if (!Array.isArray(payload)) return []
  const quizzes: RoadQuiz[] = []
  const seen = new Set<string>()
  for (const entry of payload) {
    const quiz = record(entry)
    if (!quiz || !id(quiz.id) || seen.has(quiz.id) || !mediaPath(quiz.dataUrl, revision, 'json')) continue
    seen.add(quiz.id)
    quizzes.push({ id: quiz.id, dataUrl: quiz.dataUrl, meta: parseActivityMeta(quiz) })
  }
  return quizzes
}

function parseRouteTaskEditions(payload: unknown, revision: string): RouteTaskEdition[] {
  if (!Array.isArray(payload)) return []
  const editions: RouteTaskEdition[] = []
  const ids = new Set<string>()
  const travelIds = new Set<number>()
  const travelPaths = new Set<string>()
  for (const entry of payload) {
    const edition = record(entry)
    if (!edition || !id(edition.id) || ids.has(edition.id) ||
        !positiveInteger(edition.travelId) || travelIds.has(edition.travelId) ||
        !id(edition.travelSlug) || /^\d+$/.test(edition.travelSlug) ||
        !label(edition.title) || edition.locale !== 'ru' ||
        !mediaPath(edition.dataUrl, revision, 'json')) continue

    const travelPath = buildTravelPath(edition.travelSlug)
    if (!travelPath || travelPaths.has(travelPath)) continue

    ids.add(edition.id)
    travelIds.add(edition.travelId)
    travelPaths.add(travelPath)
    editions.push({
      id: edition.id, travelId: edition.travelId, travelSlug: edition.travelSlug, travelPath,
      title: edition.title, locale: edition.locale, dataUrl: edition.dataUrl,
    })
  }
  return editions
}

export function parseGamesMediaManifest(payload: unknown): GamesMediaManifest {
  const manifest = record(payload)
  if (!manifest || manifest.schemaVersion !== 1 || !id(manifest.revision) ||
      !mediaPath(manifest.coloringIndexUrl, manifest.revision, 'json') || !Array.isArray(manifest.collections)) {
    throw new Error('Invalid games media manifest')
  }
  const { revision, coloringIndexUrl } = manifest
  const seen = new Set<string>()
  const collections = manifest.collections.map((entry: unknown) => {
    const collection = record(entry)
    if (!collection || !id(collection.id) || seen.has(collection.id) || !label(collection.title) ||
        !mediaPath(collection.pdfUrl, revision, 'pdf') || !positiveInteger(collection.sheetCount)) {
      throw new Error('Invalid coloring collection')
    }
    seen.add(collection.id)
    return { id: collection.id, title: collection.title, pdfUrl: collection.pdfUrl, sheetCount: collection.sheetCount }
  })
  return {
    revision, coloringIndexUrl, collections,
    decks: parseWalkDecks(manifest.decks, revision),
    quizzes: parseRoadQuizzes(manifest.quizzes, revision),
    routeTasks: parseRouteTaskEditions(manifest.routeTasks, revision),
  }
}

/** Число заданий — правило публикации, не клиента (design D2): клиенту нужен хотя бы один шаг. */
export function parseRouteTasks(payload: unknown, edition: Pick<RouteTaskEdition, 'id' | 'travelId'>): RouteTask[] {
  const pack = record(payload)
  if (!pack || pack.schemaVersion !== 1 || pack.id !== edition.id || pack.travelId !== edition.travelId ||
      !Array.isArray(pack.tasks) || pack.tasks.length === 0) {
    throw new Error('Invalid route task edition')
  }
  const ids = new Set<string>()
  const pointIds = new Set<number>()
  return pack.tasks.map((entry: unknown) => {
    const task = record(entry)
    if (!task || !id(task.id) || ids.has(task.id) || !positiveInteger(task.pointId) ||
        pointIds.has(task.pointId) || !label(task.title) || !label(task.instruction)) {
      throw new Error('Invalid route task')
    }
    ids.add(task.id)
    pointIds.add(task.pointId)
    return { id: task.id, pointId: task.pointId, title: task.title, instruction: task.instruction }
  })
}

function isSourceUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

function parseQuizChoices(payload: unknown): QuizChoice[] {
  if (!Array.isArray(payload) || payload.length < 3 || payload.length > 4) {
    throw new Error('Invalid quiz choice list')
  }
  const ids = new Set<string>()
  const labels = new Set<string>()
  return payload.map((entry: unknown) => {
    const choice = record(entry)
    if (!choice || !id(choice.id) || ids.has(choice.id) || !label(choice.label)) {
      throw new Error('Invalid quiz choice')
    }
    const displayLabel = choice.label.trim()
    if (labels.has(displayLabel)) throw new Error('Duplicate quiz choice label')
    ids.add(choice.id)
    labels.add(displayLabel)
    return { id: choice.id, label: choice.label }
  })
}

function parseQuizPhoto(value: unknown): QuizQuestion['photo'] {
  const photo = record(value)
  if (!photo || !label(photo.alt) || typeof photo.url !== 'string') return undefined
  try {
    const url = new URL(photo.url, SITE_CANONICAL_ORIGIN)
    if (url.origin !== SITE_CANONICAL_ORIGIN || url.username || url.password || url.search || url.hash ||
        !isGamePhotoPath(url.pathname)) return undefined
    return { url: url.href, alt: photo.alt.trim() }
  } catch {
    return undefined
  }
}

function parseQuizFollowUp(value: unknown): QuizQuestion['followUp'] {
  const target = record(value)
  if (target?.kind === 'travel' && id(target.slug)) {
    const href = buildTravelPath(target.slug)
    if (href) return { kind: 'travel', href }
  }
  if (target?.kind === 'quest' && id(target.city) && id(target.quest)) {
    const href = buildQuestPath(target.city, target.quest)
    if (href) return { kind: 'quest', href }
  }
  return undefined
}

/**
 * `expectedId` — идентификатор выпуска, под которым содержание опубликовано в манифесте.
 * У занятия, родившегося в каталоге, его нет: содержание пришло по адресу самого занятия.
 */
export function parseRoadQuiz(payload: unknown, expectedId?: string): QuizEdition {
  const quiz = record(payload)
  if (!quiz || (quiz.schemaVersion !== 1 && quiz.schemaVersion !== 2) || (expectedId !== undefined && quiz.id !== expectedId) ||
      typeof quiz.locale !== 'string' || !CONTENT_LOCALE.test(quiz.locale) || !label(quiz.title) ||
      !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
    throw new Error('Invalid road quiz')
  }
  const versionTwo = quiz.schemaVersion === 2
  const seen = new Set<string>()
  const questions: QuizQuestion[] = quiz.questions.map((entry: unknown) => {
    const question = record(entry)
    if (!question || !id(question.id) || seen.has(question.id) || !label(question.prompt) ||
        !id(question.correctChoiceId) || !label(question.explanation) || !isSourceUrl(question.sourceUrl)) {
      throw new Error('Invalid quiz question')
    }
    const choices = parseQuizChoices(question.choices)
    if (!choices.some(choice => choice.id === question.correctChoiceId)) {
      throw new Error('Correct quiz choice is missing')
    }
    seen.add(question.id)
    const level = versionTwo ? QUIZ_LEVELS.find(candidate => candidate === question.level) : undefined
    if (versionTwo && !level) throw new Error('Invalid quiz level')
    const photo = versionTwo ? parseQuizPhoto(question.photo) : undefined
    const followUp = versionTwo ? parseQuizFollowUp(question.followUp) : undefined
    return {
      ...(level ? { level } : {}),
      ...(photo ? { photo } : {}),
      ...(followUp ? { followUp } : {}),
      id: question.id, prompt: question.prompt, choices, correctChoiceId: question.correctChoiceId,
      explanation: question.explanation, sourceUrl: question.sourceUrl,
    }
  })
  if (versionTwo && QUIZ_LEVELS.some(level => questions.filter(question => question.level === level).length <= QUIZ_ROUND_SIZE)) {
    throw new Error('Quiz level pool must exceed the round size')
  }
  return { title: quiz.title, locale: quiz.locale, questions, ...(versionTwo ? { levels: QUIZ_LEVELS } : {}) }
}

/** Последняя карточка — финал, поэтому колоде нужны хотя бы задание и финал. */
export function parseWalkCards(payload: unknown, expectedId?: string): WalkCard[] {
  const deck = record(payload)
  if (!deck || deck.schemaVersion !== 1 || (expectedId !== undefined && deck.id !== expectedId) ||
      !Array.isArray(deck.cards) || deck.cards.length < 2) {
    throw new Error('Invalid walk card list')
  }
  return deck.cards.map((entry: unknown) => {
    const card = record(entry)
    if (!card || !label(card.title) || !label(card.body)) throw new Error('Invalid walk card')
    return { title: card.title, body: card.body }
  })
}

export function parseColoringSheets(payload: unknown, revision: string): ColoringSheet[] {
  const index = record(payload)
  if (!index || index.schemaVersion !== 1 || !Array.isArray(index.sheets)) {
    throw new Error('Invalid coloring sheet index')
  }
  const seen = new Set<string>()
  return index.sheets.map((entry: unknown) => {
    const sheet = record(entry)
    if (!sheet || !id(sheet.id) || seen.has(sheet.id) || !positiveInteger(sheet.travelId) || !label(sheet.placeTitle) ||
        !mediaPath(sheet.previewUrl, revision, 'webp') || !mediaPath(sheet.pdfUrl, revision, 'pdf')) {
      throw new Error('Invalid coloring sheet')
    }
    seen.add(sheet.id)
    return {
      id: sheet.id, travelId: sheet.travelId, placeTitle: sheet.placeTitle,
      previewUrl: sheet.previewUrl, pdfUrl: sheet.pdfUrl,
    }
  })
}

export async function loadGamesMediaJson(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetchWithTimeout(gameMediaLocation(path), { credentials: 'omit', redirect: 'error', signal })
  if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
    throw new Error(`Games media response unavailable (${response.status})`)
  }
  return response.json()
}

/** `enabled: false` — манифест не запрашивается: блоку статьи без занятий первого выпуска он не нужен (#4275). */
export function useGamesMediaManifest({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: gameQueryKeys.mediaManifest(),
    queryFn: async ({ signal }) => parseGamesMediaManifest(await loadGamesMediaJson(MANIFEST_URL, signal)),
    enabled,
    staleTime: 60_000,
    retry: false,
  })
}

export function useColoringSheets({ enabled = true }: { enabled?: boolean } = {}) {
  const { data: manifest } = useGamesMediaManifest({ enabled })
  return useQuery({
    queryKey: gameQueryKeys.coloringSheetIndex(manifest?.coloringIndexUrl),
    queryFn: async ({ signal }) => manifest
      ? parseColoringSheets(await loadGamesMediaJson(manifest.coloringIndexUrl, signal), manifest.revision)
      : [],
    enabled: enabled && Boolean(manifest),
    staleTime: Infinity,
    retry: false,
  })
}

export function useRouteTasks(edition: RouteTaskEdition) {
  return useQuery({
    queryKey: gameQueryKeys.routeTasks(edition.dataUrl, edition.id, edition.travelId),
    queryFn: async ({ signal }) => parseRouteTasks(await loadGamesMediaJson(edition.dataUrl, signal), edition),
    staleTime: Infinity,
    retry: false,
    networkMode: 'always',
  })
}
