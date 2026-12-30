import React from 'react'
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'

import {
  MapScreenDesktopChrome,
  MapScreenDesktopOverlays,
} from '@/components/MapPage/MapScreenParts/MapScreenDesktop'
import { mockAndroidBack } from '@/__tests__/helpers/androidBack'
import { mockBack } from '@/__tests__/helpers/expoRouterMock'
import { restartMapOnboarding } from '@/components/MapPage/MapOnboarding'
import { getStyles } from '@/screens/tabs/map.styles'
import { getDesktopBranchInsets } from '@/screens/tabs/mapDesktopInsets'
import { translate as i18nT } from '@/i18n'

jest.mock('expo-router', () => ({
  usePathname: () => '/map',
  useRouter: require('@/__tests__/helpers/expoRouterMock').mockUseRouter,
  useFocusEffect: require('@/__tests__/helpers/androidBack').useMockFocusEffect,
}))

jest.mock('@/screens/tabs/mapDeferred', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    ActiveFiltersBar: () => null,
    MapOnboarding: () => null,
    TravelListPanel: () => React.createElement(View, { testID: 'travel-list-panel' }),
  }
})

jest.mock('@/components/MapPage/MapOnboarding', () => ({
  __esModule: true,
  restartMapOnboarding: jest.fn(),
}))

jest.mock('@/components/MapPage/MapOfflineIndicator', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    MAP_OFFLINE_INDICATOR_TOP: 10,
    MapOfflineIndicator: (props: any) => React.createElement(View, { testID: 'offline-indicator', ...props }),
  }
})

jest.mock('@/components/MapPage/MapMobile/MapMobileLayersPopover', () => {
  const React = require('react')
  const { View } = require('react-native')
  return { MapMobileLayersPopover: (props: any) => React.createElement(View, { testID: 'layers-popover', top: props.top, right: props.right, maxHeight: props.maxHeight }) }
})

jest.mock('@/components/MapPage/MapMobile/MapMobileRadiusPopover', () => {
  const React = require('react')
  const { View } = require('react-native')
  return { MapMobileRadiusPopover: (props: any) => React.createElement(View, { testID: 'radius-popover', top: props.top, right: props.right, maxHeight: props.maxHeight }) }
})

