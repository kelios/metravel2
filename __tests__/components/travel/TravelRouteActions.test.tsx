import React from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import TravelRouteActions from '@/components/travel/details/TravelRouteActions'

const mockOpenExternalUrlInNewTab = jest.fn((_url: string) => Promise.resolve(true))
const mockSaveRouteExportFile = jest.fn((_file: any, _title?: string) => Promise.resolve(true))
const mockSendAnalyticsEvent = jest.fn((_name: string, _params?: Record<string, unknown>) => Promise.resolve())
const mockShowToast = jest.fn()
const mockFetchFiltersOptimized = jest.fn((_options: { lang: string; signal?: AbortSignal }): Promise<unknown> => Promise.resolve(null))

jest.mock('@/api/miscOptimized', () => ({
  fetchFiltersOptimized: (options: { lang: string; signal?: AbortSignal }) => mockFetchFiltersOptimized(options),
}))

jest.mock('@/utils/externalLinks', () => ({
  openExternalUrlInNewTab: (url: string) => mockOpenExternalUrlInNewTab(url),
}))

jest.mock('@/utils/routeExport/save', () => ({
  saveRouteExportFile: (file: any, title?: string) => mockSaveRouteExportFile(file, title),
}))

jest.mock('@/utils/analytics', () => ({
  sendAnalyticsEvent: (name: string, params?: Record<string, unknown>) => mockSendAnalyticsEvent(name, params),
}))

// jest-expo резолвит native-вариант MenuOverlay (Paper Portal); desktop-меню
// в проде — web Modal, здесь достаточно «видим → рендерим детей».
jest.mock('@/components/ui/MenuOverlay', () => ({
  __esModule: true,
  default: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
    visible ? children : null,
}))

