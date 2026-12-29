import fs from 'fs'
import path from 'path'
import type React from 'react'
import type { Root } from 'react-dom/client'

// #2032: hover-стили бокового меню деталей путешествия жили в `*.web.css`, а
// селекторы целились в сырые `data-*` пропы. Host-рендерер такие пропы
// видит, поэтому соседний `CompactSideBarTravel.web.test.tsx` проходил, а на
// странице не было ни атрибутов, ни правил. Здесь — настоящий DOM react-native-web
// и настоящий `app/global.css`: каждое правило бокового меню обязано находить
// отрендеренные элементы.
//
// `__tests__/setup.ts` уже закэшировал свой мок `react-native`, поэтому RNW и всё,
// что через него рисуется, грузится из свежего реестра (рецепт #2024,
// `TravelDetailsSectionAnchors.web.test.tsx`). jest-expo резолвит `.native` первым,
// так что `@/ui/paper` прибит к web-файлу.
let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let CompactSideBarTravel: React.ComponentType<any>
let TravelHeroQuickJumps: React.ComponentType<any>
let downloadTravelRouteFile: jest.Mock
const mockFocusQuickJumpTarget = jest.fn()

const mockLinks = [
  { key: 'gallery', label: 'Галерея', icon: 'image' },
  { key: 'description', label: 'Описание', icon: 'file-text' },
  { key: 'map', label: 'Карта маршрута', icon: 'map' },
  { key: 'comments', label: 'Комментарии', icon: 'message-circle' },
  { key: 'points', label: 'Координаты мест', icon: 'map-pin' },
  { key: 'popular', label: 'Популярные маршруты', icon: 'star' },
]

const mockTravel = {
  id: 'test-123',
  slug: 'test-travel',
  name: 'Тестовое путешествие',
  userName: 'Юлия',
  countryName: 'Беларусь',
  monthName: 'Октябрь',
  year: '2022',
  countUnicIpView: '100',
  travelAddress: [{ id: 1, name: 'Храм', coord: '53.9045, 27.5615' }],
  userIds: '17',
}

jest.mock('@/stores/authStore', () => ({
  __esModule: true,
  useAuthStore: (selector: (state: { isSuperuser: boolean; userId: string | null }) => unknown) =>
    selector({ isSuperuser: false, userId: null }),
}))
jest.mock('@/hooks/useUserProfileCached', () => ({
  __esModule: true,
  useUserProfileCached: () => ({ profile: null, isLoading: false, isFetching: false, error: null, fullName: '' }),
}))
jest.mock('@/hooks/useAchievementsApi', () => ({
  useUserAchievements: () => ({}),
}))
jest.mock('@/hooks/useTravelRouteFiles', () => ({
  __esModule: true,
  useTravelRouteFiles: () => ({
    data: [{ id: 77, ext: 'gpx', original_name: 'route.gpx' }],
    isLoading: false,
    isFetching: false,
    error: null,
  }),
}))
jest.mock('@/utils/travelRouteDownload', () => ({ downloadTravelRouteFile: jest.fn() }))
jest.mock('@/components/home/WeatherWidget', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/ui/SubscribeButton', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/travel/TravelPdfExportControl', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: () => null }))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/ui/paper', () => jest.requireActual('@/ui/paper.web.tsx'))
  // Настоящий `createIconSet` отдаёт все пропы в `<Text {...props}>` — так же
  // делает и эта замена; глобальный мок из `setup.ts` держит Text нативного реестра.
  jest.doMock('@expo/vector-icons/Feather', () => {
    const React = jest.requireActual('react')
    const { Text } = require('react-native')
    const Feather = ({ name, size: _size, color, style, ...props }: any) =>
      React.createElement(Text, { ...props, style: [{ color }, style] }, String(name))
    return { __esModule: true, default: Feather }
  })
  jest.doMock('@/components/travel/details/quickJumpFocus', () => ({
    ...jest.requireActual('@/components/travel/details/quickJumpFocus.web'), focusQuickJumpTarget: mockFocusQuickJumpTarget,
  }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  CompactSideBarTravel = require('@/components/travel/CompactSideBarTravel').default
  TravelHeroQuickJumps = require('@/components/travel/details/TravelHeroQuickJumps').default
  // Тот же реестр, что у компонента: мок из `jest.mock` выше пересоздан после resetModules.
  downloadTravelRouteFile = require('@/utils/travelRouteDownload').downloadTravelRouteFile
})