const themedColors: any = {
  background: '#ffffff',
  backgroundSecondary: '#f7f7f7',
  surface: '#ffffff',
  surfaceMuted: '#f5f5f5',
  surfaceAlpha40: 'rgba(255,255,255,0.4)',
  border: '#e5e5e5',
  borderLight: '#eeeeee',
  overlay: 'rgba(0,0,0,0.35)',
  overlayLight: 'rgba(0,0,0,0.1)',
  primary: '#3b82f6',
  primaryAlpha30: 'rgba(59,130,246,0.3)',
  primaryLight: '#dbeafe',
  text: '#111111',
  textMuted: '#666666',
  textInverse: '#ffffff',
  textOnPrimary: '#ffffff',
  warning: '#f59e0b',
  shadows: {
    light: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
    medium: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
    heavy: { shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  },
  boxShadows: { card: '0 1px 2px rgba(0,0,0,0.1)', medium: '0 6px 16px rgba(0,0,0,0.12)' },
}

// #2243: the visible chevron is hidden from screen readers on native (its twin
// is read); queries address it as the touch target, so ONLY its queries include
// hidden elements — every other query still fails on an accidentally hidden node.
const CHEVRON = ['map-panel-collapse-button', { includeHiddenElements: true }] as const

const PANEL_WIDTH_NATIVE = 360
const COLLAPSED_STRIP_WIDTH = 56

// The desktop chrome beside a stand-in map host, inside the shell row.
function Chrome({ isWeb = false, targetRegistry, panelStyle = null }: { isWeb?: boolean; targetRegistry?: any; panelStyle?: object | null }) {
  const [collapsed, setCollapsed] = React.useState(false)
  const [tab, setTab] = React.useState<'filters' | 'travels'>('filters')
  const styles = getStyles(false, 0, themedColors)
  return (
    <View testID="map-row" style={styles.mapContainer}>
      <MapScreenDesktopChrome
        targetRegistry={targetRegistry}
        styles={styles}
        themedColors={themedColors}
        isWeb={isWeb}
        isMobile={false}
        isDesktopCollapsed={collapsed}
        desktopPanelWidth={384}
        rightPanelTab={tab}
        activePanelTab={tab === 'travels' ? 'travels' : 'search'}
        panelRef={null}
        panelStyle={panelStyle}
        toggleDesktopCollapse={() => setCollapsed((value) => !value)}
        handleSelectSearchTab={() => setTab('filters')}
        handleSelectRouteTab={() => setTab('filters')}
        selectTravelsTab={() => setTab('travels')}
        handleResizeMouseDown={jest.fn()}
        filtersPanelProps={null}
        activeFilterItems={[]}
        handleRemoveActiveFilter={jest.fn()}
        handleClearAllFilters={jest.fn()}
        handleExpandRadius={jest.fn()}
        travelsData={[]}
        loading={false}
        isFetching={false}
        isPlaceholderData={false}
        hasMore={false}
        refetchMapData={jest.fn()}
        buildRouteTo={jest.fn()}
        travelsCount={123}
        currentRadius="60"
        coordinates={null}
        transportMode="car"
        isConnected
        mapReady
        shouldLoadOnboarding={false}
      />
      <View testID="map-host" style={styles.mapHost} />
    </View>
  )
}

it('ignores a closed mobile transition when the web desktop panel is expanded (#4038)', async () => {
  const view = await render(<Chrome isWeb panelStyle={{ opacity: 0, transform: [{ translateX: 16 }] }} />)
  const expandedStyle = () => StyleSheet.flatten(view.getByTestId('map-panel-expanded').props.style)
  expect(expandedStyle().opacity).not.toBe(0)
  expect(expandedStyle().transform).toBeUndefined()
  expect(expandedStyle().width).toBe(384)

  await fireEvent.press(view.getByTestId(...CHEVRON))
  expect(view.queryByTestId('map-panel-expanded')).toBeNull()
  await fireEvent.press(view.getByTestId('map-panel-expand-button'))
  expect(expandedStyle().opacity).not.toBe(0)
  expect(expandedStyle().width).toBe(384)
})

const findByTestID = (node: any, testID: string): any => {
  if (!node || typeof node !== 'object') return null
  if (node.props?.testID === testID) return node
  for (const kid of node.children ?? []) {
    const found = findByTestID(kid, testID)
    if (found) return found
  }
  return null
}
it('native wide chrome registers its actual three panel tab hosts for tour measurements', async () => {
  const original = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
  const registry = Object.fromEntries(['filters', 'travels', 'route'].map(name => [`map-panel-tab-${name}`, React.createRef<View>()]))
  const view = await render(<Chrome targetRegistry={registry} />)
  for (const [id, ref] of Object.entries(registry)) {
    expect(view.getByTestId(id)).toBeTruthy()
    expect((ref.current as any)?.props.testID).toBe(id)
    expect(ref.current?.measureInWindow).toEqual(expect.any(Function))
  }
  expect(view.queryByTestId('map-mobile-filters-button')).toBeNull()
  await view.unmount()
  Object.defineProperty(Platform, 'OS', { configurable: true, value: original })
})

const rowChildren = (utils: Awaited<ReturnType<typeof render>>) =>
  (findByTestID(utils.toJSON(), 'map-row')?.children ?? []) as any[]
const widthOf = (node: any) => StyleSheet.flatten(node?.props?.style)?.width

// #2172 — iPad and Android tablets (width ≥ 768) render the desktop branch. It
// used to be assembled from web gates: the header showed the phone «Скрыть
// панель», which left an invisible 360pt column in the row, and the strip,
// the collapse chevron and the on-map controls existed only on web.
describe.each(['ios', 'android'])('map desktop branch on a %s tablet (#2172)', (os) => {
  const originalOS = Platform.OS

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: os })
  })

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS })
  })

  // #2217 — the header row belongs to the tabs only: «Фильтры» became the third
  // tab, «Подсказки» moved onto the map, «Сбросить» into the filters footer.
  it('the panel header is the three tabs, without header actions or the phone «Скрыть панель»', async () => {
    const utils = await render(<Chrome />)

    for (const testID of ['map-panel-tab-travels', 'map-panel-tab-route', 'map-panel-tab-filters']) {
      expect(utils.getByTestId(testID)).toBeTruthy()
    }
    for (const testID of [
      'map-filters-button',
      'map-help-button',
      'map-reset-filters-button',
      'map-close-panel-button',
      'map-panel-tab-search',
    ]) {
      expect(utils.queryByTestId(testID)).toBeNull()
    }
    // The mouse-driven resize handle stays web-only.
    expect(utils.queryByTestId('map-panel-resize-handle')).toBeNull()
  })

  // Native honours hitSlop (web ignores it): a slop wider than the gap to the
  // neighbour reached into the neighbour's own 44pt box (the right 6pt of
  // «Места» opened «Маршрут»). The own box is the target
  // (scripts/guard-touch-targets.js).
  it('header tabs never reach into their neighbour', async () => {
    const utils = await render(<Chrome />)
    const styles = getStyles(false, 0, themedColors)
    const gap = Number(styles.tabsSegment.columnGap)
    expect(Number.isFinite(gap)).toBe(true)

    for (const testID of ['map-panel-tab-travels', 'map-panel-tab-route', 'map-panel-tab-filters']) {
      const slop = utils.getByTestId(testID).props.hitSlop
      const reach = slop == null ? 0 : typeof slop === 'number' ? slop : Math.max(slop.left ?? 0, slop.right ?? 0)
      expect(reach).toBeLessThanOrEqual(gap)
    }
  })

  it('collapses into the 56pt strip with no 360pt column left in the row, then expands back', async () => {
    const utils = await render(<Chrome />)

    let row = rowChildren(utils)
    // #2243: the chevron's screen-reader twin in its slot, then the panel, then
    // the visible chevron — the panel's row sibling (inside the row's bounds:
    // Android routes the native touch by parent bounds), placed absolutely.
    expect(row.map((node) => node.props.testID ?? (widthOf(node) === PANEL_WIDTH_NATIVE ? 'panel' : '?'))).toEqual([
      'map-panel-collapse-lead',
      'panel',
      'map-panel-collapse-button',
      'map-host',
    ])
    expect(StyleSheet.flatten(row[2].props.style).position).toBe('absolute')

    await fireEvent.press(utils.getByTestId(...CHEVRON))

    row = rowChildren(utils)
    expect(row).toHaveLength(2)
    expect(row[0].props.testID).toBe('map-panel-collapsed')
    expect(widthOf(row[0])).toBe(COLLAPSED_STRIP_WIDTH)
    expect(row.some((node) => widthOf(node) === PANEL_WIDTH_NATIVE)).toBe(false)
    expect(utils.queryByTestId('map-panel-tab-travels')).toBeNull()

    await fireEvent.press(utils.getByTestId('map-panel-expand-button'))

    row = rowChildren(utils)
    expect(row).toHaveLength(4)
    expect(row[0].props.testID).toBe('map-panel-collapse-lead')
    expect(widthOf(row[1])).toBe(PANEL_WIDTH_NATIVE)
  })

  // #2243 (device QA: iOS and Android both read the chevron after the panel
  // content). What the reading order depends on, per platform:
  // - iOS reads subviews in MOUNT order, and Fabric mounts siblings stably
  //   sorted by zIndex for positioned views (`ConcreteViewShadowNode.h`
  //   orderIndex, `sliceChildShadowNodeViewPairs.cpp`) — modelled below;
  // - Android sorts a container's children by geometry (AOSP
  //   `ViewGroup.ViewLocationHolder`, STRIPE: one above the other → top first;
  //   vertically overlapping → smaller `left` first; then top, then the taller).
  const orderIndex = (node: any) => {
    const style = StyleSheet.flatten(node?.props?.style) ?? {}
    return style.position && style.position !== 'static' ? Number(style.zIndex ?? 0) : 0
  }
  const mountOrder = (nodes: any[]) =>
    nodes.map((node, index) => ({ node, index })).sort((a, b) => orderIndex(a.node) - orderIndex(b.node) || a.index - b.index)
  const iosReadingOrder = (node: any, out: string[] = []): string[] => {
    if (!node || typeof node !== 'object' || node.props?.accessibilityElementsHidden) return out
    if (node.props?.accessible && node.props?.testID) out.push(node.props.testID)
    for (const { node: kid } of mountOrder(node.children ?? [])) iosReadingOrder(kid, out)
    return out
  }

  it('iOS mount order reads the chevron twin first; the visible chevron is hidden from screen readers', async () => {
    const utils = await render(<Chrome />)
    const order = iosReadingOrder(findByTestID(utils.toJSON(), 'map-row'))
    expect(order[0]).toBe('map-panel-collapse-a11y')
    expect(order.indexOf('map-panel-collapse-a11y')).toBeLessThan(order.indexOf('map-panel-tab-travels'))
    expect(order).not.toContain('map-panel-collapse-button')
    // Hidden from VoiceOver and TalkBack alike; the twin is not.
    expect(utils.queryByTestId('map-panel-collapse-button')).toBeNull()
    const twin = utils.getByTestId('map-panel-collapse-a11y')
    expect(twin.props.accessibilityRole).toBe('button')
    expect(twin.props.accessibilityLabel).toBe(utils.getByTestId(...CHEVRON).props.accessibilityLabel)
    expect(findByTestID(utils.toJSON(), 'map-panel-collapse-lead').props.pointerEvents).toBe('none')
    // The twin carries no zIndex: anything with one would mount after the panel.
    expect(orderIndex(findByTestID(utils.toJSON(), 'map-panel-collapse-lead'))).toBe(0)
  })

  it.each([0, 48])('Android geometry reads the chevron twin before the panel and the map (left inset %i)', (leftInset) => {
    const styles = getStyles(false, 24, themedColors, false, { left: leftInset, right: 0 })
    const flat = (style: any) => StyleSheet.flatten(style)
    const lead = flat(styles.collapseToggleLead)
    const twin = flat(styles.collapseToggleA11y)
    const chevron = flat(styles.collapseToggleInPanel)
    const rowPadLeft = styles.mapContainer.paddingLeft as number
    const rowPadTop = styles.mapContainer.paddingTop as number
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height })
    const leadRect = rect(lead.left, lead.top, lead.width, lead.height)
    const panelRect = rect(rowPadLeft, rowPadTop, PANEL_WIDTH_NATIVE, 600)
    const mapRect = rect(rowPadLeft + PANEL_WIDTH_NATIVE + 16, rowPadTop, 400, 600)
    const chevronRect = rect(chevron.left, chevron.top, chevron.width, chevron.height)
    const stripe = (a: any, b: any) => {
      if (a.bottom - b.top <= 0) return -1
      if (a.top - b.bottom >= 0) return 1
      if (a.left !== b.left) return a.left - b.left
      if (a.top !== b.top) return a.top - b.top
      return -((a.bottom - a.top) - (b.bottom - b.top))
    }
    const order = [
      { id: 'panel', r: panelRect },
      { id: 'map', r: mapRect },
      { id: 'lead', r: leadRect },
    ].sort((a, b) => stripe(a.r, b.r)).map((item) => item.id)
    expect(order).toEqual(['lead', 'panel', 'map'])
    // The twin's focus frame is the visible chevron's frame, inside its slot.
    expect(rect(twin.left, twin.top, twin.width, twin.height)).toEqual(chevronRect)
    expect(chevronRect.right).toBeLessThanOrEqual(leadRect.right)
    expect(chevronRect.bottom).toBeLessThanOrEqual(leadRect.bottom)
  })

  // #2243 — screen-reader focus around the chevron, and its activation.
  it('moves focus across the toggle; the twin activates the same toggle', async () => {
    const focusSpy = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {})
    try {
      const utils = await render(<Chrome />)
      expect(focusSpy).not.toHaveBeenCalled()

      await fireEvent.press(utils.getByTestId(...CHEVRON))
      expect(focusSpy).toHaveBeenCalledTimes(1)
      const [expandNode, expandEvent] = focusSpy.mock.calls[0] as any[]
      expect(expandEvent).toBe('focus')
      expect(expandNode.props.testID).toBe('map-panel-expand-button')

      await fireEvent.press(utils.getByTestId('map-panel-expand-button'))
      expect(focusSpy).toHaveBeenCalledTimes(2)
      expect(focusSpy.mock.calls[1][1]).toBe('focus')
      // Focus returns to the node screen readers read — the twin.
      expect((focusSpy.mock.calls[1][0] as any).props.testID).toBe('map-panel-collapse-a11y')

      // Screen-reader activation of the twin collapses the panel.
      const twin = utils.getByTestId('map-panel-collapse-a11y')
      await act(() => {
        if (Platform.OS === 'ios') twin.props.onAccessibilityTap()
        else twin.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } })
      })
      expect(utils.getByTestId('map-panel-collapsed')).toBeTruthy()
      await fireEvent.press(utils.getByTestId('map-panel-expand-button'))

      // A strip icon expands the panel on its tab — not a chevron: no focus jump.
      await fireEvent.press(utils.getByTestId(...CHEVRON))
      focusSpy.mockClear()
      await fireEvent.press(
        utils.getByLabelText(
          i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.spisok_tochek_value1_3daae6f8', { value1: 123 }),
        ),
      )
      expect(focusSpy).not.toHaveBeenCalled()
    } finally {
      focusSpy.mockRestore()
    }
  })

  it('a strip icon expands the panel on its tab', async () => {
    const utils = await render(<Chrome />)

    await fireEvent.press(utils.getByTestId(...CHEVRON))
    await fireEvent.press(
      utils.getByLabelText(
        i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.spisok_tochek_value1_3daae6f8', { value1: 123 }),
      ),
    )

    expect(utils.queryByTestId('map-panel-collapsed')).toBeNull()
    expect(utils.getByTestId('travel-list-panel')).toBeTruthy()
  })

  const renderOverlays = async (topInset = 0, isConnected = true, side = { left: 0, right: 0 }) =>
    await render(
      <MapScreenDesktopOverlays
        styles={getStyles(false, topInset, themedColors, false, side)}
        themedColors={themedColors}
        isMobile={false}
        insets={getDesktopBranchInsets({ top: topInset, ...side })}
        isConnected={isConnected}
        mapReady
        shouldLoadOnboarding={false}
        mapUiApi={null}
        overlayOptions={[]}
        enabledOverlays={{}}
        onOverlayToggle={jest.fn()}
        onResetOverlays={jest.fn()}
        radiusOptions={[{ id: '60', name: '60' }]}
        radiusValue="60"
        onRadiusSelect={jest.fn()}
      />,
    )

  // Over the native map WebView a hitSlop ring leaks taps on Android: the JS
  // target grows by it while the native touch outside the view lands on the
  // map (a route point in «Маршрут»). Targets are their own 44pt boxes.
  it('controls over or beside the map carry no hitSlop', async () => {
    const chrome = await render(<Chrome />)
    expect(chrome.getByTestId(...CHEVRON).props.hitSlop).toBeUndefined()
    await fireEvent.press(chrome.getByTestId(...CHEVRON))
    expect(chrome.getByTestId('map-panel-expand-button').props.hitSlop).toBeUndefined()

    const overlays = await renderOverlays()
    expect(overlays.getByTestId('map-desktop-help-button').props.hitSlop).toBeUndefined()
    expect(overlays.getByTestId('map-desktop-layers-button').props.hitSlop).toBeUndefined()
    expect(overlays.getByTestId('map-desktop-radius-button').props.hitSlop).toBeUndefined()
  })

  // BUG-CLASS-5: an open overlay closes on Android Back before Back navigates
  // away, as the phone layout already does for the same popovers.
  it('Android Back closes an open on-map popover first; with none open Back stays default', async () => {
    const back = mockAndroidBack()
    mockBack.mockClear()
    try {
      const utils = await renderOverlays()
      await fireEvent.press(utils.getByTestId('map-desktop-radius-button'))
      expect(utils.getByTestId('radius-popover')).toBeTruthy()

      if (os === 'android') {
        await back.focus(false)
        expect(await back.press()).toBe(false)
        expect(utils.getByTestId('radius-popover')).toBeTruthy()
        await back.focus(true)
        expect(await back.press()).toBe(true)
        expect(utils.queryByTestId('radius-popover')).toBeNull()
        expect(mockBack).not.toHaveBeenCalled()
        expect(await back.press()).toBe(true)
        expect(mockBack).toHaveBeenCalledTimes(1)
      } else {
        expect(back.handlers.size).toBe(0)
      }
    } finally {
      back.restore()
    }
  })

  it('the map carries «Радиус», «Слои», «Подсказки» in reading order; the floating filters button is gone', async () => {
    const utils = await renderOverlays()

    // Exactly the three on-map controls in the order of the picture: the top
    // row left to right, then «Подсказки» under «Слои» (#2217 moved it here
    // from the panel header); no floating filters button.
    expect(utils.getAllByRole('button').map((button) => button.props.testID)).toEqual([
      'map-desktop-radius-button',
      'map-desktop-layers-button',
      'map-desktop-help-button',
    ])
    expect(utils.getByLabelText(i18nT('map:components.MapPage.MapPanelHeader.pokazat_podskazki_po_karte_5d9bc7dd'))).toBeTruthy()
    ;(restartMapOnboarding as jest.Mock).mockClear()
    await fireEvent.press(utils.getByTestId('map-desktop-help-button'))
    expect(restartMapOnboarding).toHaveBeenCalledTimes(1)

    // One cluster of 44 boxes 8 apart: «Радиус» and «Слои» in the top row with
    // «Слои» at the edge, «Подсказки» under «Слои» — the row does not grow left
    // into the centred «Искать в этой области» pill.
    const box = (testID: string) => StyleSheet.flatten(utils.getByTestId(testID).props.style)
    const [help, radius, layers] = [
      box('map-desktop-help-button'),
      box('map-desktop-radius-button'),
      box('map-desktop-layers-button'),
    ]
    expect(radius.top).toBe(layers.top)
    for (const fab of [help, radius, layers]) expect([fab.width, fab.height]).toEqual([44, 44])
    expect(layers.right).toBe(16)
    expect(radius.right - layers.right - layers.width).toBe(8)
    expect(help.right).toBe(layers.right)
    expect(help.top - layers.top - layers.height).toBe(8)

    // The «Слои» card opens on the spot of «Подсказки»: the button would sit
    // on the card's «×» (and start the tour), so it is gone while «Слои» is open.
    await fireEvent.press(utils.getByTestId('map-desktop-layers-button'))
    expect(utils.getByTestId('layers-popover')).toBeTruthy()
    expect(utils.queryByTestId('map-desktop-help-button')).toBeNull()
    await fireEvent.press(utils.getByTestId('map-desktop-radius-button'))
    expect(utils.getByTestId('radius-popover')).toBeTruthy()
    expect(utils.queryByTestId('layers-popover')).toBeNull()
    expect(utils.getByTestId('map-desktop-help-button')).toBeTruthy()
  })

  // #2263 — «Подсказки» stay reachable with the panel collapsed into the strip,
  // while tour steps 2–4 point at the panel tabs: the button expands the panel
  // before the tour starts; with the panel open it only starts the tour.
  it.each([
    [true, 1],
    [false, 0],
  ])('«Подсказки» with the panel collapsed=%s expand it %i time(s) before the tour', async (collapsed, expands) => {
    const toggleDesktopCollapse = jest.fn()
    const utils = await render(
      <MapScreenDesktopOverlays
        styles={getStyles(false, 0, themedColors)}
        themedColors={themedColors}
        isMobile={false}
        isConnected
        mapReady
        shouldLoadOnboarding={false}
        isDesktopCollapsed={collapsed}
        toggleDesktopCollapse={toggleDesktopCollapse}
      />,
    )
    ;(restartMapOnboarding as jest.Mock).mockClear()

    await fireEvent.press(utils.getByTestId('map-desktop-help-button'))

    expect(toggleDesktopCollapse).toHaveBeenCalledTimes(expands)
    expect(restartMapOnboarding).toHaveBeenCalledTimes(1)
    if (expands) {
      expect(toggleDesktopCollapse.mock.invocationCallOrder[0]).toBeLessThan(
        (restartMapOnboarding as jest.Mock).mock.invocationCallOrder[0],
      )
    }
  })

  // The map route has no app header on native: the branch must clear the iPad
  // status bar itself — the row, the on-map controls, their popovers and the
  // offline pill all move down by the same inset.
  it('clears the status bar: the row, the on-map controls, their popovers and the offline pill', async () => {
    const STATUS_BAR = 24
    const styles = getStyles(false, STATUS_BAR, themedColors)
    expect(styles.mapContainer.paddingTop).toBe(12 + STATUS_BAR)

    const utils = await renderOverlays(STATUS_BAR, false)
    const topOf = (testID: string) => StyleSheet.flatten(utils.getByTestId(testID).props.style)?.top
    expect(topOf('map-desktop-help-button')).toBe(16 + STATUS_BAR + 44 + 8)
    expect(topOf('map-desktop-layers-button')).toBe(16 + STATUS_BAR)
    expect(topOf('map-desktop-radius-button')).toBe(16 + STATUS_BAR)
    expect(utils.getByTestId('offline-indicator').props.top).toBe(10 + STATUS_BAR)

    await fireEvent.press(utils.getByTestId('map-desktop-layers-button'))
    expect(utils.getByTestId('layers-popover').props.top).toBe(STATUS_BAR + 16 + 44 + 8)
  })

  // #2233 — a side cutout (Android phone in landscape) moves the right-hand
  // buttons and their popovers by the same inset: each popover's `right` is its
  // button's `right`.
  // #2243-III (iPad / Android landscape): the floating dock covered the bottom
  // of the popovers; on native they end above it — the dock's height comes
  // from its single owner `useDockReservePx` (no provider here: the fallback
  // BOTTOM_DOCK_HEIGHT + insets.bottom).
  it('popovers end above the floating dock', async () => {
    const dock = jest.spyOn(require('@/components/layout/bottomChromeInset'), 'useDockReservePx').mockReturnValue(83)
    try {
      const { renderHook } = require('@testing-library/react-native')
      const windowHeight = (await renderHook(() => require('react-native').useWindowDimensions())).result.current.height
      const utils = await renderOverlays(24)
      await fireEvent.press(utils.getByTestId('map-desktop-layers-button'))
      const layers = utils.getByTestId('layers-popover').props
      // The card's bottom edge stops 8 above the dock.
      expect(layers.top + layers.maxHeight).toBe(windowHeight - 83 - 8)
      await fireEvent.press(utils.getByTestId('map-desktop-layers-button'))
      await fireEvent.press(utils.getByTestId('map-desktop-radius-button'))
      expect(utils.getByTestId('radius-popover').props.maxHeight).toBe(layers.maxHeight)
    } finally {
      dock.mockRestore()
    }
  })

  it.each([0, 32])('popovers stay anchored on their buttons with a right cutout of %i', async (cutout) => {
    const utils = await renderOverlays(0, true, { left: 0, right: cutout })
    const rightOf = (testID: string) => StyleSheet.flatten(utils.getByTestId(testID).props.style)?.right
    expect(rightOf('map-desktop-layers-button')).toBe(16 + cutout)
    await fireEvent.press(utils.getByTestId('map-desktop-layers-button'))
    expect(utils.getByTestId('layers-popover').props.right).toBe(rightOf('map-desktop-layers-button'))
    await fireEvent.press(utils.getByTestId('map-desktop-layers-button'))
    await fireEvent.press(utils.getByTestId('map-desktop-radius-button'))
    expect(utils.getByTestId('radius-popover').props.right).toBe(rightOf('map-desktop-radius-button'))
  })
})

