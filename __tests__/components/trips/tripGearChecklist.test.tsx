import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import { ApiError } from '@/api/client'
import type { TripGearItem } from '@/api/plannedTripsGear'
import {
  gearProgress,
  formatGearChecklistText,
  GEAR_CATEGORY_LABEL,
  GEAR_STATUS_LABEL,
  groupGearByCategory,
  nextGearStatus,
} from '@/components/trips/planning/tripGearRules'

const mockCopyGear = jest.fn().mockResolvedValue(true)
const mockDownloadGear = jest.fn().mockReturnValue(true)
jest.mock('expo-clipboard', () => ({ setStringAsync: (...args: unknown[]) => mockCopyGear(...args) }))
jest.mock('@/utils/routeExport/download', () => ({ downloadTextFileWeb: (...args: unknown[]) => mockDownloadGear(...args) }))
const mockPackingStorage = new Map<string, string>()
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockPackingStorage.get(key) ?? null,
  multiGet: async (keys: string[]) => keys.map(key => [key, mockPackingStorage.get(key) ?? null]),
  setItem: async (key: string, value: string) => { mockPackingStorage.set(key, value) },
  removeItem: async (key: string) => { mockPackingStorage.delete(key) },
}))
const mockUseTripGear = jest.fn()
const mockAdd = jest.fn()
const mockTemplate = jest.fn()
const mockUpdate = jest.fn()
const mockDelete = jest.fn()
const mockEdit = jest.fn()
let mockOwner: string | null = null
const mockAuthState = () => ({ userId: mockOwner, authReady: true, isAuthenticated: mockOwner !== null })
jest.mock('@/stores/authStore', () => ({ useAuthStore: Object.assign((select: (s: ReturnType<typeof mockAuthState>) => unknown) => select(mockAuthState()), { getState: () => mockAuthState(), subscribe: () => () => {} }), getAuthSessionGeneration: () => 1 }))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1, subscribeSessionWriteMark: () => () => {} }))

const mutationState = (mutate: jest.Mock, overrides: Record<string, unknown> = {}) => ({
  mutate,
  error: null,
  isPending: false,
  isSuccess: false,
  data: undefined,
  ...overrides,
})

let mockAddState = mutationState(mockAdd)
let mockTemplateState = mutationState(mockTemplate)
let mockUpdateState = mutationState(mockUpdate)
let mockDeleteState = mutationState(mockDelete)

jest.mock('@/hooks/useTripGearApi', () => ({
  useTripGear: (...args: unknown[]) => mockUseTripGear(...args),
  useAddTripGearItem: () => mockAddState,
  useApplyTripGearTemplate: () => mockTemplateState,
  useUpdateTripGearItem: () => mockUpdateState,
  useDeleteTripGearItem: () => mockDeleteState,
  useEditTripGearItem: () => mutationState(mockEdit),
}))

import TripGearChecklist from '@/components/trips/planning/TripGearChecklist'
import type { PlannedTrip } from '@/api/plannedTrips'

const trip = (overrides: Partial<PlannedTrip> = {}): PlannedTrip =>
  ({ id: 8001, organizer: { id: 1, name: 'Synthetic', avatarUrl: null }, participants: [], isOwner: true, myRsvp: 'going', ...overrides }) as unknown as PlannedTrip

const item = (overrides: Partial<TripGearItem> = {}): TripGearItem => ({
  id: 1,
  title: 'Паспорт',
  category: 'documents',
  status: 'buy',
  sortOrder: 0,
  ...overrides,
})

const queryState = (overrides: Record<string, unknown> = {}) => ({
  data: undefined,
  error: null,
  isError: false,
  isLoading: false,
  isFetching: false,
  refetch: jest.fn().mockResolvedValue(undefined),
  ...overrides,
})

beforeEach(() => {
  jest.clearAllMocks()
  mockOwner = '1'
  mockAddState = mutationState(mockAdd)
  mockTemplateState = mutationState(mockTemplate)
  mockUpdateState = mutationState(mockUpdate)
  mockDeleteState = mutationState(mockDelete)
  mockUseTripGear.mockReturnValue(queryState({ data: [] }))
})

