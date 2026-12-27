/** @jest-environment jsdom */
let React: typeof import('react')
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let PlacesCatalogScrollView: typeof import('@/screens/tabs/PlacesWindowedGrid').PlacesCatalogScrollView
let sendScroll: (y: number) => void

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => {
    const R = require('react')
    const ScrollView = R.forwardRef(({ children, onScroll, testID }: any, ref: any) => {
      const node = R.useRef(null)
      R.useImperativeHandle(ref, () => ({ getScrollableNode: () => node.current }))
      sendScroll = y => onScroll({ nativeEvent: { contentOffset: { y }, layoutMeasurement: { height: 675 } } })
      return R.createElement('div', { ref: node, 'data-testid': testID }, children)
    })
    return { Platform: { OS: 'web' }, StyleSheet: { create: (value: unknown) => value }, View: 'div', ScrollView }
  })
  jest.doMock('@/screens/tabs/PlacesScreen.parts', () => ({ PlaceCard: () => null }))
  jest.doMock('@/screens/tabs/PlacesCompactRow', () => ({ PlacesCompactRow: () => null }))
  React = require('react')
  act = React.act
  createRoot = require('react-dom/client').createRoot
  PlacesCatalogScrollView = require('@/screens/tabs/PlacesWindowedGrid').PlacesCatalogScrollView
})

it.each([
  ['click', false, true], ['click', true, true], ['keydown', false, true], ['keydown', true, true],
  ['scroll', false, true], ['scroll', true, true], ['visible blur', false, true],
  // V7 390px. Hide immediately after activation, without any further
  // RNW notification that could independently refresh the visible offset.
  ['click', false, false], ['keydown', false, false], ['scroll', false, false],
] as const)('restores the live offset after %s with hidden scroll event=%s (#%#)', (activation, hiddenScroll, staleCallback) => {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const render = (active: boolean) => act(() => root.render(
    <PlacesCatalogScrollView active={active} testID="scroller"><button>Open map</button></PlacesCatalogScrollView>,
  ))
  try {
    render(true)
    const node = host.querySelector<HTMLElement>('[data-testid="scroller"]')!
    const button = node.querySelector('button')!
    let visible = true
    Object.defineProperty(node, 'clientHeight', { get: () => visible ? 675 : 0 })
    const previous = staleCallback ? 6160 : 6444
    node.scrollTop = previous
    act(() => sendScroll(previous))
    node.scrollTop = 6500
    // No RNW scroll callback for the latest position has arrived yet.
    if (activation !== 'visible blur') {
      act(() => {
        if (activation === 'click') button.click()
        if (activation === 'keydown') button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        if (activation === 'scroll') node.dispatchEvent(new Event('scroll'))
      })
      // An older coalesced RNW notification must not replace the live offset.
      if (staleCallback) act(() => sendScroll(previous))
      // The retained route is hidden by the router before its inactive layout effect.
      visible = false
      node.scrollTop = 0
      if (hiddenScroll) act(() => sendScroll(0))
    }
    render(false)
    visible = false
    node.scrollTop = 0
    visible = true
    render(true)
    expect(node.scrollTop).toBe(6500)
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})
