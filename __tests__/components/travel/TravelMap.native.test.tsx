import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

const mockInjectJavaScript = jest.fn()

jest.mock('react-native-webview', () => ({
  WebView: require('react').forwardRef((props: any, ref: any) => {
    const React = require('react')
    const { View } = require('react-native')
    React.useImperativeHandle(ref, () => ({ injectJavaScript: mockInjectJavaScript }))
    return <View testID="native-travel-map-webview" {...props} />
  }),
}))

jest.mock('@/components/MapPage/MapPlaceBottomCard', () => ({
  __esModule: true,
  default: ({ point, onClose }: any) => {
    const { Text, View } = require('react-native')
    return point ? (
      <View testID="shared-map-place-bottom-card">
        <Text>{point.address}</Text>
        <Text>{point.coord}</Text>
        <Text onPress={onClose}>Закрыть</Text>
      </View>
    ) : null
  },
}))

// #844 — the save-feedback toast must live INSIDE the native Modal (a root-level
// toast renders behind it → save looks like a no-op). Mock the host so the test can
// assert it is wired into the modal without pulling react-native-toast-message.
jest.mock('@/components/ui/ToastHost', () => ({
  __esModule: true,
  default: () => {
    const { View } = require('react-native')
    return <View testID="travel-map-modal-toast-host" />
  },
}))

const { TravelMap } = require('@/components/MapPage/TravelMap.native')

const point = {
  id: 'p1',
  address: 'Ратуша, центр города',
  coord: '50.000000,20.000000',
  travelImageThumbUrl: 'https://example.com/point.jpg',
  categoryName: 'Достопримечательность',
}