describe('правила чеклиста снаряжения (#1839)', () => {
  it('крутит статус по кругу купить → есть → взято', () => {
    expect(nextGearStatus('buy')).toBe('owned')
    expect(nextGearStatus('owned')).toBe('packed')
    expect(nextGearStatus('packed')).toBe('buy')
  })

  it('группирует по категориям в порядке макета и не оставляет пустых групп', () => {
    const groups = groupGearByCategory([
      item({ id: 1, category: 'food' }),
      item({ id: 2, category: 'documents' }),
      item({ id: 3, category: 'food' }),
    ])

    expect(groups.map((group) => group.category)).toEqual(['documents', 'food'])
    expect(groups[1].items.map((entry) => entry.id)).toEqual([1, 3])
  })

  it('считает готовым только «взято»', () => {
    expect(gearProgress([item({ status: 'owned' }), item({ id: 2, status: 'packed' })]))
      .toEqual({ packed: 1, total: 2, complete: false })
    expect(gearProgress([item({ status: 'packed' })]))
      .toEqual({ packed: 1, total: 1, complete: true })
    expect(gearProgress([])).toEqual({ packed: 0, total: 0, complete: false })
  })
})

describe('TripGearChecklist — владелец', () => {
  it('показывает пустое состояние с шаблоном и добавлением', async () => {
    await render(<TripGearChecklist trip={trip()} />)

    expect(screen.getByTestId('trip-gear-empty')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('trip-gear-template'))
    expect(mockTemplate).toHaveBeenCalledWith({ tripId: 8001, scope: expect.objectContaining({ owner: '1', cacheKey: expect.any(String) }) })
  })

  it('переключает статус вещи одним тапом по чипу', async () => {
    mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 7, status: 'owned' })] }))

    await render(<TripGearChecklist trip={trip()} />)
    await fireEvent.press(screen.getByTestId('trip-gear-status-7'))

    expect(mockUpdate).toHaveBeenCalledWith({ tripId: 8001, itemId: 7, status: 'packed', scope: expect.objectContaining({ owner: '1', cacheKey: expect.any(String) }) })
  })

  it('добавляет вещь в ту категорию, из заголовка которой открыта форма', async () => {
    mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 5, category: 'food' })] }))

    await render(<TripGearChecklist trip={trip()} />)
    await fireEvent.press(screen.getByTestId('trip-gear-add-food'))
    await fireEvent.changeText(screen.getByTestId('trip-gear-add-input'), '  Перекус  ')
    await fireEvent.press(screen.getByTestId('trip-gear-add-submit'))

    expect(mockAdd).toHaveBeenCalledWith(
      { tripId: 8001, title: 'Перекус', category: 'food', scope: expect.objectContaining({ owner: '1', cacheKey: expect.any(String) }) },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })

  it('удаляет вещь из списка', async () => {
    mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 3 })] }))

    await render(<TripGearChecklist trip={trip()} />)
    await fireEvent.press(screen.getByTestId('trip-gear-delete-3'))

    expect(mockDelete).toHaveBeenCalledWith({ tripId: 8001, itemId: 3, scope: expect.objectContaining({ owner: '1', cacheKey: expect.any(String) }) })
  })

  it('показывает прогресс, а на полностью собранном списке — «все вещи взяты»', async () => {
    mockUseTripGear.mockReturnValue(
      queryState({ data: [item({ id: 1, status: 'packed' }), item({ id: 2, status: 'buy' })] }),
    )
    const view = await render(<TripGearChecklist trip={trip()} />)
    expect(screen.getByTestId('trip-gear-progress').props.children).toContain('1')

    mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 1, status: 'packed' })] }))
    await view.rerender(<TripGearChecklist trip={trip()} />)
    expect(screen.getByTestId('trip-gear-progress').props.children).toBe('Все вещи взяты')
  })

  it('сообщает, что повтор шаблона ничего не добавил', async () => {
    mockUseTripGear.mockReturnValue(queryState({ data: [item()] }))
    mockTemplateState = mutationState(mockTemplate, { isSuccess: true, data: [] })

    await render(<TripGearChecklist trip={trip()} />)

    expect(screen.getByTestId('trip-gear-template-nothing-new')).toBeTruthy()
  })
})

