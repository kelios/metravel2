import { readRetryTwice } from '@/utils/queryRetryPolicy';
// hooks/useTripGearApi.ts
// React Query для чеклиста снаряжения поездки (#1839).
//
// Кэш чеклиста правится точечно ответом сервера, а не инвалидацией: чип статуса
// переключается тапом и должен отвечать мгновенно, а полный рефетч после каждого
// PATCH возвращал бы список на один кадр в прежнее состояние.

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import {
  addTripGearItem,
  applyTripGearTemplate,
  deleteTripGearItem,
  editTripGearItem,
  type EditTripGearInput,
  fetchTripGear,
  updateTripGearItem,
  type AddTripGearInput,
  type DeleteTripGearInput,
  type TripGearItem,
  type TripGearScope,
  type UpdateTripGearInput,
} from '@/api/plannedTripsGear'

import { queryKeys } from '@/api/queryKeys'

const STALE_TIME = 60 * 1000

// 401/403 не чинятся повтором, а 404/501 означают «эндпоинта нет» — повтор
// такого запроса только задерживает показ пустого состояния.

const gearKey = (tripId: number | string | null | undefined, scope?: TripGearScope | null) =>
  scope === undefined || (scope !== null && scope.cacheKey === undefined) ? queryKeys.plannedTripGear(tripId) : [...queryKeys.plannedTripGear(tripId), scope?.cacheKey ?? null] as const

const writeList = (
  qc: QueryClient,
  tripId: number | string,
  update: (items: TripGearItem[]) => TripGearItem[],
  scope?: TripGearScope,
): TripGearItem[] | undefined => {
  if (scope && !scope.isCurrent()) return undefined
  const key = gearKey(tripId, scope)
  const previous = qc.getQueryData<TripGearItem[]>(key)
  if (previous) qc.setQueryData<TripGearItem[]>(key, update(previous))
  return previous
}

// A fresh activation has its own cache to prove its own GET. Keep concurrently
// mounted, already verified sibling views coherent after accepted mutations;
// only their current exact keys are invalidated, never a cross-owner prefix.
const refreshGearSiblings = (qc: QueryClient, tripId: number | string, scope?: TripGearScope) => {
  if (!scope?.isCurrent()) return
  for (const cacheKey of scope.siblingCacheKeys?.() ?? []) {
    void qc.invalidateQueries({ queryKey: [...queryKeys.plannedTripGear(tripId), cacheKey], exact: true })
  }
}

export function useTripGear(tripId: number | string | null | undefined, enabled = true, scope?: TripGearScope | null) {
  return useQuery<TripGearItem[]>({
    queryKey: gearKey(tripId, scope),
    queryFn: async ({ signal }) => {
      if (scope === null) throw Object.assign(new Error('Gear access changed'), { name: 'AbortError' })
      if (!scope) return fetchTripGear(tripId as number | string)
      scope.beforeFetch()
      const rows = await fetchTripGear(tripId as number | string, scope, signal)
      scope.beforeFetch()
      return rows
    },
    enabled: tripId != null && enabled && (scope === undefined || Boolean(scope?.isCurrent())),
    staleTime: STALE_TIME,
    retry: scope === undefined ? readRetryTwice : false,
  })
}

export function useAddTripGearItem() {
  const qc = useQueryClient()
  return useMutation<TripGearItem, unknown, AddTripGearInput>({
    mutationFn: addTripGearItem,
    retry: false,
    onSuccess: (item, input) => {
      // Сервер сам решает sort_order, поэтому позиция берётся его ответом:
      // новая вещь встаёт в конец, как и в списке бэка.
      writeList(qc, input.tripId, (items) => [...items, item], input.scope)
      refreshGearSiblings(qc, input.tripId, input.scope)
    },
  })
}

export function useApplyTripGearTemplate() {
  const qc = useQueryClient()
  return useMutation<TripGearItem[], unknown, { tripId: number | string; scope?: TripGearScope }>({
    mutationFn: ({ tripId, scope }) => scope ? applyTripGearTemplate(tripId, scope) : applyTripGearTemplate(tripId),
    retry: false,
    onSuccess: (created, { tripId, scope }) => {
      // Повторное применение шаблона возвращает пустой массив: бэк пропускает
      // уже существующие названия, и дописывать в кэш нечего.
      if (created.length === 0) return
      writeList(qc, tripId, (items) => [...items, ...created], scope)
      refreshGearSiblings(qc, tripId, scope)
    },
  })
}

export function useUpdateTripGearItem() {
  const qc = useQueryClient()
  return useMutation<
    TripGearItem,
    unknown,
    UpdateTripGearInput,
    { previous: TripGearItem[] | undefined }
  >({
    mutationFn: updateTripGearItem,
    retry: false,
    onMutate: async (input) => {
      // Отменяем только рефетч этого списка: он вернул бы прежний статус поверх
      // оптимистичного. Список уже отрисован — гонки с первой загрузкой нет.
      input.scope?.beforeFetch()
      await qc.cancelQueries({ queryKey: gearKey(input.tripId, input.scope) })
      input.scope?.beforeFetch()
      const previous = writeList(qc, input.tripId, (items) =>
        items.map((item) => (item.id === input.itemId ? { ...item, status: input.status } : item)),
      input.scope)
      return { previous }
    },
    onError: (_error, input, context) => {
      if (context?.previous && (!input.scope || input.scope.isCurrent())) {
        qc.setQueryData<TripGearItem[]>(gearKey(input.tripId, input.scope), context.previous)
      }
    },
    onSuccess: (item, input) => {
      writeList(qc, input.tripId, (items) =>
        items.map((current) => (current.id === item.id ? item : current)),
      input.scope)
      refreshGearSiblings(qc, input.tripId, input.scope)
    },
  })
}

export function useDeleteTripGearItem() {
  const qc = useQueryClient()
  return useMutation<
    { id: number },
    unknown,
    DeleteTripGearInput,
    { previous: TripGearItem[] | undefined }
  >({
    mutationFn: deleteTripGearItem,
    retry: false,
    onMutate: async (input) => {
      input.scope?.beforeFetch()
      await qc.cancelQueries({ queryKey: gearKey(input.tripId, input.scope) })
      input.scope?.beforeFetch()
      const previous = writeList(qc, input.tripId, (items) =>
        items.filter((item) => item.id !== input.itemId),
      input.scope)
      return { previous }
    },
    onSuccess: (_result, input) => { refreshGearSiblings(qc, input.tripId, input.scope) },
    onError: (_error, input, context) => {
      if (context?.previous && (!input.scope || input.scope.isCurrent())) {
        qc.setQueryData<TripGearItem[]>(gearKey(input.tripId, input.scope), context.previous)
      }
    },
  })
}

export function useEditTripGearItem() {
  const qc = useQueryClient()
  return useMutation<TripGearItem, unknown, EditTripGearInput>({
    mutationFn: editTripGearItem,
    retry: false,
    onSuccess: (item, input) => {
      if (!input.scope.isCurrent()) return
      // Do not overwrite any newer status mutation with the metadata response.
      writeList(qc, input.tripId, (items) => items.map(current => current.id === item.id
        ? { ...current, title: item.title, category: item.category } : current), input.scope)
      refreshGearSiblings(qc, input.tripId, input.scope)
    },
  })
}
