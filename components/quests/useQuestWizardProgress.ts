import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import type { QuestStep } from './types'

import { questStepsMissingForCompletion } from '@/utils/questCompletionPolicy'
import {
  GUEST_QUEST_STORAGE_PREFIX,
  QUEST_PROGRESS_PENDING_USER,
  QUEST_PROGRESS_USER_SUFFIX,
  questKeyFromProgressStorageKey,
} from '@/utils/questProgressStorage'
import {
  buildQuestCountModel,
  getQuestProgressSteps,
  getQuestDisplayProgressSteps,
  getQuestRouteGateSteps,
  type QuestCountModel,
  type QuestPointRole,
} from '@/utils/questCountModel'
import {
  isQuestProgressRunEnded,
  hasQuestProgressStarted,
  mergeQuestProgress,
  normalizeQuestProgressSnapshot,
  resumeQuestProgress,
  type QuestProgressSnapshot,
} from '@/utils/questProgressMerge'

const useCommitLayoutEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect

type QuestProgressStep = {
  id: string
  pointRole?: QuestPointRole
} & Partial<Pick<QuestStep, 'answer' | 'answerInput'>>

type QuestWizardProgressPayload = {
  currentIndex: number
  unlockedIndex: number
  answers: Record<string, string>
  attempts: Record<string, number>
  hints: Record<string, boolean>
  showMap: boolean
  completed?: boolean
  skipped?: Record<string, boolean>
  earlyFinish?: boolean
  /** Время снапшота и ответов по шагам — нужно для слияния между устройствами */
  updatedAt?: number
  answeredAt?: Record<string, number>
  /** Поколение: `id` строки, с которой копия согласована (#2033). 0 — ещё нет. */
  serverId?: number
}

type InitialQuestProgress = Omit<QuestWizardProgressPayload, 'serverId'> & {
  completionRejected?: boolean
  /**
   * `id` серверной строки. `null` — сервер подтвердил, что строки нет;
   * 0/нет поля — неизвестно (чтение упало, гость). Разница решает, можно ли
   * стереть копию прохождения, сброшенного на другом устройстве (#2033).
   */
  serverId?: number | null
}

// AsyncStorage-запись прогресса. Ключи index/unlocked исторические; completed,
// updatedAt и answeredAt добавлены для слияния между устройствами и отсутствуют
// в записях, созданных до этого — такие читаются как «время неизвестно».
// skipped и earlyFinish с #1632 уходят и на сервер (`quest_progress.skipped`,
// `early_finish`, добавлены бэкендом в #1454); в локальной записи они остаются,
// чтобы пропуск переживал офлайн до ближайшего PATCH. serverId — поколение
// копии (#2033): `id` строки, с которой она согласована; в записях до #2033 его
// нет, и они доливаются по-старому.
type StoredProgressRecord = Omit<QuestWizardProgressPayload, 'currentIndex' | 'unlockedIndex'> & {
  index: number
  unlocked: number
}

const snapshotFromRecord = (record: Partial<StoredProgressRecord> | null | undefined): QuestProgressSnapshot =>
  normalizeQuestProgressSnapshot({
    currentIndex: record?.index,
    unlockedIndex: record?.unlocked,
    answers: record?.answers,
    attempts: record?.attempts,
    hints: record?.hints,
    showMap: record?.showMap,
    completed: record?.completed,
    skipped: record?.skipped,
    earlyFinish: record?.earlyFinish,
    updatedAt: record?.updatedAt,
    answeredAt: record?.answeredAt,
    serverId: record?.serverId,
  })

const serializeRecord = (snapshot: QuestProgressSnapshot): string => JSON.stringify({
  index: snapshot.currentIndex,
  unlocked: snapshot.unlockedIndex,
  answers: snapshot.answers,
  attempts: snapshot.attempts,
  hints: snapshot.hints,
  showMap: snapshot.showMap,
  completed: snapshot.completed,
  skipped: snapshot.skipped,
  earlyFinish: snapshot.earlyFinish,
  updatedAt: snapshot.updatedAt,
  answeredAt: snapshot.answeredAt,
  serverId: snapshot.serverId,
})

// Ключ, по которому save-эффект узнаёт состояние, засеянное самим хуком. Только
// поля, живущие в React-state: времена в state не хранятся.
const stateFingerprint = (state: {
  currentIndex: number
  unlockedIndex: number
  answers: Record<string, string>
  attempts: Record<string, number>
  hints: Record<string, boolean>
  showMap: boolean
  skipped: Record<string, boolean>
  earlyFinish: boolean
}): string => JSON.stringify({
  index: state.currentIndex,
  unlocked: state.unlockedIndex,
  answers: state.answers,
  attempts: state.attempts,
  hints: state.hints,
  showMap: state.showMap,
  skipped: state.skipped,
  earlyFinish: state.earlyFinish,
})