describe('TripGearChecklist — доступ и ошибки', () => {
  it('не рендерит блок тому, кто не едет', async () => {
    await render(<TripGearChecklist trip={trip({ isOwner: false, myRsvp: null })} />)

    expect(screen.queryByTestId('trip-gear-checklist')).toBeNull()
    expect(mockUseTripGear).toHaveBeenCalledWith(8001, false, null)
  })

  it('участнику показывает список без единой кнопки записи', async () => {
    mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 9 })] }))

    mockOwner = '2'
    await render(<TripGearChecklist trip={trip({ isOwner: false, myRsvp: 'going', participants: [{ id: 2, name: 'Synthetic', avatarUrl: null, role: 'participant', rsvp: 'going' }] })} />)

    expect(screen.getByTestId('trip-gear-item-9')).toBeTruthy()
    expect(screen.queryByTestId('trip-gear-template')).toBeNull()
    expect(screen.queryByTestId('trip-gear-delete-9')).toBeNull()
    expect(screen.queryByTestId('trip-gear-add-documents')).toBeNull()

    await fireEvent.press(screen.getByTestId('trip-gear-status-9'))
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it('предлагает повтор при сорванной загрузке и держит уже загруженные вещи', async () => {
    const refetch = jest.fn().mockResolvedValue(undefined)
    mockUseTripGear.mockReturnValue(
      queryState({
        data: [item({ id: 4 })],
        error: new ApiError(0, 'offline'),
        isError: true,
        refetch,
      }),
    )

    await render(<TripGearChecklist trip={trip()} />)

    expect(screen.getByTestId('trip-gear-item-4')).toBeTruthy()
    expect(screen.getByText('Не удалось загрузить чеклист.')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('trip-gear-retry'))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('на 404 показывает «пока недоступен», а не пустой чеклист без объяснения', async () => {
    mockUseTripGear.mockReturnValue(
      queryState({ data: undefined, error: new ApiError(404, 'no endpoint'), isError: true }),
    )

    await render(<TripGearChecklist trip={trip()} />)

    expect(screen.getByText('Чеклист снаряжения пока недоступен.')).toBeTruthy()
    expect(screen.queryByTestId('trip-gear-retry')).toBeNull()
  })

  it('ошибку записи показывает без кнопки повтора: её чинит тот же тап', async () => {
    mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 2 })] }))
    mockUpdateState = mutationState(mockUpdate, { error: new ApiError(500, 'boom') })

    await render(<TripGearChecklist trip={trip()} />)

    expect(screen.getByText('Не удалось сохранить изменение.')).toBeTruthy()
    expect(screen.queryByTestId('trip-gear-retry')).toBeNull()
  })
})


test('#4704 owner edits item metadata but not status or ID; another participant cannot edit', async () => {
  mockOwner = '1'
  const organizer = { id: 1, name: 'Synthetic', avatarUrl: null }
  mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 7, title: 'Helmet old', status: 'packed' })] }))
  const view = await render(<TripGearChecklist trip={trip({ organizer })} />)
  await fireEvent.press(screen.getByTestId('trip-gear-edit-7'))
  await fireEvent.changeText(screen.getByTestId('trip-gear-edit-input'), 'Helmet')
  await fireEvent.press(screen.getByTestId('trip-gear-edit-category-other'))
  await fireEvent.press(screen.getByTestId('trip-gear-edit-submit'))
  expect(mockEdit).toHaveBeenCalledWith({ tripId: 8001, itemId: 7, title: 'Helmet', category: 'other', scope: expect.any(Object) }, expect.any(Object))
  expect(mockUpdate).not.toHaveBeenCalled()
  mockOwner = '2'
  await view.rerender(<TripGearChecklist trip={trip({ organizer, isOwner: false })} />)
  expect(screen.queryByTestId('trip-gear-edit-7')).toBeNull()
  expect(screen.queryByTestId('trip-gear-edit-input')).toBeNull()
})


test('#4686 export projects gear categories and statuses only; no trip or participant data', () => {
  const text = formatGearChecklistText([item({ title: 'Helmet', category: 'other', status: 'packed' }), item({ title: 'Boots', category: 'footwear', status: 'buy' })])
  expect(text).toBe(`${GEAR_CATEGORY_LABEL.footwear}\n- Boots — ${GEAR_STATUS_LABEL.buy}\n\n${GEAR_CATEGORY_LABEL.other}\n- Helmet — ${GEAR_STATUS_LABEL.packed}\n`)
  expect(text).not.toContain('participant')
})