type SidebarRule = { selector: string; media: string | null }

// Все правила `app/global.css`, чьи селекторы трогают маркеры бокового меню.
const readSidebarRules = (): SidebarRule[] => {
  const css = fs.readFileSync(path.join(process.cwd(), 'app/global.css'), 'utf8')
  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
  const rules: SidebarRule[] = []
  const walk = (list: CSSRuleList, media: string | null) => {
    for (const rule of Array.from(list)) {
      if ('selectorText' in rule && /data-sidebar-/.test((rule as CSSStyleRule).selectorText)) {
        for (const selector of (rule as CSSStyleRule).selectorText.split(',')) {
          if (selector.includes('data-sidebar-')) rules.push({ selector: selector.trim(), media })
        }
      } else if ('cssRules' in rule && 'media' in rule) {
        walk((rule as CSSMediaRule).cssRules, (rule as CSSMediaRule).media.mediaText)
      }
    }
  }
  walk((style.sheet as CSSStyleSheet).cssRules, null)
  style.remove()
  return rules
}

describe('CompactSideBarTravel in the real React Native Web DOM (#2032)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(
        createElement(CompactSideBarTravel, {
          refs: {},
          travel: mockTravel,
          isMobile: false,
          onNavigate: jest.fn(),
          closeMenu: jest.fn(),
          activeSection: 'gallery',
          links: mockLinks,
        }),
      )
    })
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  it('puts the hover markers into the DOM through dataSet', () => {
    const links = Array.from(container.querySelectorAll<HTMLElement>('[data-sidebar-link="true"]'))
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      ...mockLinks.map((link) => link.label),
      'Скачать файл маршрута GPX',
    ])
    for (const link of links) {
      expect(link.querySelector('[data-sidebar-link-icon="true"]')).not.toBeNull()
      expect(link.querySelector('[data-sidebar-link-label="true"]')).not.toBeNull()
    }
    expect(container.querySelector('[aria-current="location"]')?.getAttribute('aria-label')).toBe('Галерея')
    expect(container.querySelectorAll('[data-sidebar-card="true"]')).toHaveLength(1)
  })

  it.each(['map', 'comments'])('keeps a true %s permalink and preserves the query and history state', async (key) => {
    const prior = window.location.href
    const state = window.history.state
    window.history.replaceState({ activity: 'article' }, '', '/travels/test?returnTo=%2Fsearch')
    try {
      const link = container.querySelector(`a[href="#${key}"]`) as HTMLAnchorElement
      expect(link).not.toBeNull()
      expect(link.getAttribute('aria-pressed')).toBeNull()
      const normal = new MouseEvent('click', { bubbles: true, cancelable: true })
      await act(async () => { link.dispatchEvent(normal) })
      expect(normal.defaultPrevented).toBe(true)
      expect(window.location.search + window.location.hash).toBe(`?returnTo=%2Fsearch#${key}`)
      expect(window.history.state).toMatchObject({ activity: 'article' })
    } finally { window.history.replaceState(state, '', prior) }
  })

  it('renders the author name as a real profile link (#3237)', () => {
    const author = container.querySelector('[data-testid="travel-details-author"] a[href]') as HTMLAnchorElement
    expect(author).not.toBeNull()
    expect(author.getAttribute('href')).toBe('/user/17')
    expect(author.getAttribute('role')).not.toBe('button')
    // A modified click stays with the browser (new tab): the app does not cancel it.
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })
    act(() => { author.dispatchEvent(modified) })
    expect(modified.defaultPrevented).toBe(false)
  })

  it('gives no profile href when the loader found no public profile with a name (#3326)', async () => {
    await act(async () => {
      root.render(
        createElement(CompactSideBarTravel, {
          refs: {},
          travel: { ...mockTravel, authorProfileLinkable: false },
          isMobile: false,
          onNavigate: jest.fn(),
          closeMenu: jest.fn(),
          activeSection: 'gallery',
          links: mockLinks,
        }),
      )
    })
    const author = container.querySelector('[data-testid="travel-details-author"]') as HTMLElement
    expect(author.querySelector('a[href^="/user/"]')).toBeNull()
    // Переход внутри приложения остаётся: имя по-прежнему нажимается.
    expect(author.textContent).toContain('Юлия')
  })

  it('has app/global.css rules for the sidebar that all reach rendered elements', () => {
    const rules = readSidebarRules()
    const selectors = rules.map((rule) => rule.selector)
    expect(selectors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('[data-sidebar-link]'),
        expect.stringContaining('[data-sidebar-link-icon]'),
        expect.stringContaining('[data-sidebar-link-label]'),
        expect.stringContaining('[data-sidebar-card]'),
      ]),
    )
    // jsdom никого не «наводит»: без `:hover` селектор — это множество элементов,
    // которые правило перекрасит при наведении. Пустое множество — мёртвое правило.
    const deadSelectors = rules
      .map((rule) => rule.selector)
      .filter((selector) => container.querySelectorAll(selector.replace(/:hover|:active|:focus-visible/g, '')).length === 0)
    expect(deadSelectors).toEqual([])
  })

  it('drops the hover response while the route is downloading', async () => {
    downloadTravelRouteFile.mockReturnValue(new Promise(() => {}))
    const download = container.querySelector('[aria-label="Скачать файл маршрута GPX"]') as HTMLElement
    const hoverSelectors = readSidebarRules()
      .map((rule) => rule.selector)
      .filter((selector) => selector.includes(':hover') && selector.includes('[data-sidebar-link]'))
      .map((selector) => selector.replace(/:hover/g, ''))
    const matchesHoverRule = () =>
      [download, ...Array.from(download.querySelectorAll('*'))].some((node) =>
        hoverSelectors.some((selector) => node.matches(selector)),
      )
    expect(matchesHoverRule()).toBe(true)

    await act(async () => {
      download.click()
    })

    expect(downloadTravelRouteFile).toHaveBeenCalled()
    expect(download.getAttribute('aria-disabled')).toBe('true')
    expect(matchesHoverRule()).toBe(false)
  })

  it('keeps hover desktop-only and away from the active item', () => {
    const hoverRules = readSidebarRules().filter((rule) => rule.selector.includes(':hover'))
    expect(hoverRules.length).toBeGreaterThan(0)
    // RULES.md: hover-only affordances are desktop-only.
    const outsideHoverMedia = hoverRules
      .filter((rule) => !String(rule.media).includes('hover: hover'))
      .map((rule) => rule.selector)
    expect(outsideHoverMedia).toEqual([])

    // Активный пункт держит RN-вид (`linkActive`, `activeIndicator`) — наведение его не трогает.
    const active = container.querySelector('[aria-current="location"]') as HTMLElement
    const activeNodes = [active, ...Array.from(active.querySelectorAll('*'))]
    const touchingActive = hoverRules
      .map((rule) => rule.selector)
      .filter((selector) => selector.includes('[data-sidebar-link]'))
      .filter((selector) => activeNodes.some((node) => node.matches(selector.replace(/:hover/g, ''))))
    expect(touchingActive).toEqual([])
  })
  it.each([
    ['Карта маршрута', 'map', 'Enter', '#map'],
    ['Карта маршрута', 'map', ' ', '#map'],
    ['Комментарии', 'comments', 'Enter', '#comments'],
    ['Комментарии', 'comments', ' ', '#comments'],
    ['Координаты мест', 'points', 'Enter', null],
    ['Координаты мест', 'points', ' ', null],
  ])('moves keyboard focus toward %s while preserving real permalink semantics', async (label, key, keyboard, href) => {
    const onNavigate = jest.fn()
    mockFocusQuickJumpTarget.mockClear()
    await act(async () => root.render(createElement(CompactSideBarTravel, {
      refs: {}, travel: mockTravel, isMobile: false, onNavigate, closeMenu: jest.fn(),
      activeSection: key, links: mockLinks,
    })))
    const row = container.querySelector(`[aria-label="${label}"]`) as HTMLElement
    expect(row.getAttribute('href')).toBe(href)
    expect(row.getAttribute('aria-current')).toBe('location')
    row.focus()
    const event = new KeyboardEvent('keydown', { key: keyboard, bubbles: true, cancelable: true })
    await act(async () => row.dispatchEvent(event))
    expect(event.defaultPrevented).toBe(true)
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(onNavigate).toHaveBeenCalledWith(key)
    expect(mockFocusQuickJumpTarget).toHaveBeenCalledWith(key, keyboard, row, undefined)
    const repeated = new KeyboardEvent('keydown', { key: keyboard, repeat: true, bubbles: true, cancelable: true })
    await act(async () => row.dispatchEvent(repeated))
    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('does not consume modified permalink keyboard activation or move mouse focus', async () => {
    const onNavigate = jest.fn()
    mockFocusQuickJumpTarget.mockClear()
    await act(async () => root.render(createElement(CompactSideBarTravel, {
      refs: {}, travel: mockTravel, isMobile: false, onNavigate, closeMenu: jest.fn(),
      activeSection: 'gallery', links: mockLinks,
    })))
    const row = container.querySelector('[aria-label="Карта маршрута"]') as HTMLElement
    const modified = new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true })
    await act(async () => row.dispatchEvent(modified))
    expect(modified.defaultPrevented).toBe(false)
    expect(onNavigate).not.toHaveBeenCalled()
    expect(mockFocusQuickJumpTarget).not.toHaveBeenCalled()
    await act(async () => row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))
    expect(onNavigate).toHaveBeenCalledWith('map')
    expect(mockFocusQuickJumpTarget).not.toHaveBeenCalled()
  })

  it.each([
    ['Карта маршрута', 'map'],
    ['Комментарии', 'comments'],
    ['Координаты мест', 'points'],
  ])('moves focus on AT synthesized click for %s without keydown', async (label, key) => {
    let top = 54
    const onNavigate = jest.fn(() => { top = -500 })
    mockFocusQuickJumpTarget.mockClear()
    await act(async () => root.render(createElement(CompactSideBarTravel, {
      refs: {}, travel: mockTravel, isMobile: false, onNavigate, closeMenu: jest.fn(), links: mockLinks,
    })))
    const row = container.querySelector(`[aria-label="${label}"]`) as HTMLElement
    row.getBoundingClientRect = () => ({ top, bottom: top + 44, left: 10, right: 180, width: 170, height: 44 }) as DOMRect
    await act(async () => row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 })))
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(onNavigate).toHaveBeenCalledWith(key)
    expect(top).toBe(-500)
    expect(mockFocusQuickJumpTarget).toHaveBeenCalledWith(key, undefined, row, expect.objectContaining({ origin: row }))
  })

  it.each(['Enter', ' '])('mobile actual chip forwards its initiating element for %s even if navigation changes focus', async keyboard => {
    const other = document.createElement('button')
    container.append(other)
    const onQuickJump = jest.fn(() => other.focus())
    mockFocusQuickJumpTarget.mockClear()
    await act(async () => root.render(createElement(TravelHeroQuickJumps, {
      links: mockLinks, isMobile: true, onQuickJump, activeKey: 'description',
    })))
    // Append outside the rendered subtree so focus can change during onQuickJump.
    document.body.append(other)
    try {
      const row = container.querySelector('[data-testid="travel-quick-jump-comments"]') as HTMLElement
      row.focus()
      const event = new KeyboardEvent('keydown', { key: keyboard, bubbles: true, cancelable: true })
      await act(async () => row.dispatchEvent(event))
      expect(event.defaultPrevented).toBe(true)
      expect(onQuickJump).toHaveBeenCalledTimes(1)
      expect(onQuickJump).toHaveBeenCalledWith('comments')
      expect(document.activeElement).toBe(other)
      expect(mockFocusQuickJumpTarget).toHaveBeenCalledWith('comments', keyboard, row, undefined)
    } finally { other.remove() }
  })

})
