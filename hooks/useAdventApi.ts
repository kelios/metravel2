// Серверный стейт адвент-календаря (#2867): конфиг кампании, прогресс аккаунта
// и его синхронизация с локальным стором. Бэкенд — #2864. Пока эндпоинты
// отвечают 404, экран работает на бандловом конфиге и локальном прогрессе и
// честно показывает, что прогресс хранится только на этом устройстве.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  fetchAdventCampaign,
  fetchAdventProgress,
  normalizeAdventCampaign,
  syncAdventProgress,
} from '@/api/advent'
import { queryKeys } from '@/api/queryKeys'
import { readRetryTwice } from '@/utils/queryRetryPolicy'
import { ADVENT_CAMPAIGN_YEAR } from '@/constants/advent'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { ADVENT_GUEST_OWNER, useAdventProgressStore } from '@/stores/adventProgressStore'
import type { AdventCampaignConfig, AdventProgressSnapshot } from '@/types/advent'
import type { AdventProgressMaps } from '@/utils/advent/adventCalendar'
import { alignServerOwnedTasks, hasUnsyncedAdventProgress } from '@/utils/advent/adventProgressMerge'
import { isCurrentAdventClock } from '@/utils/advent/adventTimezone'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { useAdventSessionKey, useAdventClock } from '@/hooks/useAdventTimeZone'

/**
 * Серверный конфиг кампании, если бэкенд его отдаёт и он проходит проверку;
 * иначе `null` — экран остаётся на бандловом `data/advent/2026.json`, тот же
 * текст, что в статическом HTML.
 */
export function useAdventCampaignQuery(enabled = true): AdventCampaignConfig | null {
  const { data } = useQuery({
    queryKey: queryKeys.adventCampaign(ADVENT_CAMPAIGN_YEAR),
    queryFn: ({ signal }) => fetchAdventCampaign(signal),
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: readRetryTwice,
  })
  return useMemo(() => normalizeAdventCampaign(data, ADVENT_CAMPAIGN_YEAR), [data])
}

export function useAdventProgressQuery(enabled: boolean, timeZone: string | null, sessionKey: string | null, localDay: string) {
  const owner = useQueryOwner()
  return useQuery<AdventProgressSnapshot>({
    queryKey: queryKeys.adventProgress(owner, timeZone, sessionKey, localDay),
    queryFn: ({ signal }) => fetchAdventProgress(signal, timeZone, sessionKey, localDay),
    enabled: enabled && owner !== null && sessionKey !== null,
    // Таб остаётся смонтированным. Даже быстрый возврат из редактора должен
    // перечитать серверный зачёт, когда запрос снова включится по фокусу.
    staleTime: 0,
    refetchOnMount: 'always',
    retry: readRetryTwice,
  })
}

/**
 * `guest` — гость, синхронизировать нечего; `syncing` — идёт запрос;
 * `synced` — прогресс сохранён в аккаунте; `local` — сервер недоступен,
 * прогресс хранится только на этом устройстве.
 */
export type AdventSyncState = 'guest' | 'syncing' | 'synced' | 'local'

export type AdventServerSync = {
  state: AdventSyncState
  /** Серия, посчитанная сервером; `null`, пока прогресс не синхронизирован. */
  serverStreak: number | null
  /** Дверцы, задания которых сервер засчитал сам (без кнопки «Сделано») в этой сессии. */
  creditedDays: ReadonlySet<number>
}

const EMPTY_DAYS: ReadonlySet<number> = new Set<number>()

/** Дверцы/задания, которых в ответе сервера нет совсем (не только другая дата). */
const lacksOnServer = (local: AdventProgressMaps, server: AdventProgressMaps): boolean =>
  Object.keys(local.opened).some((day) => !server.opened[day]) ||
  Object.keys(local.tasksDone).some((day) => !server.tasksDone[day])

const signatureOf = (maps: AdventProgressMaps): string =>
  JSON.stringify([
    Object.entries(maps.opened).sort(),
    Object.entries(maps.tasksDone).sort(),
  ])

/**
 * Двусторонняя синхронизация прогресса аккаунта: серверное объединяется с
 * локальным, локальное, которого сервер не знает, уходит `POST` объединением.
 * Один и тот же снимок повторно не отправляется — если сервер его не принял
 * (например, не засчитывает ручные отметки), цикла запросов нет.
 */
