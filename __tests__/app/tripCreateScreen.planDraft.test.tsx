/**
 * #3298, #3416 п.1: экран новой поездки принимает точки маршрута — черновик плана ассистента по
 * идентификатору из адреса либо одну точку материала из параметров ссылки.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'

const mockPush = jest.fn()
const mockReplace = jest.fn()
let mockParams: Record<string, string> = {}
let mockAuthState: { authReady: boolean; isAuthenticated: boolean; userId?: string | null } = { authReady: true, isAuthenticated: true }
const mockForm = jest.fn()
let mockSessionMark = 0
const mockSessionListeners = new Set<() => void>()

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(cb, [cb]),
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}))
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (state: typeof mockAuthState) => unknown) => selector(mockAuthState), { getState: () => mockAuthState }),
  getAuthSessionGeneration: () => 0,
}))
jest.mock('@/utils/authTokenStore', () => ({
  ...jest.requireActual('@/utils/authTokenStore'),
  getSessionWriteMark: () => mockSessionMark,
  subscribeSessionWriteMark: (listener: () => void) => {
    mockSessionListeners.add(listener)
    return () => {mockSessionListeners.delete(listener)}
  },
}))
jest.mock('@/components/trips/TripsPageSeo', () => ({ __esModule: true, default: () => null, getTripsRouteSeo: () => ({ title: 't', canonicalPath: '/trips/plan/create' }) }))
jest.mock('@/components/trips/planning/TripCreateForm', () => {
  return function TripCreateForm(props: unknown) {
    mockForm(props)
    const { Text } = require('react-native')
    return <Text testID="trip-create-form">form</Text>
  }
})

import CreateTripScreen from '@/app/(tabs)/trips/plan/create'
import { mapDraftStorage } from '@/utils/mapTripPlanDraftStorage'
import { loadTripPlanDraft, saveTripPlanDraft, TRIP_PLAN_MAP_DRAFT_SOURCE } from '@/utils/tripPlanDraft'

type FormProps = { initialValues?: { transport?: string; title?: string; description?: string; endDate?: string; startDate?: string }; routeDraft?: Array<{ name: string; dayNumber?: number | null; type: string; coordinates?: number[] }>; onCreated: (trip: { id: number }, routeSaved: boolean) => void }
const lastProps = (): FormProps => mockForm.mock.calls.at(-1)![0] as FormProps

const DRAFT = {
  title: 'Спланируй два дня в Кракове',
  description: 'Спланируй два дня в Кракове\nДень 1: «Квест по Кракову» (≈ 2 ч)\nДень 2: «Вокруг Кракова» (≈ 4 ч)',
  days: 2,
  points: [
    { type: 'quest' as const, sourceId: 246, title: 'Квест по Кракову', lat: 50.054, lng: 19.935, day: 1 },
    { type: 'travel' as const, sourceId: 636, title: 'Вокруг Кракова', lat: 50.2, lng: 19.83, day: 2 },
  ],
}

describe('экран новой поездки: приём точек маршрута (#3298, #3416)', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    mockAuthState = { authReady: true, isAuthenticated: true }
    mockParams = {}
    mockSessionMark = 0
    await AsyncStorage.clear()
  })

  it('черновик плана: форма получает название, описание по дням, дату окончания и точки с днями', async () => {
    const id = (await saveTripPlanDraft(DRAFT))!
    mockParams = { source: 'plan', draft: id }
    const view = await render(<CreateTripScreen />)
    await waitFor(() => expect(view.getByTestId('trip-create-form')).toBeTruthy())
    const props = lastProps()
    expect(props.initialValues).toMatchObject({ title: DRAFT.title, description: DRAFT.description })
    expect(props.initialValues?.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(props.initialValues?.endDate).not.toBe(props.initialValues?.startDate)
    expect(props.routeDraft?.map((point) => [point.name, point.dayNumber, point.type])).toEqual([
      ['Квест по Кракову', 1, 'custom'],
      ['Вокруг Кракова', 2, 'place'],
    ])

    // Маршрут сохранён — черновик удаляется, открывается поездка.
    await act(async () => props.onCreated({ id: 77 }, true))
    expect(mockReplace).toHaveBeenCalledWith('/trips/plan/77')
    await waitFor(async () => expect(await loadTripPlanDraft(id)).toBeNull())
  })

  it('map transfer uses separate draft, returns from login with both coordinates and walking mode, without creating', async () => {
    const original = (await saveTripPlanDraft(DRAFT))!
    const id = (await mapDraftStorage.save({ title: 'Map route', description: '', days: 1, transport: 'foot', points: [
      { type: 'map', title: 'Kraków Główny', lat: 50.07, lng: 19.94 },
      { type: 'map', title: 'Wawel', lat: 50.05, lng: 19.93 },
    ] }, { owner: null, current: () => true }))!
    mockParams = { source: TRIP_PLAN_MAP_DRAFT_SOURCE, draft: id }
    mockAuthState = { authReady: true, isAuthenticated: false }
    const view = await render(<CreateTripScreen/>)
    await fireEvent.press(view.getByTestId('trip-create-login-link'))
    expect(new URLSearchParams(String(mockPush.mock.calls[0][0]).split('?')[1]).get('redirect'))
      .toBe('/trips/plan/create?source=map-plan&draft=' + id)
    expect(mockForm).not.toHaveBeenCalled()
    mockAuthState = { authReady: true, isAuthenticated: true, userId: '42' }
    await view.rerender(<CreateTripScreen/>)
    await waitFor(() => expect(view.getByTestId('map-plan-draft-claim')).toBeTruthy())
    expect(mockForm).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId('map-plan-draft-claim'))
    await waitFor(() => expect(lastProps().initialValues?.transport).toBe('foot'))
    expect(lastProps().routeDraft).toEqual([
      expect.objectContaining({ type: 'custom', name: 'Kraków Główny', coordinates: [19.94, 50.07], placeId: null }),
      expect.objectContaining({ type: 'custom', name: 'Wawel', coordinates: [19.93, 50.05], placeId: null }),
    ])
    await view.unmount()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(await loadTripPlanDraft(original)).not.toBeNull()
    expect(await mapDraftStorage.intake(id, { owner: '42', current: () => true })).toMatchObject({ status: 'loaded' })
    expect(await mapDraftStorage.intake(id, { owner: 'other', current: () => true })).toEqual({status:'unavailable'})
  })

  it('hides the old loaded map form during a same-owner write-mark change and rechecks before exposing', async () => {
    mockAuthState = {authReady:true,isAuthenticated:true,userId:'42'}
    const id = (await mapDraftStorage.save({title:'map',description:'',days:1,transport:'bike',points:[
      {type:'map',title:'A',lat:50,lng:20},{type:'map',title:'B',lat:51,lng:21}
    ]}, {owner:'42',current:()=>true}))!
    mockParams = {source:TRIP_PLAN_MAP_DRAFT_SOURCE,draft:id}
    const view = await render(<CreateTripScreen/>)
    await waitFor(()=>expect(view.getByTestId('trip-create-form')).toBeTruthy())
    const read = AsyncStorage.getItem as jest.MockedFunction<typeof AsyncStorage.getItem>
    const original = read.getMockImplementation()!
    let release!: () => void
    let began!: () => void
    const entered = new Promise<void>(resolve => {began=resolve})
    read.mockImplementationOnce(key => new Promise(resolve => {
      began()
      release = () => {void original(key).then(resolve)}
    }))
    try {
      await act(async () => {mockSessionMark++; mockSessionListeners.forEach(listener => listener());})
      await entered
      expect(view.queryByTestId('trip-create-form')).toBeNull()
      await act(async () => {release()})
      await waitFor(()=>expect(view.getByTestId('trip-create-form')).toBeTruthy())
      expect(lastProps().initialValues?.transport).toBe('bike')
    } finally {read.mockImplementation(original); await view.unmount()}
  })

  it('awaits the owned map draft clear before navigating after route save', async () => {
    mockAuthState = {authReady:true,isAuthenticated:true,userId:'42'}
    const id = (await mapDraftStorage.save({title:'map',description:'',days:1,transport:'bike',points:[
      {type:'map',title:'A',lat:50,lng:20},{type:'map',title:'B',lat:51,lng:21}
    ]}, {owner:'42',current:()=>true}))!
    mockParams = {source:TRIP_PLAN_MAP_DRAFT_SOURCE,draft:id}
    const view = await render(<CreateTripScreen/>)
    await waitFor(()=>expect(view.getByTestId('trip-create-form')).toBeTruthy())
    const read = AsyncStorage.getItem as jest.MockedFunction<typeof AsyncStorage.getItem>
    const original = read.getMockImplementation()!
    let release!: () => void
    let began!: () => void
    const entered = new Promise<void>(resolve => {began=resolve})
    read.mockImplementationOnce(key => new Promise(resolve => {
      began()
      release = () => {void original(key).then(resolve)}
    }))
    try {
      await act(async () => {lastProps().onCreated({id:93},true); await entered})
      expect(mockReplace).not.toHaveBeenCalled()
      await act(async () => {release()})
      await waitFor(()=>expect(mockReplace).toHaveBeenCalledWith('/trips/plan/93'))
      expect(await mapDraftStorage.intake(id,{owner:'42',current:()=>true})).toEqual({status:'unavailable'})
    } finally {read.mockImplementation(original); await view.unmount()}
  })

  it('маршрут не сохранился — черновик остаётся в хранилище', async () => {
    const id = (await saveTripPlanDraft(DRAFT))!
    mockParams = { source: 'plan', draft: id }
    const view = await render(<CreateTripScreen />)
    await waitFor(() => expect(view.getByTestId('trip-create-form')).toBeTruthy())
    await act(async () => lastProps().onCreated({ id: 78 }, false))
    expect(mockReplace).toHaveBeenCalledWith('/trips/plan/78')
    expect(await loadTripPlanDraft(id)).not.toBeNull()
  })

  it('черновика с таким идентификатором нет — обычная пустая форма', async () => {
    mockParams = { source: 'plan', draft: 'zzzzzzzz' }
    const view = await render(<CreateTripScreen />)
    await waitFor(() => expect(view.getByTestId('trip-create-form')).toBeTruthy())
    expect(lastProps().routeDraft).toEqual([])
    expect(lastProps().initialValues).toEqual({})
  })

  it('одна точка материала из параметров ссылки: квест встаёт точкой маршрута', async () => {
    mockParams = { source: 'quest', sourceTravelTitle: 'Квест по Гродно', sourceTravelUrl: 'https://metravel.by/quests/11', sourcePoint: '53.67790,23.82930' }
    const view = await render(<CreateTripScreen />)
    await waitFor(() => expect(view.getByTestId('trip-create-form')).toBeTruthy())
    expect(lastProps().routeDraft).toEqual([expect.objectContaining({ name: 'Квест по Гродно', type: 'custom', coordinates: [23.8293, 53.6779], dayNumber: null })])
    expect(lastProps().initialValues?.title).toContain('Квест по Гродно')
  })

  it('черновик другого вошедшего пользователя не подхватывается и удаляется; свой — читается', async () => {
    const id = (await saveTripPlanDraft(DRAFT, '42'))!
    mockParams = { source: 'plan', draft: id }
    mockAuthState = { authReady: true, isAuthenticated: true, userId: '42' }
    const own = await render(<CreateTripScreen />)
    await waitFor(() => expect(own.getByTestId('trip-create-form')).toBeTruthy())
    expect(lastProps().routeDraft).toHaveLength(2)
    await own.unmount()

    mockAuthState = { authReady: true, isAuthenticated: true, userId: '7' }
    const other = await render(<CreateTripScreen />)
    await waitFor(() => expect(other.getByTestId('trip-create-form')).toBeTruthy())
    expect(lastProps().routeDraft).toEqual([])
    expect(await AsyncStorage.getItem('metravel:tripPlanDraft')).toBeNull()
  })

  it('сессия ещё восстанавливается — черновик не читается и не удаляется', async () => {
    const id = (await saveTripPlanDraft(DRAFT, '42'))!
    mockParams = { source: 'plan', draft: id }
    mockAuthState = { authReady: false, isAuthenticated: false, userId: null }
    const view = await render(<CreateTripScreen />)
    expect(view.queryByTestId('trip-create-form')).toBeNull()
    expect(await loadTripPlanDraft(id, '42')).not.toBeNull()
  })

  it('гость с черновиком: вход возвращает в ту же форму с тем же идентификатором', async () => {
    mockAuthState = { authReady: true, isAuthenticated: false }
    mockParams = { source: 'plan', draft: 'abc12345' }
    const view = await render(<CreateTripScreen />)
    expect(view.queryByTestId('trip-create-form')).toBeNull()
    await fireEvent.press(view.getByTestId('trip-create-login-link'))
    const href = String(mockPush.mock.calls[0][0])
    expect(new URLSearchParams(href.split('?')[1]).get('redirect')).toBe('/trips/plan/create?source=plan&draft=abc12345')
    expect(href).toContain('intent=plan-trip')
  })
})
