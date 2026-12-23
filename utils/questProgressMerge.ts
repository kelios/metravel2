// utils/questProgressMerge.ts
// Слияние прогресса квеста между устройствами без правок бэкенда.
//
// Прогресс монотонен: отвеченный шаг не может стать неотвеченным, открытый шаг —
// закрытым. Поэтому объединение не требует новой схемы на сервере:
//   answers        — объединение ключей (коллизия одного шага решается временем)
//   attempts       — max по ключу
//   hints          — логическое ИЛИ по ключу
//   unlockedIndex  — max
//   completed      — ИЛИ. Понижать нельзя: прогресс старого клиента или запись,
//                    созданная до серверных полей #1454, ещё может не содержать
//                    `skipped`; `completed: false` не должно отнять у игрока
//                    «Пройден» и единицу счётчика прохождений (#1451)
//   skipped        — логическое ИЛИ по ключу (с #1632 синхронизируется сервером)
//   earlyFinish    — ИЛИ (с #1632 синхронизируется сервером)
//   currentIndex, showMap — last-writer-wins (косметика: где курсор и включена ли
//                    карта; это не данные прохождения)
//
// Монотонность держится только внутри ОДНОГО прохождения. Сброс удаляет
// серверную строку, и следующее прохождение получает новую: `id` строки — это
// поколение прохождения (#2033). Копии разных поколений не объединяются —
// выигрывает целиком более новая, иначе сброшенное прохождение воскресает
// «Пройденным» из копии другого устройства.
//
// Времена живут только на клиенте: `updatedAt` для снапшота и `answeredAt` по
// шагам. С сервера доступен лишь глобальный `updated_at`, поэтому у серверных
// ответов время шага = время серверной записи. При любом исходе «отвеченность»
// шага сохраняется — теряется максимум текст одного одновременно введённого
// ответа.
import type { ApiQuestProgress } from '@/api/quests'

export type QuestProgressSnapshot = {
    currentIndex: number
    unlockedIndex: number
    answers: Record<string, string>
    attempts: Record<string, number>
    hints: Record<string, boolean>
    showMap: boolean
    /** Local snapshots request completion. Only a server response confirms it. */
    completed: boolean
    /** Transient response metadata for the active screen, never sent to the server. */
    completionRejected?: boolean
    /**
     * Точки, которые игрок официально пропустил (далёкие, #1432). Бэкенд хранит
     * их с #1454 (`quest_progress.skipped`), поэтому поле входит и в payload, и
     * в отпечаток сервера: пропуск обязан пережить смену устройства, иначе
     * засчитанное прохождение выглядит незаконченным (#1632).
     */
    skipped: Record<string, boolean>
    /** Игрок закрыл квест на месте, не дойдя до далёких точек. Тоже на сервере. */
    earlyFinish: boolean
    /** epoch ms последнего изменения снапшота; 0 — время неизвестно (легаси-запись) */
    updatedAt: number
    /** epoch ms ответа по шагам; для серверных данных подставляется updatedAt записи */
    answeredAt: Record<string, number>
    /**
     * Поколение: `id` серверной строки, с которой копия согласована (#2033).
     * 0 — копия сервера ещё не встречала: прохождение без сети или запись версии
     * до #2033. Такая копия доливается по-старому (#1803). На сервер поле не
     * уходит — строка и так знает свой `id`.
     */
    serverId: number
}

/** Bootstrap may confirm that no server row exists; normalized snapshots use 0. */
type QuestProgressSnapshotInput = Omit<Partial<QuestProgressSnapshot>, 'serverId'> & {
    serverId?: number | null
}

/**
 * Снапшот принадлежит прохождению, которого на сервере больше нет (#2033):
 * строку удалили «Сбросить» на другом устройстве или создали на её месте новую.
 * Писать такой снапшот нельзя ни в новую строку, ни в чужую — сброшенное
 * прохождение воскресло бы «Пройденным». `current` — строка квеста сейчас,
 * `null` — строки нет.
 *
 * Живёт здесь, а не в `@/api/quests`, который её бросает: API-модуль тесты
 * частично мокают, и `instanceof` против мока сломал бы обработку ошибки.
 */