export function useAdventServerSync(params: {
  ownerKey: string | null
  localProgress: AdventProgressMaps
  enabled: boolean
  isFocused: boolean
  /** Дверцы с серверным зачётом: их ручная отметка не отправляется и не считается несинхронизированной. */
  serverCreditedDays?: ReadonlySet<number>
}): AdventServerSync {
  const { ownerKey, localProgress: rawLocalProgress, enabled, serverCreditedDays = EMPTY_DAYS } = params
  const queryClient = useQueryClient()
  const owner = useQueryOwner()
  const isAccount = enabled && !!ownerKey && ownerKey !== ADVENT_GUEST_OWNER
  const sessionKey = useAdventSessionKey()
  const canSync = isAccount && owner !== null && ownerKey === `u${owner}` && sessionKey !== null
  const { timeZone, localDay } = useAdventClock(canSync && params.isFocused)
  const clockFresh = isCurrentAdventClock(timeZone, localDay) && sessionKey === getCatalogMatchScopeKey()
  const query = useAdventProgressQuery(canSync && params.isFocused, timeZone, sessionKey, localDay)
  const mergeOwner = useAdventProgressStore((state) => state.mergeOwner)
  const creditedScope = JSON.stringify([ownerKey, sessionKey, timeZone, localDay])
  const [credited, setCredited] = useState<{ scope: string; days: ReadonlySet<number> }>({ scope: creditedScope, days: EMPTY_DAYS })
  const attemptedSignature = useRef<string | null>(null)
  const localRef = useRef(rawLocalProgress)
  localRef.current = rawLocalProgress

  const mutation = useMutation({
    // Владелец едет в переменных: ответ пишется в кэш того, чей снимок ушёл, даже если сессия сменилась.
    mutationFn: ({ maps, timeZone: mutationZone, sessionKey: mutationSession, localDay: mutationDay }: {
      maps: AdventProgressMaps; owner: string | null; timeZone: string | null; sessionKey: string | null; localDay: string
    }) => syncAdventProgress(maps, mutationZone, mutationSession, mutationDay),
    // Летящий `GET` (фокус, возврат на экран) не должен перетереть ответ `POST` старым снимком.
    onMutate: ({ owner: mutationOwner, timeZone: mutationZone, sessionKey: mutationSession, localDay: mutationDay }) =>
      queryClient.cancelQueries({ queryKey: queryKeys.adventProgress(mutationOwner, mutationZone, mutationSession, mutationDay) }),
    onSuccess: (snapshot, { owner: mutationOwner, timeZone: mutationZone, sessionKey: mutationSession, localDay: mutationDay }) => {
      if (mutationSession !== getCatalogMatchScopeKey() || !isCurrentAdventClock(mutationZone, mutationDay)) return
      queryClient.setQueryData(queryKeys.adventProgress(mutationOwner, mutationZone, mutationSession, mutationDay), snapshot)
      // Синхронизация может выдать значок адвента — тост читает свежие достижения.
      void queryClient.invalidateQueries({ queryKey: queryKeys.achievementsMeAll(mutationOwner) })
    },
  })

  // Смена владельца (выход или другой аккаунт): отметки и отправленный снимок
  // прежнего не переносятся. Объявлен до эффекта слияния, чтобы на монтировании
  // не стереть отметки, выставленные по кэшу.
  useEffect(() => {
    attemptedSignature.current = null
    setCredited({ scope: creditedScope, days: EMPTY_DAYS })
  }, [isAccount, creditedScope])

  // Сервер → локальный стор. Задания, которые сервер засчитал, а локально их
  // не было, — это автозачёт действия сайта: показываем отметку «засчитано».
  const serverData = canSync && clockFresh ? query.data : undefined
  useEffect(() => {
    if (!serverData || !ownerKey || sessionKey !== getCatalogMatchScopeKey() || !isCurrentAdventClock(timeZone, localDay)) return
    const local = localRef.current
    // Только сегодняшние: на новом устройстве локально пусто, и задания, отмеченные
    // «Сделано» на другом, не должны выглядеть автозачётом.
    const today = localDay
    const credited = Object.entries(serverData.tasksDone)
      .filter(([day, date]) => !local.tasksDone[day] && date === today)
      .map(([day]) => Number(day))
    if (credited.length > 0) {
      setCredited((prev) => {
        const next = new Set(prev.scope === creditedScope ? prev.days : EMPTY_DAYS)
        credited.forEach((day) => next.add(day))
        return { scope: creditedScope, days: next }
      })
    }
    mergeOwner(ownerKey, serverData)
  }, [serverData, ownerKey, mergeOwner, timeZone, sessionKey, localDay, creditedScope])

  // Локальный → сервер. Задания с серверным зачётом сверяются по ответу сервера.
  const localProgress = useMemo(
    () => alignServerOwnedTasks(rawLocalProgress, serverData, serverCreditedDays),
    [rawLocalProgress, serverData, serverCreditedDays],
  )
  const syncRef = useRef(localProgress)
  syncRef.current = localProgress
  const signature = signatureOf(localProgress)
  // Отправляем только после того, как серверное уже влито в локальное, —
  // иначе первым уйдёт неполный снимок и сразу за ним второй.
  const needsPush =
    !!serverData &&
    !hasUnsyncedAdventProgress(serverData, localProgress) &&
    hasUnsyncedAdventProgress(localProgress, serverData)
  const { mutate, isPending: isPushing } = mutation
  useEffect(() => {
    if (!canSync || !clockFresh || !params.isFocused || !needsPush || isPushing || attemptedSignature.current === signature) return
    attemptedSignature.current = signature
    mutate({ maps: syncRef.current, owner, timeZone, sessionKey, localDay })
  }, [canSync, clockFresh, params.isFocused, needsPush, isPushing, signature, mutate, owner, timeZone, sessionKey, localDay])

  let state: AdventSyncState
  if (!isAccount) state = 'guest'
  else if (canSync && params.isFocused && !clockFresh) state = 'syncing'
  else if (query.isError || (mutation.isError && attemptedSignature.current === signature)) state = 'local'
  // `isLoading`, а не `isPending`: у выключенного запроса без данных `isPending` вечно true.
  else if (!serverData) state = query.isLoading ? 'syncing' : 'local'
  // Серверное ещё не влито в локальное (эффект слияния — следующий рендер) или идёт `POST`.
  else if (
    isPushing ||
    hasUnsyncedAdventProgress(serverData, localProgress) ||
    (needsPush && attemptedSignature.current !== signature)
  )
    state = 'syncing'
  // Сервер принял `POST`, но часть локального в ответе отсутствует (например,
  // отклонил дверцу) — это не «сохранено в аккаунте».
  else if (lacksOnServer(localProgress, serverData)) state = 'local'
  else state = 'synced'

  return {
    state,
    serverStreak: state === 'synced' && serverData ? serverData.streak : null,
    creditedDays: clockFresh && credited.scope === creditedScope ? credited.days : EMPTY_DAYS,
  }
}