describe('TravelMap native shared place card', () => {
  beforeEach(() => {
    mockInjectJavaScript.mockClear()
  })

  it('passes separate validated colored segments to the real native HTML builder (#5093)', async () => {
    const routes = [
      { color: '#ff0000', coords: [[50, 20], [51, 21]] },
      { color: '#badbad', coords: [[91, 20], [0, 0]] },
      { color: '#0000ff', coords: [[-90, -180], [90, 180]] },
    ]
    const view = await render(<TravelMap travelData={[point]} showRouteLine routeLines={routes} />)
    const html = screen.getByTestId('native-travel-map-webview').props.source.html as string
    const encoded = /const routes = (.*);/.exec(html)?.[1]
    expect(JSON.parse(encoded!)).toEqual([routes[0], routes[2]])
    await view.rerender(<TravelMap travelData={[point]} showRouteLine={false} routeLines={routes} />)
    expect(screen.getByTestId('native-travel-map-webview').props.source.html).toContain('const routes = [];')
  })

  it('opens the shared MapPlaceBottomCard when the WebView marker is selected', async () => {
    await render(<TravelMap travelData={[point]} height={420} />)

    await fireEvent(screen.getByTestId('native-travel-map-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'POINT_SELECT', coord: point.coord }),
      },
    })

    expect(screen.getByTestId('shared-map-place-bottom-card')).toBeTruthy()
    expect(screen.getByText('Ратуша, центр города')).toBeTruthy()

    await fireEvent(screen.getByTestId('native-travel-map-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'CLEAR_SELECTED_POINT' }),
      },
    })

    expect(screen.queryByTestId('shared-map-place-bottom-card')).toBeNull()
  })

  it('opens the shared card for a highlighted point from the travel point list', async () => {
    await render(
      <TravelMap
        travelData={[point]}
        highlightedPoint={{ coord: point.coord, key: 'from-list' }}
        height={420}
      />,
    )

    expect(screen.getByTestId('shared-map-place-bottom-card')).toBeTruthy()
    expect(screen.getByText(point.coord)).toBeTruthy()
  })

  it('updates article focus without replacing the document or opening the popup', async () => {
    const colocated = { ...point, id: 'p2', address: 'Галерея возле ратуши' }
    const travelData = [point, colocated]
    const map = await render(<TravelMap travelData={travelData} enableClustering />)
    const htmlSource = screen.getByTestId('native-travel-map-webview').props.source

    await map.rerender(
      <TravelMap
        travelData={travelData}
        enableClustering
        selectedPointId="p1"
        highlightedPoint={{ coord: point.coord, key: 'first', pointId: 'p1' }}
      />,
    )
    expect(mockInjectJavaScript).not.toHaveBeenCalled()

    await fireEvent(screen.getByTestId('native-travel-map-webview'), 'loadEnd')
    expect(mockInjectJavaScript).toHaveBeenLastCalledWith(expect.stringContaining('\\"focusPointId\\":\\"p1\\"'))

    await map.rerender(
      <TravelMap
        travelData={travelData}
        enableClustering
        selectedPointId="p2"
        highlightedPoint={{ coord: colocated.coord, key: 'second', pointId: 'p2' }}
      />,
    )
    expect(screen.getByTestId('native-travel-map-webview').props.source).toBe(htmlSource)
    expect(mockInjectJavaScript).toHaveBeenLastCalledWith(expect.stringContaining('\\"focusPointId\\":\\"p2\\"'))
    expect(screen.queryByTestId('shared-map-place-bottom-card')).toBeNull()
  })

  it('identifies colocated markers by ID and filters unknown article point messages', async () => {
    const colocated = { ...point, id: 2, address: 'Галерея возле ратуши' }
    const onPointSelect = jest.fn()
    await render(<TravelMap travelData={[point, colocated]} enableClustering onPointSelect={onPointSelect} />)

    await fireEvent(screen.getByTestId('native-travel-map-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'POINT_SELECT', pointId: 'unknown', coord: point.coord }) },
    })
    expect(onPointSelect).not.toHaveBeenCalled()
    expect(screen.queryByTestId('shared-map-place-bottom-card')).toBeNull()

    await fireEvent(screen.getByTestId('native-travel-map-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'POINT_SELECT', pointId: 2, coord: point.coord }) },
    })
    expect(onPointSelect).toHaveBeenCalledWith('2')
    expect(screen.getByText(colocated.address)).toBeTruthy()
    expect(screen.queryByText(point.address)).toBeNull()
  })

  it('mounts the toast host inside the modal so «Мои точки» save feedback is visible', async () => {
    await render(
      <TravelMap
        travelData={[point]}
        highlightedPoint={{ coord: point.coord, key: 'from-list' }}
        height={420}
      />,
    )

    // #844 — nested toast host lives next to the bottom card inside the Modal.
    expect(screen.getByTestId('travel-map-modal-toast-host')).toBeTruthy()
  })

  it('renders travel-point markers with the shared brand bird divIcon', async () => {
    await render(<TravelMap travelData={[point]} height={420} />)

    const html = screen.getByTestId('native-travel-map-webview').props.source.html as string
    // #843 — same brand bird as web/native /map (size/anchor mirror useLeafletIcons),
    // not the old raster SVG data-URI pin.
    expect(html).toContain('L.divIcon')
    expect(html).toContain("className: 'metravel-marker'")
    expect(html).toContain('iconSize: [48, 58]')
    expect(html).toContain('iconAnchor: [24, 54]')
    expect(html).toContain('0 0 100 100')
    expect(html).not.toContain('data:image/svg+xml')
  })

  // #2135: ссылка из WebView-карты на статью нашего сайта открывается экраном
  // приложения, а не в Safari, где сайт показывает cookie-баннер.
  it('opens a metravel.by travel link from the map WebView inside the app', async () => {
    const { router } = require('expo-router')
    const { Linking } = require('react-native')
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    ;(router.push as jest.Mock).mockClear()

    await render(<TravelMap travelData={[point]} height={420} />)

    await fireEvent(screen.getByTestId('native-travel-map-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'OPEN_URL', url: 'https://metravel.by/travels/forty-krakova' }),
      },
    })

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/travels/forty-krakova'))
    expect(openSpy).not.toHaveBeenCalled()
    openSpy.mockRestore()
  })
})