// #2172 containment: the shared chrome forks only the chevron's parent. On web
// it stays a child of the panel past its right edge (DOM hit-testing reaches
// it); a row sibling with the web offsets would sit off the panel.
describe('map desktop branch on web (#2172 containment)', () => {
  const originalOS = Platform.OS

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'web' })
  })

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS })
  })

  it('keeps the collapse chevron inside the panel; the row holds the panel and the map', async () => {
    const utils = await render(<Chrome isWeb />)

    const row = rowChildren(utils)
    expect(row).toHaveLength(2)
    expect(row[1].props.testID).toBe('map-host')
    const chevron = findByTestID(row[0], 'map-panel-collapse-button')
    expect(chevron).toBeTruthy()
    const chevronStyle = StyleSheet.flatten(chevron.props.style)
    expect(chevronStyle).toMatchObject({ position: 'absolute', top: 16, right: -48 })
    expect(chevronStyle.left).toBeUndefined()

    await fireEvent.press(utils.getByTestId(...CHEVRON))

    expect(rowChildren(utils)[0].props.testID).toBe('map-panel-collapsed')
    expect(utils.queryByTestId(...CHEVRON)).toBeNull()
  })

  it('#2243: web keeps its DOM focus model — no native focus events on toggle', async () => {
    const focusSpy = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {})
    try {
      const utils = await render(<Chrome isWeb />)
      await fireEvent.press(utils.getByTestId(...CHEVRON))
      await fireEvent.press(utils.getByTestId('map-panel-expand-button'))
      expect(focusSpy).not.toHaveBeenCalled()
    } finally {
      focusSpy.mockRestore()
    }
  })
})
