import type React from 'react'

/**
 * #2176: каркас списка маршрутов профиля занимает место карточек. До правки он
 * был собран отдельно от сетки (две плашки по 200 px с `marginTop: 16`), и в
 * момент ответа API список переезжал на 16 px вверх (прод 05.10.2026: CLS
 * 0,017 на 320, 0,029 на 390, 0,007 на 1280).
 *
 * Здесь — настоящий серверный рендер react-native-web: дефект жил в расхождении
 * двух разметок и снимком пропов не ловился.
 */
let ProfileTabs: React.ComponentType<any>
let createElement: typeof import('react').createElement
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let StyleSheet: { getSheet: () => { textContent: string }; flatten: (style: unknown) => Record<string, unknown> }
let View: React.ComponentType<any>
let ProfileTravelGrid: React.ComponentType<any>
let ProfileTravelGridSkeleton: React.ComponentType<any>
let ProfileTravelListView: React.ComponentType<any>
let TravelListItemSkeleton: React.ComponentType<any>
let createProfileScreenStyles: (args: Record<string, unknown>) => Record<string, unknown>
let createTravelListItemStyles: (colors: unknown) => Record<string, unknown>
let TRAVEL_CARD_TITLE_MIN_HEIGHT: number
let TRAVEL_CARD_META_LINE_HEIGHT: number
let CARD_MEDIA_SLOT_RATIO: number
let colors: unknown

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // Карточка тянет роутер, авторизацию и избранное; геометрию ячейки задаёт сетка, а не она.
  jest.doMock('@/components/listTravel/RenderTravelItem', () => {
    const react = require('react')
    const rn = require('react-native')
    return {
      __esModule: true,
      default: ({ item }: { item: { id: number } }) => react.createElement(rn.View, { testID: `card-${item.id}` }),
    }
  })
  jest.doMock('@shopify/flash-list', () => ({ FlashList: () => null }))
  ;({ createElement } = require('react'))
  // `.node`: браузерная сборка серверного рендера требует MessageChannel, которого нет в jsdom.
  ;({ renderToStaticMarkup } = require('react-dom/server.node'))
  ;({ StyleSheet, View } = require('react-native'))
  ;({ ProfileTravelGrid, ProfileTravelGridSkeleton } = require('@/components/screens/profile/ProfileTravelGrid'))
  ;({ ProfileTabs } = require('@/components/profile/ProfileTabs'))
  ;({ ProfileTravelListView } = require('@/components/screens/profile/ProfileTravelListView'))
  ;({ createProfileScreenStyles } = require('@/components/screens/profile/profileScreen.styles'))
  TravelListItemSkeleton = require('@/components/listTravel/TravelListItemSkeleton').default
  ;({
    createTravelListItemStyles,
    TRAVEL_CARD_TITLE_MIN_HEIGHT,
    TRAVEL_CARD_META_LINE_HEIGHT,
  } = require('@/components/listTravel/travelListItemStyles'))
  ;({ CARD_MEDIA_SLOT_RATIO } = require('@/components/listTravel/travelListItemHelpers'))
  // Те же цвета, что получит каркас: иначе сверка рамки упёрлась бы в оттенок, а не в геометрию.
  const { useThemedColors } = require('@/hooks/useTheme')
  renderToStaticMarkup(
    createElement(() => {
      colors = useThemedColors()
      return null
    }),
  )
})

const toHost = (element: React.ReactElement): HTMLElement => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(element)
  return host
}

/** Узел `View` с данным стилем и без него — эталон для сверки. */
const reference = (style?: unknown): Element => toHost(createElement(View, { style })).firstElementChild!

/** Объявления всех атомарных классов узла — то, что реально применит браузер. */
const declarationsOf = (node: Element): string => {
  const sheet = StyleSheet.getSheet().textContent
  return Array.from(node.classList)
    .map((name) => {
      const match = sheet.match(new RegExp(`\\.${name}\\{([^}]*)\\}`))
      return match ? match[1] : ''
    })
    .sort()
    .join('')
}

