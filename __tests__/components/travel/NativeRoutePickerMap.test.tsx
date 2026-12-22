import React from 'react'
import { StyleSheet, useWindowDimensions } from 'react-native'
import { fireEvent, render, type RenderResult } from '@testing-library/react-native'

import {
  resolveRoutePickerMapHeight,
  ROUTE_PICKER_MAP_HEIGHT_MAX,
  ROUTE_PICKER_MAP_HEIGHT_MIN,
} from '@/components/travel/stepRoute/helpers'
import {
  NativeRoutePickerMap,
  type NativeRoutePickerMapHandle,
} from '@/components/travel/stepRoute/NativeRoutePickerMap'

const mockInjectJavaScript = jest.fn()


// Общий мок из `__tests__/setup.ts` — функциональный компонент без ref, поэтому
// `webViewRef.current` там всегда null и мост RN → WebView не наблюдаем.
// #1722 добавил кнопку, которая ходит именно через мост, — подменяем мок на
// forwardRef, чтобы проверять сам вызов, а не «ничего не упало».
jest.mock('react-native-webview', () => {
  const ReactModule = require('react')
  const RN = require('react-native')

  const WebView = ReactModule.forwardRef(function WebView(props: any, ref: any) {
    ReactModule.useImperativeHandle(ref, () => ({ injectJavaScript: mockInjectJavaScript }), [])
    return ReactModule.createElement(RN.View, props)
  })

  return { __esModule: true, WebView, default: WebView }
})