export class QuestProgressLineageMismatch extends Error {
    constructor(
        public questId: string,
        public lineageId: number,
        public current: ApiQuestProgress | null,
    ) {
        super(`Quest progress ${lineageId} of quest ${questId} no longer exists`)
        this.name = 'QuestProgressLineageMismatch'
    }
}

export type QuestProgressMergeResult = {
    merged: QuestProgressSnapshot
    /** Слитое отличается от локального — нужно обновить state и AsyncStorage */
    localChanged: boolean
    /** Слитое отличается от серверного — нужен PATCH */
    serverNeedsPush: boolean
}

/** Поля, которые реально хранит бэкенд (по ним считается serverNeedsPush) */
export type QuestProgressServerPayload = {
    current_index: number
    unlocked_index: number
    answers: Record<string, string>
    attempts: Record<string, number>
    hints: Record<string, boolean>
    show_map: boolean
    completed: boolean
    skipped: Record<string, boolean>
    early_finish: boolean
}

const asRecord = <T>(value: unknown): Record<string, T> =>
    value && typeof value === 'object' ? { ...(value as Record<string, T>) } : {}

const toFiniteNumber = (value: unknown, fallback = 0): number => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
}

// Legacy clients could store a boolean instead of the player's text. Such a
// value cannot verify a step. Keep it editable and out of the guest handoff.
const answerStrings = (raw: unknown): Record<string, string> =>
    Object.fromEntries(Object.entries(asRecord<unknown>(raw)).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
            && (!entry[1] || Boolean(entry[1].trim())) && Array.from(entry[1]).length <= 512,
    ))

/** Сколько шагов отвечено — пустая строка ответом не считается. */
export const countAnsweredSteps = (answers: Record<string, string> | undefined): number =>
    answers ? Object.values(answers).filter(Boolean).length : 0

export const normalizeQuestProgressSnapshot = (
    raw: QuestProgressSnapshotInput | null | undefined,
): QuestProgressSnapshot => ({
    currentIndex: toFiniteNumber(raw?.currentIndex),
    unlockedIndex: toFiniteNumber(raw?.unlockedIndex),
    answers: answerStrings(raw?.answers),
    attempts: asRecord<number>(raw?.attempts),
    hints: asRecord<boolean>(raw?.hints),
    showMap: raw?.showMap !== false,
    completed: raw?.completed === true,
    ...(raw?.completionRejected && { completionRejected: true }),
    skipped: asRecord<boolean>(raw?.skipped),
    earlyFinish: Boolean(raw?.earlyFinish),
    updatedAt: toFiniteNumber(raw?.updatedAt),
    answeredAt: asRecord<number>(raw?.answeredAt),
    serverId: Math.max(0, toFiniteNumber(raw?.serverId)),
})

/**
 * Снапшот описывает НАЧАТОЕ прохождение, а не просто открытый экран (#1803).
 *
 * До #1803 строка прохождения создавалась при загрузке экрана квеста, и восемь
 * записей прода из сорока восьми оказались просмотрами без единого действия.
 * Признак старта — любой след действия игрока: ответ (включая «Начать квест»,
 * который пишет ключ `intro`), неверная попытка, открытая подсказка, пропуск
 * точки, досрочный финиш, зачёт или уход с нулевого шага.
 *
 * `showMap` в признак НЕ входит: карта показывается по умолчанию
 * (`normalizeQuestProgressSnapshot` считает её включённой, пока не сказано
 * обратное), и её переключение прохождением не является.
 */
export const hasQuestProgressStarted = (
    raw: QuestProgressSnapshotInput | null | undefined,
): boolean => {
    if (!raw) return false
    const snapshot = normalizeQuestProgressSnapshot(raw)
    return (
        countAnsweredSteps(snapshot.answers) > 0 ||
        Object.keys(snapshot.attempts).length > 0 ||
        Object.values(snapshot.hints).some(Boolean) ||
        Object.values(snapshot.skipped).some(Boolean) ||
        snapshot.completed ||
        snapshot.earlyFinish ||
        snapshot.currentIndex > 0 ||
        snapshot.unlockedIndex > 0
    )
}