test('#4686 participant can export only with own accepted RSVP; other owner cannot inherit access', async () => {
  mockOwner = '2'
  const organizer = { id: 1, name: 'Private name', avatarUrl: null }
  const participants = [{ id: 2, name: 'Other private name', avatarUrl: null, rsvp: 'going' as const, role: 'participant' as const }]
  mockUseTripGear.mockReturnValue(queryState({ data: [item({ title: 'Helmet' })] }))
  const fixture = trip({ organizer, participants, isOwner: false, myRsvp: 'going' })
  const view = await render(<TripGearChecklist trip={fixture} />)
  await fireEvent.press(screen.getByTestId('trip-gear-export'))
  const content = formatGearChecklistText([item({ title: 'Helmet' })])
  if (Platform.OS === 'web') expect(mockDownloadGear).toHaveBeenCalledWith({ filename: 'gear-checklist.txt', mimeType: 'text/plain;charset=utf-8', content })
  else expect(mockCopyGear).toHaveBeenCalledWith(content)
  expect(content).not.toContain('private name')
  mockOwner = '3'
  await view.rerender(<TripGearChecklist trip={{ ...fixture }} />)
  expect(screen.queryByTestId('trip-gear-export')).toBeNull()
  expect(screen.queryByTestId('trip-gear-checklist')).toBeNull()
})


test('#4703 personal packing is participant-only, persists per participant and does not change shared gear', async () => {
  mockPackingStorage.clear()
  mockOwner = '2'
  const organizer = { id: 1, name: 'Organizer', avatarUrl: null }
  const participant = (id: number) => ({ id, name: 'Participant', avatarUrl: null, rsvp: 'going' as const, role: 'participant' as const })
  const fixture = trip({ organizer, participants: [participant(2), participant(3)], isOwner: false, myRsvp: 'going' })
  const shared = item({ id: 9, title: 'Helmet', status: 'buy' })
  mockUseTripGear.mockReturnValue(queryState({ data: [shared] }))
  const view = await render(<TripGearChecklist trip={fixture} />)
  const open = async () => {
    await fireEvent.press(screen.getByTestId('trip-personal-packing-toggle'))
    await waitFor(() => expect(screen.getByTestId('trip-personal-packing-item-9')).toBeTruthy())
  }
  await open()
  expect(screen.getByTestId('trip-personal-packing-item-9').props.accessibilityState.checked).toBe(false)
  await fireEvent.press(screen.getByTestId('trip-personal-packing-item-9'))
  await waitFor(() => expect(screen.getByTestId('trip-personal-packing-item-9').props.accessibilityState.checked).toBe(true))
  expect(shared.status).toBe('buy')
  expect(mockUpdate).not.toHaveBeenCalled()
  expect(mockAdd).not.toHaveBeenCalled()
  expect(mockDelete).not.toHaveBeenCalled()
  expect(mockEdit).not.toHaveBeenCalled()
  expect([...mockPackingStorage.keys()].filter(key => key.includes('/personal-packing/'))).toHaveLength(1)
  mockOwner = '3'
  await view.rerender(<TripGearChecklist trip={{ ...fixture }} />)
  await open()
  expect(screen.getByTestId('trip-personal-packing-item-9').props.accessibilityState.checked).toBe(false)
  mockOwner = '99'
  await view.rerender(<TripGearChecklist trip={{ ...fixture }} />)
  expect(screen.queryByTestId('trip-personal-packing')).toBeNull()
  mockOwner = '2'
  await view.rerender(<TripGearChecklist trip={{ ...fixture }} />)
  await open()
  expect(screen.getByTestId('trip-personal-packing-item-9').props.accessibilityState.checked).toBe(true)
  await view.rerender(<TripGearChecklist trip={{ ...fixture, myRsvp: 'maybe' }} />)
  expect(screen.queryByTestId('trip-personal-packing')).toBeNull()
})


it('retires captured organizer command scope when the same account becomes a participant', async () => {
  mockOwner = '1'
  const fixture = trip()
  mockUseTripGear.mockReturnValue(queryState({ data: [item({ id: 7 })] }))
  const view = await render(<TripGearChecklist trip={fixture} />)
  await fireEvent.press(screen.getByTestId('trip-gear-status-7'))
  const command = mockUpdate.mock.calls[0][0]
  expect(command.scope.isCurrent()).toBe(true)
  await view.rerender(<TripGearChecklist trip={{ ...fixture, isOwner: false,
    organizer: { id: 9, name: 'Synthetic', avatarUrl: null },
    participants: [{ id: 1, name: 'Synthetic', avatarUrl: null, role: 'participant', rsvp: 'going' }] }} />)
  expect(screen.getByTestId('trip-gear-item-7')).toBeTruthy()
  expect(screen.queryByTestId('trip-gear-delete-7')).toBeNull()
  expect(command.scope.isCurrent()).toBe(false)
  expect(() => command.scope.beforeFetch()).toThrow('Gear access changed')
  expect(() => command.scope.beforeFetch()).toThrow(expect.objectContaining({ name: 'AbortError' }))
  expect(mockUpdate).toHaveBeenCalledTimes(1)
})