/** Геометрия узла целиком: атомарные классы и инлайн-стиль. */
const geometryOf = (node: Element): string => `${declarationsOf(node)}|${node.getAttribute('style') ?? ''}`

const screenStyles = (gapSize: number) =>
  createProfileScreenStyles({
    colors: { background: '#ffffff' },
    contentPadding: 12,
    gapSize,
    isDesktopWeb: true,
    maxContentWidth: 1280,
  })

const travels = (count: number) => Array.from({ length: count }, (_, index) => ({ id: index + 1 }))

const GRIDS = [
  { name: 'одна колонка (телефон)', isCardsSingleColumn: true, gridColumns: 1, gapSize: 8, cols: 1 },
  { name: 'три колонки (desktop)', isCardsSingleColumn: false, gridColumns: 3, gapSize: 14, cols: 3 },
]

it('uses roving focus and wraps the own profile keyboard tabs', async () => {
  const { act, useState } = require('react') as typeof import('react')
  const { createRoot } = require('react-dom/client') as typeof import('react-dom/client')
  const rootNode = document.createElement('div')
  document.body.appendChild(rootNode)
  const root = createRoot(rootNode)
  function TestTabs() {
    const [activeTab, setActiveTab] = useState('favorites')
    return createElement(ProfileTabs, { activeTab, onChangeTab: setActiveTab, webTabIdPrefix: 'own-profile' })
  }
  const tab = (key: string) => rootNode.querySelector<HTMLElement>('#own-profile-tab-' + key)!
  async function press(from: string, key: string, to: string) {
    tab(from).focus()
    await act(async () => { tab(from).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
    expect(document.activeElement).toBe(tab(to))
    expect(tab(to).getAttribute('aria-selected')).toBe('true')
    expect(tab(to).tabIndex).toBe(0)
    expect(tab(from).tabIndex).toBe(-1)
  }
  try {
    await act(async () => { root.render(createElement(TestTabs)) })
    await press('favorites', 'ArrowRight', 'history')
    await press('history', 'ArrowRight', 'travels')
    await press('travels', 'ArrowLeft', 'history')
    await press('history', 'Home', 'travels')
  } finally {
    await act(async () => { root.unmount() })
    rootNode.remove()
  }
})

describe('каркас списка маршрутов профиля (#2176)', () => {
  describe.each(GRIDS)('$name', ({ isCardsSingleColumn, gridColumns, gapSize, cols }) => {
    const grid = { isCardsSingleColumn, gridColumns, gapSize }

    it('ряд и ячейка каркаса — те же, что у карточек', () => {
      const styles = screenStyles(gapSize)
      const skeletonRow = toHost(createElement(ProfileTravelGridSkeleton, { styles, ...grid })).firstElementChild!
      const cardsRow = toHost(
        createElement(
          View,
          null,
          createElement(ProfileTravelGrid, {
            styles,
            ...grid,
            currentData: travels(cols + 1),
            isMobileDevice: isCardsSingleColumn,
            userId: '1',
            isSuperuser: false,
            activeTab: 'travels',
            handleDeleteMyTravel: jest.fn(),
            width: 1280,
            removingTravelId: null,
          }),
        ),
      ).querySelector('[data-testid="card-1"]')!.parentElement!.parentElement!

      expect(skeletonRow.getAttribute('data-testid')).toBe('profile-travel-grid-skeleton')
      expect(geometryOf(skeletonRow)).toBe(geometryOf(cardsRow))

      const skeletonCells = Array.from(skeletonRow.children)
      // Один полный ряд: сколько маршрутов придёт, до ответа неизвестно.
      expect(skeletonCells).toHaveLength(cols)
      for (const cell of skeletonCells) {
        expect(geometryOf(cell)).toBe(geometryOf(cardsRow.children[0]))
        expect(cell.querySelector('[data-testid="travel-list-item-skeleton"]')).not.toBeNull()
      }
    })

    it('карточки встают на место каркаса: обёртка списка одна и без своего отступа', () => {
      const styles = screenStyles(gapSize)
      const render = (loading: boolean, count = 2, nextPageError: string | null = null, activeTab = 'travels', travelsLoadingMore = false, webTabIdPrefix?: string, width = 1280) =>
        toHost(
          createElement(ProfileTravelListView, {
            styles,
            colors,
            contentPaddingBottom: 32,
            listHeader: webTabIdPrefix
              ? createElement(ProfileTabs, { activeTab, onChangeTab: jest.fn(), webTabIdPrefix })
              : createElement(View, { testID: 'list-header' }),
            tabContent: webTabIdPrefix ? createElement(View, { testID: 'profile-tab-actions' }) : undefined,
            webTabIdPrefix,
            emptyStateProps: { icon: 'map', title: 'Пусто' },
            currentData: loading ? [] : travels(count),
            isSectionTab: false,
            isTravelsTabLoading: loading,
            activeTab,
            travelsLoadingMore,
            nextPageError,
            retryNextPage: jest.fn(async () => {}),
            ...grid,
            isMobileDevice: isCardsSingleColumn,
            userId: '1',
            isSuperuser: false,
            handleDeleteMyTravel: jest.fn(),
            width,
            removingTravelId: null,
            handleWebScroll: jest.fn(),
            handleWebLayout: jest.fn(),
            handleWebContentSizeChange: jest.fn(),
            renderItem: jest.fn(),
            refreshing: false,
            onRefresh: jest.fn(),
            worldMapGestureActive: false,
            handleListEndReached: jest.fn(),
          }),
        )

      // Exact 320x640 browser evidence: CTA was four pixels below the dock.
      // Shrink only the shared web list's top inset, never buttons, empty
      // wrappers, tabs or safe-area. All loading/data/empty states get the
      // same inset and wider viewports retain the previous geometry.
      for (const [width, paddingTop] of [[320, 4], [359, 4], [360, 12], [390, 12], [1280, 12]]) {
        const containers = [render(true, 0, null, 'travels', false, undefined, width),
          render(false, 2, null, 'travels', false, undefined, width),
          render(false, 0, null, 'travels', false, undefined, width)].map(host =>
          host.querySelector('[data-testid="list-header"]')!.parentElement!);
        const expected = geometryOf(reference([styles.listContent, { paddingBottom: 32 }, paddingTop === 4 ? { paddingTop: 4 } : null]));
        expect(containers.map(geometryOf)).toEqual([expected, expected, expected]);
      }

      const tabsHost = render(false, 2, null, 'favorites', false, 'own-profile')
      const tabs = Array.from(tabsHost.querySelectorAll('[role=tab]'))
      const panels = Array.from(tabsHost.querySelectorAll('[role=tabpanel]'))
      expect(tabs).toHaveLength(11)
      expect(panels).toHaveLength(11)
      expect(tabs.filter((tab) => tab.getAttribute('tabindex') === '0').map((tab) => tab.id)).toEqual(['own-profile-tab-favorites'])
      for (const tab of tabs) {
        expect(panels.find((panel) => panel.id === tab.getAttribute('aria-controls'))?.getAttribute('aria-labelledby')).toBe(tab.id)
      }
      const activePanel = tabsHost.querySelector('#own-profile-panel-favorites')!
      expect(activePanel.getAttribute('tabindex')).toBe('0')
      expect(activePanel.querySelector('[data-testid="profile-tab-actions"]')).not.toBeNull()
      expect(activePanel.querySelector('[data-testid="card-1"]')).not.toBeNull()
      expect((tabsHost.querySelector('#own-profile-panel-history') as HTMLElement).style.display || declarationsOf(tabsHost.querySelector('#own-profile-panel-history')!)).toContain('none')

      const loadingList = render(true).querySelector('[data-testid="profile-travel-list"]')!
      const loadedList = render(false).querySelector('[data-testid="profile-travel-list"]')!

      expect(loadingList.querySelector('[data-testid="profile-travel-grid-skeleton"]')).not.toBeNull()
      expect(loadedList.querySelector('[data-testid="card-1"]')).not.toBeNull()

      // Тот же слот под шапкой: React переиспользует узел, и любое расхождение
      // геометрии обёртки браузер считает сдвигом списка.
      const indexOf = (node: Element) => Array.from(node.parentElement!.children).indexOf(node)
      expect(indexOf(loadingList)).toBe(indexOf(loadedList))
      expect(loadingList.previousElementSibling?.getAttribute('data-testid')).toBe('list-header')
      expect(geometryOf(loadingList)).toBe(geometryOf(loadedList))
      // Своей геометрии у обёртки нет вовсе — голый `View`: ни отступа, ни зазора.
      expect(geometryOf(loadingList)).toBe(geometryOf(reference()))

      // The list already owns its horizontal inset. Repeating it around an
      // empty state wraps its description again and pushes the CTA under the
      // dock on a 320×640 profile with a two-line name and visible rank.
      const empty = render(false, 0).querySelector('[data-screen-content="first"]')!
      expect(empty).not.toBeNull()
      expect(geometryOf(empty)).toBe(geometryOf(reference(styles.fullRow)))

      // #3441: failure occupies one footer after preserved cards; other tabs
      // and an empty first page must not gain a second retry control.
      const failed = render(false, 2, '503 Service Unavailable')
      expect(failed.querySelectorAll('[data-testid="profile-next-page-retry"]')).toHaveLength(1)
      expect(failed.querySelectorAll('[data-testid^="card-"]')).toHaveLength(2)
      const errorFooter = failed.querySelector('[data-testid="profile-next-page-error"]')!
      expect(errorFooter.textContent).toContain('503 Service Unavailable')
      expect(errorFooter.textContent).toContain('Повторить подгрузку')
      expect(errorFooter.previousElementSibling?.getAttribute('data-testid')).toBe('profile-travel-list')
      for (const host of [render(false), render(false, 0, '503'), render(true, 0, '503'),
        render(false, 2, '503', 'favorites'), render(false, 2, '503', 'travels', true)]) {
        expect(host.querySelector('[data-testid="profile-next-page-retry"]')).toBeNull()
      }

    })
  })

  describe('каркас карточки', () => {
    it('держит рамку и текстовый блок настоящей карточки', () => {
      const cardStyles = createTravelListItemStyles(colors)
      const skeleton = toHost(createElement(TravelListItemSkeleton)).firstElementChild!
      const [media, content] = Array.from(skeleton.children)
      const stack = content.firstElementChild!
      const [title, metaRow] = Array.from(stack.children)

      expect(declarationsOf(skeleton)).toBe(declarationsOf(reference(cardStyles.card)))
      expect(declarationsOf(content)).toBe(declarationsOf(reference(cardStyles.cardContentContainer)))
      expect(declarationsOf(stack)).toBe(declarationsOf(reference(cardStyles.contentStack)))
      expect(declarationsOf(metaRow)).toBe(declarationsOf(reference(cardStyles.metaRow)))
      expect(declarationsOf(metaRow.firstElementChild!)).toBe(declarationsOf(reference(cardStyles.metaBadgesRow)))

      // Медиа-слот — тот же квадрат, что у карточки каталога (#1487).
      expect(declarationsOf(media)).toContain(`aspect-ratio:${CARD_MEDIA_SLOT_RATIO};`)
      // Две строки заголовка и строка меты: высоты из того же источника, что стили карточки.
      expect(StyleSheet.flatten(cardStyles.titleInline).minHeight).toBe(TRAVEL_CARD_TITLE_MIN_HEIGHT)
      expect(declarationsOf(title)).toContain(`height:${TRAVEL_CARD_TITLE_MIN_HEIGHT}px;`)
      expect(declarationsOf(metaRow.firstElementChild!.firstElementChild!)).toContain(
        `height:${TRAVEL_CARD_META_LINE_HEIGHT}px;`,
      )
    })
  })
})