jest.mock('@/utils/toast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}))

const travel: any = {
  id: 7,
  slug: 'route-seven',
  name: 'Route seven',
  userName: 'Author',
  travelAddress: [
    { id: 1, name: 'A', coord: '53.9,27.56' },
    { id: 2, name: 'B', coord: '54.0,27.7' },
  ],
}

describe('TravelRouteActions (#2902)', () => {
  const originalPlatformOS = Platform.OS

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    Platform.OS = originalPlatformOS as any
  })

  it('renders nothing when the route has fewer than two valid points', async () => {
    await render(
      <TravelRouteActions
        travel={{ ...travel, travelAddress: [travel.travelAddress[0], { id: 3, coord: '' }] }}
        isMobile
      />,
    )
    expect(screen.queryByTestId('travel-route-actions')).toBeNull()
  })

  it('opens the navigator sheet on mobile and routes the link through externalLinks', async () => {
    // Android: ActionListSheet выполняет действие сразу, без ожидания iOS onDismiss.
    Platform.OS = 'android' as any
    await render(<TravelRouteActions travel={travel} isMobile />)

    expect(screen.getByLabelText('Открыть в навигаторе')).toBeTruthy()
    fireEvent.press(screen.getByTestId('travel-navigator-trigger'))

    const google = await screen.findByTestId('travel-navigator-google')
    expect(screen.getByTestId('travel-navigator-yandex')).toBeTruthy()
    expect(screen.getByTestId('travel-navigator-apple')).toBeTruthy()
    expect(screen.getByTestId('travel-navigator-osmand')).toBeTruthy()

    fireEvent.press(google)
    await waitFor(() => expect(mockOpenExternalUrlInNewTab).toHaveBeenCalledTimes(1))
    expect(mockOpenExternalUrlInNewTab.mock.calls[0][0]).toContain(
      'https://www.google.com/maps/dir/?api=1',
    )
    expect(mockSendAnalyticsEvent).toHaveBeenCalledWith('travel_navigator_open', {
      provider: 'google',
      travel_id: 7,
    })
  })

  it.each([true, false])('opens Google walking for confirmed Mullerthal (mobile=%s, #3592)', async (isMobile) => {
    Platform.OS = 'web' as any
    let finish!: (result: unknown) => void
    mockFetchFiltersOptimized.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await render(<TravelRouteActions travel={{ ...travel, id: 761, categories: [20, 2, 22] }} isMobile={isMobile} />)

    const trigger = screen.getByTestId('travel-navigator-trigger')
    expect(mockFetchFiltersOptimized).not.toHaveBeenCalled()
    fireEvent.press(trigger)
    await waitFor(() => expect(screen.getByTestId('travel-navigator-trigger').props.accessibilityState)
      .toMatchObject({ busy: true, disabled: true }))
    expect(screen.queryByTestId('travel-navigator-google')).toBeNull()
    await waitFor(() => expect(mockFetchFiltersOptimized).toHaveBeenCalledTimes(1))
    await act(async () => finish({
      categories: [{ id: 2, name: 'Поход' }, { id: 22, name: 'Треккинг' }],
      quick_filters: [{ id: 'walking', where: { categories: [2, 21, 22] } }],
    }))
    fireEvent.press(await screen.findByTestId('travel-navigator-google'))
    await waitFor(() => expect(mockOpenExternalUrlInNewTab).toHaveBeenCalledTimes(1))
    expect(new URL(mockOpenExternalUrlInNewTab.mock.calls[0][0]).searchParams.get('travelmode')).toBe('walking')
  })

  it('cancels the lookup on leaving a route and can reopen after returning to it', async () => {
    Platform.OS = 'web' as any
    const walking = { ...travel, id: 761, categories: [2, 22] }
    let finish!: (result: unknown) => void
    mockFetchFiltersOptimized.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const view = await render(<TravelRouteActions travel={walking} isMobile={false} />)
    const trigger = () => screen.getByTestId('travel-navigator-trigger')
    fireEvent.press(trigger(), { timeStamp: 1 })
    await waitFor(() => expect(mockFetchFiltersOptimized).toHaveBeenCalledTimes(1))
    expect(trigger().props.accessibilityState.busy).toBe(true)
    const signal = mockFetchFiltersOptimized.mock.calls[0][0].signal

    await view.rerender(<TravelRouteActions travel={travel} isMobile={false} />)
    expect(signal?.aborted).toBe(true)
    await view.rerender(<TravelRouteActions travel={walking} isMobile={false} />)
    expect(trigger().props.accessibilityState.busy).toBe(false)
    expect(screen.queryByTestId('travel-navigator-google')).toBeNull()

    await act(async () => finish({
      categories: [{ id: 2, name: 'Поход' }, { id: 22, name: 'Треккинг' }],
      quick_filters: [{ id: 'walking', where: { categories: [2, 21, 22] } }],
    }))
    expect(screen.queryByTestId('travel-navigator-google')).toBeNull()
    fireEvent.press(trigger(), { timeStamp: 2 })
    await waitFor(() => expect(mockFetchFiltersOptimized).toHaveBeenCalledTimes(2))
    await screen.findByTestId('travel-navigator-google')
  })

  it('keeps the existing driving link when the route dictionary is unavailable', async () => {
    Platform.OS = 'web' as any
    mockFetchFiltersOptimized.mockRejectedValueOnce(new Error('offline'))
    await render(<TravelRouteActions travel={{ ...travel, categories: [22] }} isMobile={false} />)
    fireEvent.press(screen.getByTestId('travel-navigator-trigger'))
    fireEvent.press(await screen.findByTestId('travel-navigator-google'))
    await waitFor(() => expect(mockOpenExternalUrlInNewTab).toHaveBeenCalledTimes(1))
    expect(new URL(mockOpenExternalUrlInNewTab.mock.calls[0][0]).searchParams.get('travelmode')).toBe('driving')
  })

  it('shows a dropdown menu on desktop web', async () => {
    Platform.OS = 'web' as any
    await render(<TravelRouteActions travel={travel} isMobile={false} />)

    fireEvent.press(screen.getByTestId('travel-navigator-trigger'))
    expect(await screen.findByTestId('travel-navigator-dropdown')).toBeTruthy()

    fireEvent.press(screen.getByTestId('travel-navigator-osmand'))
    await waitFor(() => expect(mockOpenExternalUrlInNewTab).toHaveBeenCalledTimes(1))
    expect(mockOpenExternalUrlInNewTab.mock.calls[0][0]).toMatch(/^https:\/\/osmand\.net\/map\/navigate\//)
  })

  it('builds the GPX file and hands it to the shared save helper', async () => {
    Platform.OS = 'ios' as any
    await render(<TravelRouteActions travel={travel} isMobile />)

    fireEvent.press(screen.getByTestId('travel-gpx-download'))

    await waitFor(() => expect(mockSaveRouteExportFile).toHaveBeenCalledTimes(1))
    const [file] = mockSaveRouteExportFile.mock.calls[0]
    expect(file.filename).toBe('route-seven.gpx')
    expect(file.content).toContain('<rte>')
    await waitFor(() =>
      expect(mockSendAnalyticsEvent).toHaveBeenCalledWith('travel_gpx_download', {
        travel_id: 7,
        points: 2,
      }),
    )
    expect(mockShowToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
  })

  it('names where the navigator route goes in the mobile sheet and the trigger hint', async () => {
    Platform.OS = 'android' as any
    const route = {
      ...travel,
      travelAddress: [
        { id: 1, address: 'Гора Задзерна (смотровая над озером)', coord: '50.72233,15.95876' },
        { id: 2, address: 'Аллея любви', coord: '50.71904,15.95284' },
        { id: 3, address: 'Плотина Букувка', coord: '50.72423,15.94816' },
        { id: 4, address: 'Папротки', coord: '50.73195,15.9612' },
      ],
    }
    await render(<TravelRouteActions travel={route} isMobile />)

    const summary = 'Маршрут по 4 точкам: от «Гора Задзерна (смотровая над озером)» до «Папротки»'
    expect(screen.getByTestId('travel-navigator-trigger').props.accessibilityHint).toBe(summary)
    fireEvent.press(screen.getByTestId('travel-navigator-trigger'))
    expect((await screen.findByTestId('travel-navigator-summary')).props.children).toBe(summary)
  })

  it.each([false, true])('names the waypoint export with its visible count on web (mobile: %s)', async (isMobile) => {
    Platform.OS = 'web' as any
    await render(<TravelRouteActions travel={travel} isMobile={isMobile} />)

    expect(screen.getByText('GPX · 2 точки')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Скачать GPX · 2 точки' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Скачать GPX' })).toBeNull()
  })

  it('shows the route summary in the desktop dropdown and labels GPX as article points', async () => {
    Platform.OS = 'web' as any
    await render(<TravelRouteActions travel={travel} isMobile={false} />)

    expect(screen.getByText('GPX · 2 точки')).toBeTruthy()
    expect(screen.getByTestId('travel-gpx-download').props.accessibilityHint).toBe(
      'Файл GPX: 2 точки статьи, без записанного трека',
    )

    fireEvent.press(screen.getByTestId('travel-navigator-trigger'))
    expect((await screen.findByTestId('travel-navigator-summary')).props.children).toBe(
      'Маршрут по 2 точкам: от «A» до «B»',
    )
  })

  it('omits the route summary when an end point has no name of its own', async () => {
    Platform.OS = 'android' as any
    const unnamed = {
      ...travel,
      // Точка без координат перед безымянной: номер заглушки «Point 3» ≠ позиции в маршруте.
      travelAddress: [travel.travelAddress[0], { id: 2, name: 'Skipped', coord: '' }, { id: 3, coord: '54.0,27.7' }],
    }
    await render(<TravelRouteActions travel={unnamed} isMobile />)

    expect(screen.getByTestId('travel-navigator-trigger').props.accessibilityHint).toBeUndefined()
    fireEvent.press(screen.getByTestId('travel-navigator-trigger'))
    await screen.findByTestId('travel-navigator-google')
    expect(screen.queryByTestId('travel-navigator-summary')).toBeNull()
  })

  it('reports a failed save with an error toast', async () => {
    Platform.OS = 'ios' as any
    mockSaveRouteExportFile.mockResolvedValueOnce(false)
    await render(<TravelRouteActions travel={travel} isMobile />)

    fireEvent.press(screen.getByTestId('travel-gpx-download'))
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })),
    )
    expect(mockSendAnalyticsEvent).not.toHaveBeenCalledWith('travel_gpx_download', expect.anything())
  })
})