/**
 * A saved cursor is a reading position, not the next playable point.
 * On reopening only, leave an answered/skipped point for the first reachable
 * unanswered point. Never unlock new points or move a finished route.
 */
export function resumeQuestProgress(
    snapshot: QuestProgressSnapshot,
    allSteps: readonly { id: string }[],
): QuestProgressSnapshot {
    const current = allSteps[snapshot.currentIndex]
    if (snapshot.completed || snapshot.earlyFinish || !current || (!snapshot.answers[current.id] && !snapshot.skipped[current.id])) {
        return snapshot
    }
    const index = allSteps.findIndex((step, index) =>
        index <= snapshot.unlockedIndex && !snapshot.answers[step.id] && !snapshot.skipped[step.id]
        && step.id !== 'intro',
    )
    return index < 0 || index === snapshot.currentIndex ? snapshot : { ...snapshot, currentIndex: index }
}

/** ISO-время серверной записи → epoch ms (0, если разобрать не удалось). */
export const parseServerUpdatedAt = (isoDate: string | null | undefined): number => {
    if (!isoDate) return 0
    const parsed = Date.parse(isoDate)
    return Number.isFinite(parsed) ? parsed : 0
}

export const snapshotFromServerProgress = (
    progress: Pick<
        ApiQuestProgress,
        'current_index' | 'unlocked_index' | 'answers' | 'attempts' | 'hints' | 'show_map' | 'completed'
    > & {
        /** `id` строки — поколение прохождения (#2033). */
        id?: ApiQuestProgress['id'] | null
        updated_at?: string | null
        completionRejected?: boolean
        // Сервер старше #1454 полей не отдаёт: читаем их как «пропусков нет».
        skipped?: ApiQuestProgress['skipped'] | null
        early_finish?: ApiQuestProgress['early_finish'] | null
    },
): QuestProgressSnapshot => {
    const updatedAt = parseServerUpdatedAt(progress.updated_at)
    const answers = asRecord<string>(progress.answers)
    // У сервера нет per-step времени: считаем, что все его ответы записаны
    // временем самой записи.
    const answeredAt: Record<string, number> = {}
    if (updatedAt > 0) {
        for (const stepId of Object.keys(answers)) {
            if (answers[stepId]) answeredAt[stepId] = updatedAt
        }
    }

    return normalizeQuestProgressSnapshot({
        currentIndex: progress.current_index,
        unlockedIndex: progress.unlocked_index,
        answers,
        attempts: progress.attempts,
        hints: progress.hints,
        showMap: progress.show_map,
        completed: progress.completed,
        completionRejected: progress.completionRejected,
        skipped: progress.skipped ?? undefined,
        earlyFinish: progress.early_finish ?? undefined,
        updatedAt,
        answeredAt,
        serverId: progress.id ?? undefined,
    })
}

export const toQuestProgressServerPayload = (
    snapshot: QuestProgressSnapshot,
): QuestProgressServerPayload => ({
    current_index: snapshot.currentIndex,
    unlocked_index: snapshot.unlockedIndex,
    answers: answerStrings(snapshot.answers),
    attempts: snapshot.attempts,
    hints: snapshot.hints,
    show_map: snapshot.showMap,
    completed: snapshot.completed,
    skipped: snapshot.skipped,
    early_finish: snapshot.earlyFinish,
})

const answeredTime = (snapshot: QuestProgressSnapshot, stepId: string): number =>
    toFiniteNumber(snapshot.answeredAt[stepId], snapshot.updatedAt) || snapshot.updatedAt

/**
 * Кому принадлежит курсор (currentIndex/showMap). Обычный LWW по времени, но у
 * записей, сделанных до появления `updatedAt`, времени нет — тогда курсор отдаём
 * тому, кто прошёл дальше, иначе после обновления приложения игрока выбрасывало
 * бы на нулевой шаг.
 */
const localOwnsCursor = (local: QuestProgressSnapshot, server: QuestProgressSnapshot): boolean => {
    // У свежей пустой записи есть время создания, но нет позиции игрока.
    if (local.currentIndex > 0 && !hasQuestProgressStarted(server)) return true
    if (local.updatedAt > 0 && server.updatedAt > 0) return local.updatedAt >= server.updatedAt
    const localAnswered = countAnsweredSteps(local.answers)
    const serverAnswered = countAnsweredSteps(server.answers)
    if (localAnswered !== serverAnswered) return localAnswered > serverAnswered
    return true
}