const readStoredProgress = async (storageKey: string): Promise<QuestProgressSnapshot> => {
  const saved = await AsyncStorage.getItem(storageKey)
  if (!saved) return snapshotFromRecord(null)
  const { safeJsonParseString } = require('@/utils/safeJsonParse')
  const parsed = safeJsonParseString(saved, null) as Partial<StoredProgressRecord> | null
  return snapshotFromRecord(parsed)
}

type ProgressOwner = 'guest' | 'pending' | 'unknown' | `user:${string}`
type ProgressIdentity = { storageKey: string; questKey: string; owner: ProgressOwner }

const progressIdentity = (storageKey: string): ProgressIdentity => {
  const questKey = questKeyFromProgressStorageKey(storageKey)
  const suffix = storageKey.slice(questKey.length)
  const user = new RegExp(`^${QUEST_PROGRESS_USER_SUFFIX}(\\d+)$`).exec(suffix)
  const owner: ProgressOwner = storageKey === `${GUEST_QUEST_STORAGE_PREFIX}${questKey}` ? 'guest'
    : suffix === `${QUEST_PROGRESS_USER_SUFFIX}:${QUEST_PROGRESS_PENDING_USER}` ? 'pending'
      : user ? `user:${user[1]}` : 'unknown'
  return { storageKey, questKey, owner }
}

const identityScope = ({ storageKey, questKey, owner }: ProgressIdentity): string =>
  JSON.stringify([questKey, owner === 'unknown' ? storageKey : owner])

const answerTimes = (
  answers: Record<string, string>,
  previous: Record<string, string>,
  timestamps: Record<string, number>,
  now: number,
): Record<string, number> => {
  const result = { ...timestamps }
  for (const [stepId, value] of Object.entries(answers)) {
    if (value && previous[stepId] !== value) result[stepId] = now
  }
  for (const stepId of Object.keys(result)) if (!answers[stepId]) delete result[stepId]
  return result
}

type UseQuestWizardProgressParams = {
  allSteps: QuestProgressStep[]
  steps: QuestProgressStep[]
  countModel?: QuestCountModel
  storageKey: string
  initialProgress?: InitialQuestProgress
  onProgressChange?: (data: QuestWizardProgressPayload) => void
  /**
   * `serverId` — поколение стёртой копии: экран без прочитанной строки удаляет
   * на сервере её. `true` в ответе — удаление там ещё ждёт сети (#2043).
   */
  onProgressReset?: (serverId: number) => Promise<boolean> | void
}