describe('NativeRoutePickerMap', () => {
  beforeEach(() => {
    mockInjectJavaScript.mockClear()
  })

  const renderMap = async (ref?: React.Ref<NativeRoutePickerMapHandle>) =>
    await render(
      <NativeRoutePickerMap
        ref={ref}
        markers={[]}
        onAddPoint={jest.fn()}
        onMovePoint={jest.fn()}
        onSelectPoint={jest.fn()}
      />,
    )

  // Карта считается готовой не по монтированию, а по MAP_READY из WebView:
  // только к этому моменту в документе определён `__mtRouteAddCenterPoint`.
  const reportMapReady = async (screen: RenderResult) =>
    fireEvent(screen.getByTestId('travel-wizard.step-route.native-map'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'MAP_READY' }) },
    })

  it('stacks the hint above the action row with the primary add action on narrow native screens', async () => {
    const screen = await renderMap()

    expect(StyleSheet.flatten(screen.getByTestId('travel-wizard.step-route.native-map-controls').props.style))
      .toEqual(expect.objectContaining({
        flexDirection: 'column',
        alignItems: 'stretch',
      }))

    const addButton = screen.getByTestId('travel-wizard.step-route.add-point')
    const resolvedAddStyle = typeof addButton.props.style === 'function'
      ? addButton.props.style({ pressed: false })
      : addButton.props.style

    expect(StyleSheet.flatten(resolvedAddStyle)).toEqual(expect.objectContaining({
      flexGrow: 1,
      justifyContent: 'center',
    }))
  })

  // #1723 — оба действия ряда переведены на общий `Button`, и после этого
  // структурный гард `scripts/guard-touch-targets.js` их не видит: он ищет
  // `Pressable`/перечисленные обёртки, а `Button` объявлен через
  // `forwardRef(...)` и в список не попал. Тач-таргет 44dp здесь больше нечем
  // держать, кроме этой проверки: `style` потребителя применяется ПОСЛЕ
  // `sizeStyles`, поэтому любая будущая правка раскладки может ужать высоту.
  it('keeps both row actions at the minimum touch target after moving to the shared Button', async () => {
    const screen = await renderMap()

    const resolveStyle = (testID: string) => {
      const node = screen.getByTestId(testID)
      const style = typeof node.props.style === 'function'
        ? node.props.style({ pressed: false, hovered: false })
        : node.props.style
      return StyleSheet.flatten(style) as { minHeight?: number; minWidth?: number }
    }

    const addStyle = resolveStyle('travel-wizard.step-route.add-point')
    expect(addStyle.minHeight).toBeGreaterThanOrEqual(44)

    const locationStyle = resolveStyle('travel-wizard.step-route.my-location')
    expect(locationStyle.minHeight).toBeGreaterThanOrEqual(44)
    expect(locationStyle.minWidth).toBeGreaterThanOrEqual(44)
  })

  // Главная регрессия #1722: подсказка и действия были ПОДВАЛОМ под полотном в
  // 380 пт, поэтому на 375×812 в видимую полосу шага не попадал ни один способ
  // добавить точку — тестировщик видел только карту. Порядок узлов и есть фикс.
  it('renders the controls before the map canvas so both fit one screen', async () => {
    const screen = await renderMap()

    const rendered = JSON.stringify(screen.toJSON())
    const controlsIndex = rendered.indexOf('travel-wizard.step-route.native-map-controls')
    const canvasIndex = rendered.indexOf('travel-wizard.step-route.native-map-canvas')

    expect(controlsIndex).toBeGreaterThanOrEqual(0)
    expect(canvasIndex).toBeGreaterThanOrEqual(0)
    expect(controlsIndex).toBeLessThan(canvasIndex)
  })

  it('adds a point at the map centre through the existing POINT_ADD bridge', async () => {
    const screen = await renderMap()
    await reportMapReady(screen)

    await fireEvent.press(screen.getByTestId('travel-wizard.step-route.add-point'))

    expect(mockInjectJavaScript).toHaveBeenCalledWith('window.__mtRouteAddCenterPoint();true;')
  })

  // Пока MAP_READY не пришёл, моста в документе ещё нет: инъекция упала бы
  // внутри WebView молча, и кнопка «сработала» бы вхолостую — ровно то «нажал
  // и ничего не произошло», из-за которого заведена задача.
  it('keeps the add action inert and visibly disabled until the map reports ready', async () => {
    const screen = await renderMap()

    const addButton = screen.getByTestId('travel-wizard.step-route.add-point')
    expect(addButton.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }))

    await fireEvent.press(addButton)
    expect(mockInjectJavaScript).not.toHaveBeenCalled()

    await reportMapReady(screen)

    expect(screen.getByTestId('travel-wizard.step-route.add-point').props.accessibilityState)
      .toEqual(expect.objectContaining({ disabled: false }))
  })

  it('does not fire the bridge from the point list before the map is ready', async () => {
    const ref = React.createRef<NativeRoutePickerMapHandle>()
    await renderMap(ref)

    ref.current?.addPointAtCenter()

    expect(mockInjectJavaScript).not.toHaveBeenCalled()
  })

  // Тот же путь отдан наружу: у списка точек под картой своя кнопка, и она
  // обязана вести не в копию логики, а ровно сюда.
  it('exposes addPointAtCenter to the point list below the map', async () => {
    const ref = React.createRef<NativeRoutePickerMapHandle>()
    const screen = await renderMap(ref)
    await reportMapReady(screen)

    ref.current?.addPointAtCenter()

    expect(mockInjectJavaScript).toHaveBeenCalledWith('window.__mtRouteAddCenterPoint();true;')
  })

  // Высоту окна в jsdom задаёт среда, а не мы, поэтому сверяем не с числом, а с
  // тем, что даёт формула на фактическом окне: проверяется именно связь полотна
  // с окном. Сами числа формулы закреплены отдельным блоком ниже.
  it('sizes the canvas from the window instead of a fixed 380pt', async () => {
    let observedWindowHeight = 0
    function WindowProbe() {
      observedWindowHeight = useWindowDimensions().height
      return null
    }
    await render(<WindowProbe />)

    const screen = await renderMap()
    const canvas = screen.getByTestId('travel-wizard.step-route.native-map-canvas')

    expect(observedWindowHeight).toBeGreaterThan(0)
    expect(StyleSheet.flatten(canvas.props.style)).toEqual(
      expect.objectContaining({ height: resolveRoutePickerMapHeight(observedWindowHeight) }),
    )
  })
})

describe('resolveRoutePickerMapHeight', () => {
  // iPhone 12/13 mini — экран из отчёта тестировщика: видимая полоса шага ~420 пт,
  // и прежние 380 не оставляли места ни подсказке, ни кнопкам.
  it('leaves room for the controls on a 812pt screen', () => {
    const height = resolveRoutePickerMapHeight(812)

    expect(height).toBe(276)
    expect(height + 140).toBeLessThanOrEqual(420)
  })

  it('keeps the previous canvas on tall screens', () => {
    expect(resolveRoutePickerMapHeight(1366)).toBe(ROUTE_PICKER_MAP_HEIGHT_MAX)
  })

  it('never collapses the canvas on short screens', () => {
    expect(resolveRoutePickerMapHeight(560)).toBe(ROUTE_PICKER_MAP_HEIGHT_MIN)
  })

  it('falls back to the maximum when the window size is unknown', () => {
    expect(resolveRoutePickerMapHeight(0)).toBe(ROUTE_PICKER_MAP_HEIGHT_MAX)
    expect(resolveRoutePickerMapHeight(Number.NaN)).toBe(ROUTE_PICKER_MAP_HEIGHT_MAX)
  })
})