const mergeAnswers = (
    local: QuestProgressSnapshot,
    server: QuestProgressSnapshot,
): Record<string, string> => {
    const merged: Record<string, string> = {}
    const stepIds = new Set([...Object.keys(local.answers), ...Object.keys(server.answers)])

    for (const stepId of stepIds) {
        const localAnswer = local.answers[stepId]
        const serverAnswer = server.answers[stepId]

        // Монотонность: если одна сторона шаг не отвечала (или ответ пустой),
        // берём непустой ответ другой стороны.
        if (!localAnswer) {
            if (serverAnswer) merged[stepId] = serverAnswer
            continue
        }
        if (!serverAnswer || localAnswer === serverAnswer) {
            merged[stepId] = localAnswer
            continue
        }

        // Один и тот же шаг отвечен по-разному — решает время ответа.
        merged[stepId] =
            answeredTime(local, stepId) >= answeredTime(server, stepId) ? localAnswer : serverAnswer
    }

    return merged
}

const mergeAnsweredAt = (
    local: QuestProgressSnapshot,
    server: QuestProgressSnapshot,
    mergedAnswers: Record<string, string>,
): Record<string, number> => {
    const merged: Record<string, number> = {}
    for (const stepId of Object.keys(mergedAnswers)) {
        const stamp = Math.max(
            toFiniteNumber(local.answeredAt[stepId]),
            toFiniteNumber(server.answeredAt[stepId]),
        )
        if (stamp > 0) merged[stepId] = stamp
    }
    return merged
}

const mergeNumberRecords = (
    left: Record<string, number>,
    right: Record<string, number>,
): Record<string, number> => {
    const merged: Record<string, number> = {}
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        merged[key] = Math.max(toFiniteNumber(left[key]), toFiniteNumber(right[key]))
    }
    return merged
}

const mergeBooleanRecords = (
    left: Record<string, boolean>,
    right: Record<string, boolean>,
): Record<string, boolean> => {
    const merged: Record<string, boolean> = {}
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        merged[key] = Boolean(left[key]) || Boolean(right[key])
    }
    return merged
}

const sortRecord = <T>(record: Record<string, T>): Record<string, T> => {
    const sorted: Record<string, T> = {}
    for (const key of Object.keys(record).sort()) sorted[key] = record[key]
    return sorted
}

// Порядок ключей фиксирован литералом, вложенные записи предварительно
// отсортированы — сравнение отпечатков не зависит от порядка вставки.
const serverFingerprint = (snapshot: QuestProgressSnapshot): string =>
    JSON.stringify({
        currentIndex: snapshot.currentIndex,
        unlockedIndex: snapshot.unlockedIndex,
        answers: sortRecord(snapshot.answers),
        attempts: sortRecord(snapshot.attempts),
        hints: sortRecord(snapshot.hints),
        showMap: snapshot.showMap,
        completed: snapshot.completed,
        skipped: sortRecord(snapshot.skipped),
        earlyFinish: snapshot.earlyFinish,
    })

// `skipped`/`earlyFinish` ушли в отпечаток сервера (#1632) и здесь больше не
// дублируются: локальный отпечаток добавляет к серверному только то, чего на
// сервере нет, — поштучные времена ответов и поколение. Копия, узнавшая `id`
// своей строки, изменилась и обязана его сохранить (#2033).
const localFingerprint = (snapshot: QuestProgressSnapshot): string =>
    [
        serverFingerprint(snapshot),
        JSON.stringify(sortRecord(snapshot.answeredAt)),
        snapshot.serverId,
    ].join('|')

/**
 * Копия принадлежит прохождению, которого на сервере больше нет (#2033): строку
 * удалили «Сбросить» на другом устройстве или создали на её месте новую.
 *
 * `serverId` — что сервер ПОДТВЕРДИЛ: `id` строки, `null` — строки нет, 0 —
 * неизвестно (чтение упало или его не было). Копия без поколения закончившейся
 * не бывает: её офлайн-прохождение ещё не встречало сервер (#1803).
 */