export function useQuestWizardProgress({
  allSteps,
  steps,
  countModel,
  storageKey,
  initialProgress,
  onProgressChange,
  onProgressReset,
}: UseQuestWizardProgressParams) {
  const openingStepsRef = useRef(allSteps)
  const identity = progressIdentity(storageKey)
  const pendingOwner = identity.owner === 'pending'
  // Первый кадр рисуется уже по известному прогрессу: роут монтирует визард,
  // только когда гостевой или серверный прогресс прочитан. С дефолтами первый
  // кадр показывал интро, а через кадр load-эффект переводил на сохранённый
  // шаг — карточка шага прыгала при перезагрузке (CLS до 0,17, #2270).
  // Load-эффект по-прежнему сливает его с локальной копией.
  const [initialSnapshot] = useState(() => resumeQuestProgress(normalizeQuestProgressSnapshot(
    initialProgress && !pendingOwner ? { ...initialProgress, serverId: initialProgress.serverId ?? undefined } : null,
  ), allSteps))
  const [currentIndex, setCurrentIndex] = useState(initialSnapshot.currentIndex)
  const [unlockedIndex, setUnlockedIndex] = useState(initialSnapshot.unlockedIndex)
  const [answers, setAnswers] = useState<Record<string, string>>(initialSnapshot.answers)
  const [attempts, setAttempts] = useState<Record<string, number>>(initialSnapshot.attempts)
  const [hints, setHints] = useState<Record<string, boolean>>(initialSnapshot.hints)
  const [showMap, setShowMap] = useState(initialSnapshot.showMap)
  // Точки, которые игрок официально пропустил на карточке «эта точка далеко».
  // Пропуск обязан снимать точку с гейта финала: иначе обещание «квест
  // засчитается и без неё» не выполняется, а далёкая точка в СЕРЕДИНЕ маршрута
  // закрывает финал навсегда.
  const [skipped, setSkipped] = useState<Record<string, boolean>>(initialSnapshot.skipped)
  // Игрок закончил квест, не дойдя до точек за длинным перегоном. Хранится
  // отдельно от `completed`: `completed` монотонен и приходит в том числе с
  // сервера, и если в квест добавят шаг (#1431), прежний финишер иначе получил
  // бы форс-редирект в финал и чужую строку «дальние вы отложили».
  const [earlyFinish, setEarlyFinish] = useState(initialSnapshot.earlyFinish)
  // Смена владельца того же квеста прохождение продолжает (#1906). Эпоха
  // растёт только когда снимок заменяется, чтобы визард сбросил свои метки.
  const [reset, setReset] = useState<{ epoch: number; remote?: { storageKey: string; endedId: number } }>({ epoch: 0 })
  // Timestamp существует только для перехода incomplete → completed в текущей
  // смонтированной сессии. Гидратация уже завершённого прогресса его не ставит,
  // поэтому повторное открытие финала не создаёт новый retention-цикл.
  const [completionFinishedAt, setCompletionFinishedAt] = useState<number | null>(null)
  const resolvedCountModel = useMemo(
    () => countModel ?? buildQuestCountModel(steps, allSteps.find((step) => step.id === 'intro')),
    [allSteps, countModel, steps],
  )
  // Отпечаток состояния, которое хук засеял сам (слияние, AsyncStorage, сброс).
  // Save-эффект пропускает ровно его — без прежней гонки `suppressSave` с
  // `setTimeout(0)`, где лишний await в load-эффекте решал, сработает гейт или
  // нет. Стартовое значение гасит сейв стартового состояния на первом рендере.
  const seededSnapshotRef = useRef<string | null>(stateFingerprint(initialSnapshot))
  // Какой storageKey уже засеян бэкенд-прогрессом. initialProgress пересоздаётся
  // в роуте через useMemo на каждое setProgress (эхо нашего же debounced-сейва),
  // поэтому без этого гейта load-эффект перезапускался на каждое эхо и откатывал
  // currentIndex/answers к серверным значениям — отсюда «тап по ответу иногда
  // игнорируется и возвращает на тот же шаг».
  const backendSeededKey = useRef<string | null>(null)
  // Времена живут вне React-state: на рендер не влияют, а нужны только слиянию.
  const answeredAtRef = useRef<Record<string, number>>(initialSnapshot.answeredAt)
  const lastAnswersRef = useRef<Record<string, string>>(initialSnapshot.answers)
  const updatedAtRef = useRef(initialSnapshot.updatedAt)
  // Поколение копии (#2033) тоже не рендерится: оно едет в хранилище и в
  // отложенный снапшот, чтобы писатель не отдал его чужой строке.
  const serverIdRef = useRef(initialSnapshot.serverId)
  // Живое состояние для слияния серверных обновлений, пришедших во время сессии:
  // load-эффект асинхронный, замыкание успевает устареть.
  const liveSnapshotRef = useRef<QuestProgressSnapshot>(initialSnapshot)
  // The merged snapshot carries a monotonic *request* to finish (#1451).
  // It can come from guest storage or an old offline client. Only the current
  // account's live server row is authoritative for badges and analytics.
  const completionClaimRef = useRef(initialSnapshot.completed)
  const awaitingCreditRef = useRef<string | null>(null)
  const rejectedRef = useRef<InitialQuestProgress | null>(null)
  const hydrationVersionRef = useRef(0)
  const resetVersionRef = useRef(0)
  const mountedRef = useRef(true)
  const quarantinedRef = useRef<{
    scope: string
    snapshot: QuestProgressSnapshot
    finishedAt: number | null
  } | null>(null)
  // During a transition React may discard the entire render. Keep the candidate
  // with the React fields and publish it to asynchronous readers only at commit.
  const [boundary, setBoundary] = useState<{
    identity: ProgressIdentity
    provenance: ProgressOwner
    quarantine: typeof quarantinedRef.current
    seed: QuestProgressSnapshot | null
  }>(() => ({ identity, provenance: pendingOwner ? 'unknown' : identity.owner, quarantine: null, seed: null }))
  const contextRef = useRef(boundary)
  const changing = boundary !== contextRef.current
  const initialOwnersRef = useRef(new WeakMap<InitialQuestProgress, string>())
  const serverOwnersRef = useRef(new Map<number, string>())
  const resetInputsRef = useRef(new WeakSet<InitialQuestProgress>())
  const resetRowsRef = useRef(new Set<number>())
  // The same old row can reach us first via live state and again from disk.
  // Never clear the replacement game's new input on the second observation.
  const retireRemoteRun = useCallback((endedId: number) => {
    setReset(previous => previous.remote?.storageKey === storageKey && previous.remote.endedId === endedId
      ? previous
      : { epoch: previous.epoch + 1, remote: { storageKey, endedId } })
  }, [storageKey])
  useEffect(() => {
    if (reset.remote) resetRowsRef.current.add(reset.remote.endedId)
  }, [reset.remote])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      resetVersionRef.current += 1
    }
  }, [])

  const applyProgressState = useCallback((snapshot: QuestProgressSnapshot) => {
    setSkipped(snapshot.skipped)
    setEarlyFinish(snapshot.earlyFinish)
    setCurrentIndex(snapshot.currentIndex)
    setUnlockedIndex(snapshot.unlockedIndex)
    setAnswers(snapshot.answers)
    setAttempts(snapshot.attempts)
    setHints(snapshot.hints)
    setShowMap(snapshot.showMap)
  }, [])

  const publishSnapshot = useCallback((snapshot: QuestProgressSnapshot, markSeeded: boolean) => {
    answeredAtRef.current = snapshot.answeredAt
    lastAnswersRef.current = snapshot.answers
    updatedAtRef.current = snapshot.updatedAt
    serverIdRef.current = snapshot.serverId
    completionClaimRef.current = snapshot.completed
    seededSnapshotRef.current = markSeeded ? stateFingerprint(snapshot) : null
  }, [])

  // Состояние принадлежит квесту, а не хуку: на другом квесте оно обнуляется
  // тем же рендером, ДО save-эффекта. Иначе эффект успевал отправить ответы
  // прошлого квеста уже под новым ключом, а монотонный `completed` дарил новому
  // квесту чужой «Пройден» (#1906). Вход продолжает только текущую анонимную
  // сессию; pending не превращает известного владельца в нового гостя (#2850).
  const previousContext = boundary
  const sameQuest = previousContext.identity.questKey === identity.questKey
  const committed = contextRef.current
  const claimAnonymous = committed.identity.storageKey !== storageKey && committed.identity.questKey === identity.questKey
    && committed.provenance === 'guest' && identity.owner.startsWith('user:')

  // Старый server input может пережить pending и остаться тем же объектом при
  // новом аккаунте. Положительный id строки тоже адресован только своему owner.
  const scope = identityScope(identity)
  let acceptedInitial = pendingOwner ? undefined : initialProgress
  if (acceptedInitial) {
    const objectOwner = initialOwnersRef.current.get(acceptedInitial)
    const rowOwner = serverOwnersRef.current.get(Number(acceptedInitial.serverId))
    const anonymousScope = identityScope({ ...identity, owner: 'guest' })
    const permits = (owner: string | undefined) => !owner || owner === scope || (claimAnonymous && owner === anonymousScope)
    if (resetInputsRef.current.has(acceptedInitial) || resetRowsRef.current.has(Number(acceptedInitial.serverId))
      || !permits(objectOwner) || !permits(rowOwner)) acceptedInitial = undefined
  }

  const serverId = (changing ? boundary.seed?.serverId : undefined) ?? serverIdRef.current
  if (previousContext.identity.storageKey !== storageKey) {
    const continueAnonymous = sameQuest && previousContext.provenance === 'guest'
      && (identity.owner === 'guest' || pendingOwner || claimAnonymous)
    const restore = sameQuest && identity.owner.startsWith('user:')
      && quarantinedRef.current?.scope === identityScope(identity) ? quarantinedRef.current : null

    let quarantine = quarantinedRef.current
    if (sameQuest && previousContext.identity.owner.startsWith('user:') && pendingOwner) {
      const now = Date.now()
      const currentState = { currentIndex, unlockedIndex, answers, attempts, hints, showMap, skipped, earlyFinish }
      const changed = stateFingerprint(currentState) !== stateFingerprint(liveSnapshotRef.current)
      quarantine = {
        scope: identityScope(previousContext.identity),
        snapshot: normalizeQuestProgressSnapshot({
          ...currentState,
          completed: completionClaimRef.current || liveSnapshotRef.current.completed,
          updatedAt: changed ? now : updatedAtRef.current,
          answeredAt: answerTimes(answers, lastAnswersRef.current, answeredAtRef.current, now),
          serverId: serverIdRef.current,
        }),
        finishedAt: completionFinishedAt,
      }
    } else if (!pendingOwner || !sameQuest) quarantine = null

    const seed = continueAnonymous ? null : restore?.snapshot ?? normalizeQuestProgressSnapshot(null)
    if (seed) {
      applyProgressState(seed)
      setCompletionFinishedAt(restore?.finishedAt ?? null)
      setReset(previous => ({ epoch: previous.epoch + 1 }))
    }
    setBoundary({ identity, provenance: pendingOwner && sameQuest ? previousContext.provenance : identity.owner,
      quarantine, seed })
  } else if (acceptedInitial && isQuestProgressRunEnded(
    { serverId }, acceptedInitial.serverId === null ? null : acceptedInitial.serverId ?? 0,
  )) {
    // A confirmed reset wins even over a restored quarantine.
    const seed = normalizeQuestProgressSnapshot(acceptedInitial)
    retireRemoteRun(serverId)
    applyProgressState(seed)
    setCompletionFinishedAt(null)
    setBoundary({ ...boundary, quarantine: null, seed })
  }

  useCommitLayoutEffect(() => {
    openingStepsRef.current = allSteps
    if (acceptedInitial) {
      initialOwnersRef.current.set(acceptedInitial, scope)
      if (Number(acceptedInitial.serverId) > 0) serverOwnersRef.current.set(Number(acceptedInitial.serverId), scope)
    }
    if (contextRef.current === boundary) return
    contextRef.current = boundary
    quarantinedRef.current = boundary.quarantine
    awaitingCreditRef.current = null
    hydrationVersionRef.current += 1
    resetVersionRef.current += 1
    backendSeededKey.current = null
    if (boundary.seed) publishSnapshot(boundary.seed, true)
  })

  /**
   * Применить снапшот как собственный сид хука.
   * `markSeeded` = данные уже согласованы с источником (сервером/хранилищем) и
   * их не надо гнать обратно; иначе save-эффект отправит слитое на сервер.
   */
  const seedProgressState = useCallback((snapshot: QuestProgressSnapshot, markSeeded: boolean): Promise<void> => {
    publishSnapshot(snapshot, markSeeded)
    applyProgressState(snapshot)
    return AsyncStorage.setItem(storageKey, serializeRecord(snapshot)).catch(() => {})
  }, [applyProgressState, publishSnapshot, storageKey])

  useEffect(() => {
    const version = ++hydrationVersionRef.current
    let cancelled = false
    const active = () => !cancelled && hydrationVersionRef.current === version
      && contextRef.current.identity.storageKey === storageKey
    const liveSnapshot = () => normalizeQuestProgressSnapshot({
      ...liveSnapshotRef.current,
      answeredAt: answeredAtRef.current,
      updatedAt: updatedAtRef.current,
      serverId: serverIdRef.current,
    })
    const loadProgress = async () => {
      try {
        if (pendingOwner) return
        if (!acceptedInitial) {
          // Бэкенд-прогресс ещё не загружен — даём ему засеять состояние, когда придёт.
          backendSeededKey.current = null
          const local = await readStoredProgress(storageKey)
          if (!active()) return
          seedProgressState(resumeQuestProgress(mergeQuestProgress(liveSnapshot(), local).merged, openingStepsRef.current), true)
          return
        }

        const server = normalizeQuestProgressSnapshot({
          ...acceptedInitial,
          serverId: acceptedInitial.serverId ?? undefined,
        })
        // Что сервер подтвердил (#2033): `id` строки, `null` — строки нет, 0 —
        // ничего (чтение упало, гость). Стирать копию можно только по первым двум.
        const confirmedServerId = acceptedInitial.serverId === null ? null : server.serverId

        if (backendSeededKey.current === storageKey) {
          const live = liveSnapshot()
          // Прохождение сброшено на другом устройстве, пока квест открыт здесь:
          // экран узнал об этом от сервера. Берём сервер целиком, с курсором —
          // курсор закончившегося прохождения к новому не относится.
          if (isQuestProgressRunEnded(live, confirmedServerId)) {
            retireRemoteRun(live.serverId)
            awaitingCreditRef.current = null
            rejectedRef.current = null
            setCompletionFinishedAt(null)
            seedProgressState(server, true)
            return
          }
          // Квест уже засеян: это либо эхо собственного сейва, либо ответы
          // другого устройства, прилетевшие в ответе сервера. Сливаем аддитивно,
          // но курсор и карту не двигаем — игрок смотрит на этот экран.
          const { merged, localChanged } = mergeQuestProgress(live, server)
          if (!localChanged) return
          seedProgressState(
            { ...merged, currentIndex: live.currentIndex, showMap: live.showMap },
            true,
          )
          return
        }

        // Серверный прогресс мог отстать (ответы без сети до него не долетают,
        // баг 2026-07-28), а локальный — не знать про другое устройство. Поэтому
        // не выбираем победителя, а сливаем: ни один ответ не теряется.
        const local = await readStoredProgress(storageKey)
        if (!active()) return
        backendSeededKey.current = storageKey
        // Кроме копии прохождения, которое сброшено на другом устройстве: её
        // строки больше нет или на её месте новая. Долить её значит отменить
        // чужой сброс — копия стирается, остаётся то, что на сервере (#2033).
        const live = liveSnapshot()
        // Первый кадр уже засеян этим же server input. Его derived `completed`
        // не является отдельным действием игрока: слияние с ним помечает
        // серверный снимок «нужен push» и шлёт эхо (#2850). Живую сессию
        // сливаем только когда она отличается от этого сида — гостевой вход.
        const liveIsServerSeed = stateFingerprint(live) === stateFingerprint(resumeQuestProgress(server, openingStepsRef.current))
          && live.serverId === server.serverId
        const liveEnded = !liveIsServerSeed && isQuestProgressRunEnded(live, confirmedServerId)
        const localEnded = isQuestProgressRunEnded(local, confirmedServerId)
        if (liveEnded || localEnded) retireRemoteRun(liveEnded ? live.serverId : local.serverId)
        if (liveEnded) {
          awaitingCreditRef.current = null
          rejectedRef.current = null
          setCompletionFinishedAt(null)
        }
        const compatible = mergeQuestProgress(
          liveEnded || liveIsServerSeed ? null : live,
          localEnded ? null : local,
        ).merged
        const { merged, serverNeedsPush } = mergeQuestProgress(compatible, server)
        // Если серверу чего-то не хватает — не гасим save-эффект, он дольёт.
        seedProgressState(resumeQuestProgress(merged, openingStepsRef.current), !serverNeedsPush)
      } catch (error) {
        if (!active()) return
        const { devError } = require('@/utils/logger')
        devError('Error loading quest progress:', error)
      }
    }

    loadProgress()
    return () => { cancelled = true }
  }, [acceptedInitial, pendingOwner, retireRemoteRun, seedProgressState, storageKey])

  // Explicit backend roles own the denominator. An incomplete role contract
  // falls back to every numbered step without inspecting answer behavior.
  const requiredSteps = useMemo(
    () => getQuestProgressSteps(steps, resolvedCountModel),
    [resolvedCountModel, steps],
  )
  const routeGateSteps = useMemo(
    () => getQuestRouteGateSteps(steps, resolvedCountModel),
    [resolvedCountModel, steps],
  )
  // Пропущенная далёкая точка из гейта финала выпадает, но из знаменателя
  // «пройдено N из M» — нет: счётчик остаётся честным.
  const gatingSteps = useMemo(
    () => routeGateSteps.filter((step) => !skipped[step.id]),
    [routeGateSteps, skipped],
  )

  const completedSteps = useMemo(() => requiredSteps.filter((step) => answers[step.id]), [answers, requiredSteps])
  // Точки, которые ещё держат гейт финала: обязательные/финальная, без ответа и без
  // официального пропуска. Ссылка «Пропустить» (#1633) переносит игрока вперёд,
  // но точку с гейта не снимает — и до этого списка игрок никак не мог узнать,
  // что именно осталось за спиной и почему финал не открывается.
  const pendingSteps = useMemo(
    () => gatingSteps.filter((step) => !answers[step.id]),
    [answers, gatingSteps],
  )
  const requiredCount = requiredSteps.length
  const displaySteps = useMemo(
    () => getQuestDisplayProgressSteps(steps, resolvedCountModel),
    [steps, resolvedCountModel],
  )
  const displayTotal = displaySteps.length
  const displayCompleted = displaySteps.filter(step => !!answers[step.id]).length
  const progress = displayTotal > 0 ? displayCompleted / displayTotal : 0
  // Гейт маршрута закрыт: на каждой точке, которую игрок не пропустил, есть
  // ответ. Пропуск гейт сужает, поэтому гейт МОЖЕТ опуститься до пустого —
  // `[].every(...) === true`. Само по себе это НЕ означает пройденного квеста:
  // «пропустил всё подряд» тоже закрывает гейт при нуле ответов, поэтому
  // наружу отдаётся не эта величина, а `questFinished`/`questCompleted`.
  const routeGateClosed = steps.length > 0 && gatingSteps.every((step) => !!answers[step.id])
  // A fully classified route may have only optional/final points. Its threshold
  // is zero on the server. Merely opening such a quest must never create a run.
  const routeStarted = requiredCount > 0
    ? completedSteps.length > 0
    : steps.some(step => answers[step.id] || skipped[step.id]) || earlyFinish
  const questFinished = routeStarted && (routeGateClosed || earlyFinish)
  const stepsMissingForCompletion = questStepsMissingForCompletion(requiredCount, completedSteps.length)
  const completionEligible = questFinished && stepsMissingForCompletion === 0
  const questCompleted = completionEligible && acceptedInitial?.completed === true
    && Number(acceptedInitial.serverId) > 0 && identity.owner !== 'guest'
  // A later cursor-only PATCH does not retract the rejection. Keep the affected
  // answers editable until the player changes them, resets or earns credit.
  const rejection = acceptedInitial?.completionRejected ? acceptedInitial : changing ? null : rejectedRef.current
  const rejected = acceptedInitial?.completed || rejection?.serverId !== acceptedInitial?.serverId ? null : rejection
  const completionRejected = completionEligible && !!rejected
    && Object.entries(answers).every(([id, value]) => rejected.answers[id] === value)
    && Object.keys(skipped).every(id => skipped[id] === rejected.skipped?.[id])
    && earlyFinish === Boolean(rejected.earlyFinish)
  const partiallyCompleted = questFinished && !completionEligible

  useEffect(() => {
    if (questCompleted && awaitingCreditRef.current === storageKey) {
      awaitingCreditRef.current = null
      setCompletionFinishedAt(Date.now())
    }
  }, [questCompleted, storageKey])

  const retryCompletion = useCallback(() => {
    if (!completionEligible || questCompleted || pendingOwner || contextRef.current.identity.storageKey !== storageKey) return
    awaitingCreditRef.current = storageKey
    onProgressChange?.({ ...liveSnapshotRef.current, completed: true })
  }, [completionEligible, onProgressChange, pendingOwner, questCompleted, storageKey])

  // Прохождение неполное по воле игрока: пропущенная далёкая точка или финиш на
  // месте. Не то же самое, что «отвечено меньше, чем шагов»: в квест могли
  // добавить шаг уже после прохождения (#1431).
  const finishedEarly = earlyFinish || routeGateSteps.some((step) => skipped[step.id] && !answers[step.id])

  useEffect(() => {
    const fingerprint = stateFingerprint({ currentIndex, unlockedIndex, answers, attempts, hints, showMap, skipped, earlyFinish })
    // Наш собственный сид уже лежит и в состоянии, и в хранилище — не гоняем
    // его обратно на сервер эхом.
    if (seededSnapshotRef.current === fingerprint) {
      seededSnapshotRef.current = null
      return
    }
    seededSnapshotRef.current = null

    // Штампуем время ответа по каждому новому/изменившемуся шагу: без него
    // слияние с другим устройством не сможет разрешить коллизию одного шага.
    const now = Date.now()
    const answeredAt = answerTimes(answers, lastAnswersRef.current, answeredAtRef.current, now)
    answeredAtRef.current = answeredAt
    lastAnswersRef.current = answers
    updatedAtRef.current = now

    // Наружу (в хранилище и на сервер) `completed` монотонен: пересчёт на
    // устройстве, не знающем про пропуски, не должен отменять уже засчитанное
    // прохождение (#1451).
    // A server acknowledgement alone must never trigger a new save.
    const reportedCompleted = liveSnapshotRef.current.completed
    if (!completionClaimRef.current && reportedCompleted) awaitingCreditRef.current = storageKey
    completionClaimRef.current = reportedCompleted

    // Pending не адресован известному аккаунту. Анонимная сессия живёт в памяти;
    // private quarantine никогда не показывается и не записывается под этим key.
    if (pendingOwner) return

    AsyncStorage.setItem(storageKey, serializeRecord({
      currentIndex,
      unlockedIndex,
      answers,
      attempts,
      hints,
      showMap,
      completed: reportedCompleted,
      skipped,
      earlyFinish,
      updatedAt: now,
      answeredAt,
      serverId: serverIdRef.current,
    })).catch((error) => console.error('Error saving progress:', error))

    onProgressChange?.({
      currentIndex,
      unlockedIndex,
      answers,
      attempts,
      hints,
      showMap,
      completed: reportedCompleted,
      skipped,
      earlyFinish,
      updatedAt: now,
      answeredAt,
      serverId: serverIdRef.current,
    })
  }, [answers, attempts, completionEligible, currentIndex, earlyFinish, hints, onProgressChange, pendingOwner, showMap, skipped, storageKey, unlockedIndex])

  // Живой снимок для слияния серверных обновлений, прилетевших во время сессии.
  useCommitLayoutEffect(() => {
    rejectedRef.current = rejected
    liveSnapshotRef.current = normalizeQuestProgressSnapshot({
      currentIndex, unlockedIndex, answers, attempts, hints, showMap, skipped, earlyFinish,
      completed: !completionRejected && (completionEligible || completionClaimRef.current),
      updatedAt: updatedAtRef.current,
      answeredAt: answeredAtRef.current,
      serverId: serverIdRef.current,
    })
  })

  // #4170: граница — непрерывный префикс отвеченных или официально пропущенных
  // точек. Прыжок или ответ только на поздней точке не поднимает unlockedIndex
  // через неоткрытые: иначе они выглядят отложенными. Граница только растёт.
  useEffect(() => {
    let frontier = 0
    for (let i = 0; i < allSteps.length; i += 1) {
      const step = allSteps[i]
      if (!answers[step.id] && !skipped[step.id]) break
      frontier = i + 1
    }
    const nextReachable = Math.min(frontier, Math.max(allSteps.length - 1, 0))
    setUnlockedIndex((prev) => Math.max(prev, nextReachable))
  }, [allSteps, answers, skipped])

  const finishEarly = useCallback(() => {
    setEarlyFinish(true)
  }, [])

  // Пропуск далёкой точки. Монотонен, как и всё остальное в прогрессе: снять
  // отметку нельзя, но вернуться и ответить — можно, ответ и счётчик от этого
  // не страдают.
  const markStepSkipped = useCallback((stepId: string) => {
    setSkipped((prev) => (prev[stepId] ? prev : { ...prev, [stepId]: true }))
  }, [])

  // Экран сбрасывается сразу, а исход удаления строки на сервере приходит
  // отдельным промисом: без сети запрос висит до таймаута, и ждать его значило
  // бы держать на экране прежнее прохождение (#2043).
  const resetProgress = async (): Promise<{ serverDeletionPending: Promise<boolean> }> => {
    if (!mountedRef.current || contextRef.current.identity.storageKey !== storageKey) {
      return { serverDeletionPending: Promise.resolve(false) }
    }
    const resetVersion = ++resetVersionRef.current
    awaitingCreditRef.current = null
    rejectedRef.current = null
    hydrationVersionRef.current += 1
    quarantinedRef.current = null
    const resetRunServerId = serverIdRef.current
    if (resetRunServerId > 0) resetRowsRef.current.add(resetRunServerId)
    if (initialProgress && hasQuestProgressStarted(initialProgress)) resetInputsRef.current.add(initialProgress)
    // Consumer захватывает auth owner ПРИ ВЫЗОВЕ, а не после нашего storage await.
    // Намерение A должно дойти A, даже если экран к моменту remove уже принадлежит B.
    let serverDeletionPending: Promise<boolean>
    try {
      serverDeletionPending = Promise.resolve(onProgressReset?.(resetRunServerId)).then((pending) => pending === true)
    } catch (error) {
      serverDeletionPending = Promise.reject(error)
    }
    // Наблюдаем ранний отказ, пока local IO ждёт; возвращаем исходный rejecting Promise.
    void serverDeletionPending.catch(() => {})
    await AsyncStorage.removeItem(storageKey)
    if (!mountedRef.current || resetVersionRef.current !== resetVersion
      || contextRef.current.identity.storageKey !== storageKey) return { serverDeletionPending }
    // Сброс — единственная немонотонная операция: слияние её бы отменило,
    // поэтому чистим и локальные времена, чтобы старые ответы не «воскресли».
    const emptyState = normalizeQuestProgressSnapshot({ updatedAt: Date.now() })
    setCompletionFinishedAt(null)
    await seedProgressState(emptyState, true)
    return { serverDeletionPending }
  }

  return {
    currentIndex,
    setCurrentIndex,
    unlockedIndex,
    setUnlockedIndex,
    progressResetEpoch: reset.epoch,
    remoteReset: reset.remote,
    answers,
    setAnswers,
    attempts,
    setAttempts,
    hints,
    setHints,
    showMap,
    setShowMap,
    skipped,
    earlyFinish,
    completedSteps,
    /** Обязательные точки в порядке маршрута: первая из них — вход в игру (#2905). */
    requiredSteps,
    /** Гейтящие точки без ответа и без официального пропуска (#1633). */
    pendingSteps,
    requiredCount,
    displayTotal,
    displayCompleted,
    progress,
    /** Гейт маршрута закрыт. Не «квест пройден» — см. комментарий у вычисления. */
    routeGateClosed,
    questFinished,
    completionEligible,
    completionRejected,
    retryCompletion,
    questCompleted,
    partiallyCompleted,
    stepsMissingForCompletion,
    finishedEarly,
    completionFinishedAt,
    finishEarly,
    markStepSkipped,
    resetProgress,
  }
}