it.each([true,false])('takes the Kraków point collection to individual selection while preserving GPX (mobile=%s, #4018)',async isMobile=>{
  jest.clearAllMocks();
  const original=Platform.OS;
  try{
    Platform.OS='web' as any;
    const choosePoint=jest.fn();
    const krakow={...travel,id:568,slug:'krakov-putevoditel-po-mestam-chto-posmotret-v-gorode-i-gde-guliat',
      categories:[20,19],travelAddress:Array.from({length:48},(_,index)=>({id:index+1,name:'Point '+index,coord:`50.${100+index},19.9`}))};
    await render(<TravelRouteActions travel={krakow} isMobile={isMobile} onChoosePoint={choosePoint}/>);
    expect(screen.getByText(/не единый маршрут/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Выбрать точку'));
    expect(choosePoint).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('travel-navigator-google')).toBeNull();
    expect(mockOpenExternalUrlInNewTab).not.toHaveBeenCalled();
    expect(mockFetchFiltersOptimized).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('travel-gpx-download'));
    await waitFor(()=>expect(mockSaveRouteExportFile).toHaveBeenCalled());
    const [file]=mockSaveRouteExportFile.mock.calls.at(-1)!;
    expect(file.content.match(/<wpt /g)).toHaveLength(48);
    expect(file.content).not.toMatch(/<rte(?:>|pt\b)/);
  }finally{Platform.OS=original as any;}
});