export const isQuestProgressRunEnded = (
    local: Pick<QuestProgressSnapshot, 'serverId'>,
    serverId: number | null,
): boolean =>
    local.serverId > 0 && (serverId === null || (serverId > 0 && serverId !== local.serverId))

/**
 * Слияние локального и серверного прогресса без потери ответов.
 *
 * Оба аргумента — снапшоты одного квеста. `localChanged` говорит, что слитое
 * надо применить на устройстве, `serverNeedsPush` — что его надо отправить
 * PATCH-ем (если оба false, стороны уже согласованы и делать нечего).
 */
export function mergeQuestProgress(
    localRaw: Partial<QuestProgressSnapshot> | null | undefined,
    serverRaw: Partial<QuestProgressSnapshot> | null | undefined,
): QuestProgressMergeResult {
    const local = normalizeQuestProgressSnapshot(localRaw)
    const server = normalizeQuestProgressSnapshot(serverRaw)

    // Разные поколения — разные прохождения (#2033): объединение подарило бы
    // новому прохождению ответы и «Пройден» сброшенного. Выигрывает целиком
    // более новое: `id` строк растут и не переиспользуются. Порядок аргументов
    // тут не важен — очередь сливает два локальных снапшота.
    if (local.serverId > 0 && server.serverId > 0 && local.serverId !== server.serverId) {
        const newer = local.serverId > server.serverId ? local : server
        return {
            merged: newer,
            localChanged: localFingerprint(newer) !== localFingerprint(local),
            serverNeedsPush: serverFingerprint(newer) !== serverFingerprint(server),
        }
    }

    const answers = mergeAnswers(local, server)
    const cursorSource = localOwnsCursor(local, server) ? local : server

    const merged: QuestProgressSnapshot = {
        currentIndex: cursorSource.currentIndex,
        unlockedIndex: Math.max(local.unlockedIndex, server.unlockedIndex),
        answers,
        attempts: mergeNumberRecords(local.attempts, server.attempts),
        hints: mergeBooleanRecords(local.hints, server.hints),
        showMap: cursorSource.showMap,
        completed: local.completed || server.completed,
        skipped: mergeBooleanRecords(local.skipped, server.skipped),
        earlyFinish: local.earlyFinish || server.earlyFinish,
        updatedAt: Math.max(local.updatedAt, server.updatedAt),
        answeredAt: mergeAnsweredAt(local, server, answers),
        // Одно поколение или копия без него: слитое принадлежит известной строке.
        serverId: server.serverId || local.serverId,
    }

    return {
        merged,
        localChanged: localFingerprint(merged) !== localFingerprint(local),
        serverNeedsPush: serverFingerprint(merged) !== serverFingerprint(server),
    }
}

// Только накопительная часть прохождения: курсор и карта принадлежат последнему
// экрану и накопленным не считаются. Строится из серверного отпечатка, чтобы
// новое поле сервера не пришлось дописывать в два списка.
const accumulatedFingerprint = (snapshot: QuestProgressSnapshot): string =>
    serverFingerprint({ ...snapshot, currentIndex: 0, unlockedIndex: 0, showMap: true })

/**
 * Сервер уже знает всё, что накопил снапшот: слияние не добавляет ему ни
 * ответа, ни попытки, ни подсказки, ни отметки. Снапшот закончившегося
 * поколения покрыт по определению — доставлять его некуда (#2033).
 */
export function isQuestProgressCoveredBy(
    localRaw: Partial<QuestProgressSnapshot> | null | undefined,
    serverRaw: Partial<QuestProgressSnapshot> | null | undefined,
): boolean {
    const server = normalizeQuestProgressSnapshot(serverRaw)
    // The server received all the progress but rejected the finish. Do not
    // resubmit an identical claim on every connectivity event. New answers
    // or skips still leave the queued snapshot uncovered.
    const { merged } = mergeQuestProgress(
        server.completionRejected ? { ...localRaw, completed: false } : localRaw,
        server,
    )
    return accumulatedFingerprint(merged) === accumulatedFingerprint(server)
}
